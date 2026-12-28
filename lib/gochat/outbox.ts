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

export function sendGoChatText(client: SupabaseClient, entry: Pick<OutboxEntry, 'id' | 'conversationId' | 'body' | 'replyTo' | 'mentions' | 'linkPreviewDisabled'>) {
  const args = { p_conversation_id: entry.conversationId, p_body: entry.body,
    p_reply_to: entry.replyTo, p_message_id: entry.id }
  if (entry.linkPreviewDisabled) return client.rpc('chat_send_text_preview', { ...args, p_mentions: entry.mentions ?? [], p_preview_disabled: true })
  return entry.mentions?.length
    ? client.rpc('chat_send_with_mentions', { ...args, p_mentions: entry.mentions })
    : client.rpc('chat_send_message', args)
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
