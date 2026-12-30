'use client'
import type { GoChatMention } from './mentions'
import type { SupabaseClient } from '@supabase/supabase-js'

export type OutboxEntry = {
  id: string
  profileId: string
  conversationId: string
  body: string
  mentions?: GoChatMention[]
  linkPreviewDisabled?: boolean
  replyTo: string | null
  createdAt: string
  failed?: boolean
}

function textRequest(client: SupabaseClient, entry: Pick<OutboxEntry, 'id' | 'conversationId' | 'body' | 'replyTo' | 'mentions' | 'linkPreviewDisabled'>) {
  const args = { p_conversation_id: entry.conversationId, p_body: entry.body,
    p_reply_to: entry.replyTo, p_message_id: entry.id }
  if (entry.linkPreviewDisabled) return client.rpc('chat_send_text_preview', { ...args, p_mentions: entry.mentions ?? [], p_preview_disabled: true })
  return entry.mentions?.length
    ? client.rpc('chat_send_with_mentions', { ...args, p_mentions: entry.mentions })
    : client.rpc('chat_send_message', args)
}

// A missing response leaves the outcome unknown. Retrying the same ID is safe
// because the send RPCs deduplicate by message ID.
export async function sendGoChatText(client: SupabaseClient, entry: Pick<OutboxEntry, 'id' | 'conversationId' | 'body' | 'replyTo' | 'mentions' | 'linkPreviewDisabled'>) {
  const request = async () => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        Promise.resolve(textRequest(client, entry).abortSignal(controller.signal)),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new Error('Message request timed out')) }, 20000)
        }),
      ])
    } finally { if (timer) clearTimeout(timer) }
  }
  const result = await request()
  if (result.status !== 401 && !['PGRST301', 'PGRST303'].includes(result.error?.code ?? '')) return result

  // Bound the wait for auth too. Leave the message queued if refresh fails.
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const refreshed = await Promise.race([
      client.auth.refreshSession(),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 20000) }),
    ])
    if (refreshed && (refreshed.error?.status === 400 || refreshed.error?.status === 401 || refreshed.error?.status === 403 || (!refreshed.error && !refreshed.data.session))) {
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('gochat-session-required'))
    }
    if (!refreshed || refreshed.error || !refreshed.data.session) throw new Error('Session refresh required')
    return await request()
  } finally { if (timer) clearTimeout(timer) }
}

export function isPermanentTextError(result: { status: number; error: { code?: string } | null }) {
  if (!result.error || result.status === 0 || result.status === 401 || result.status === 408 || result.status === 429 || result.status >= 500) return false
  return Boolean(result.error.code && !['PGRST000', 'PGRST001', 'PGRST002', 'PGRST003', 'PGRST301', 'PGRST303'].includes(result.error.code))
}

function openOutbox(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('gochat-outbox', 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('messages', { keyPath: 'id' })
      store.createIndex('profileId', 'profileId')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openOutbox()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('messages', mode)
    const request = action(tx.objectStore('messages'))
    tx.oncomplete = () => { db.close(); resolve(request.result) }
    tx.onabort = () => { db.close(); reject(tx.error ?? request.error) }
    tx.onerror = () => { db.close(); reject(tx.error ?? request.error) }
  })
}

export const chatOutbox = {
  put: (entry: OutboxEntry) => transact('readwrite', store => store.put(entry)),
  remove: (id: string) => transact('readwrite', store => store.delete(id)),
  list: (profileId: string) => transact<OutboxEntry[]>('readonly', store => store.index('profileId').getAll(profileId)),
  clear: async (profileId: string) => {
    const entries = await chatOutbox.list(profileId)
    for (const entry of entries) await chatOutbox.remove(entry.id)
  },
}
