'use client'

import { useCallback, useEffect, useRef } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { chatOutbox } from '@/lib/gochat/outbox'
import { fileOutbox, flushFileOutbox, listenForFileOutboxChanges, pauseFileUploads } from '@/lib/gochat/file-outbox'

// Mounted in the application shell so delivery continues outside the chat page.
export function useGoChatTransport(client: SupabaseClient, profileId?: string) {
  const busy = useRef(false)
  const requested = useRef(false)
  const reconcile = useCallback(async (): Promise<void> => {
    if (!profileId || !navigator.onLine) return
    if (busy.current) { requested.current = true; return }
    busy.current = true
    try {
      const entries = await chatOutbox.list(profileId).catch(() => [])
      for (const entry of entries.filter(item => !item.failed)) {
        const result = await client.rpc('chat_send_message', {
          p_conversation_id: entry.conversationId, p_body: entry.body,
          p_reply_to: entry.replyTo, p_message_id: entry.id,
        })
        if (result.error) {
          if (result.error.code && !['PGRST000','PGRST001','PGRST002','PGRST003'].includes(result.error.code)) {
            await chatOutbox.put({ ...entry, failed: true })
            window.dispatchEvent(new CustomEvent('gochat-outbox-failed', { detail: entry }))
          }
          continue
        }
        await chatOutbox.remove(entry.id)
        window.dispatchEvent(new CustomEvent('gochat-outbox-sent', { detail: entry }))
      }
      for (let batch = 0; batch < 3; batch++) {
        const result = await client.rpc('chat_delivery_backlog', { p_limit: 100 })
        if (result.error || !result.data?.length) break
        const groups = new Map<string, string[]>()
        for (const row of result.data as { conversation_id: string; message_id: string }[]) {
          groups.set(row.conversation_id, [...(groups.get(row.conversation_id) ?? []), row.message_id])
        }
        for (const [conversationId, ids] of groups) {
          const ack = await client.rpc('chat_ack_messages', {
            p_conversation_id: conversationId, p_message_ids: ids, p_read: false,
          })
          if (ack.error) return
        }
        if (result.data.length < 100) break
      }
    } catch { /* Retry on the next connection or interval. */ }
    finally {
      busy.current = false
      if (requested.current) {
        requested.current = false
        queueMicrotask(() => { void reconcile() })
      }
    }
  }, [client, profileId])

  useEffect(() => {
    const stopListening = listenForFileOutboxChanges()
    let pending = false
    let live = true
    let revision = 0
    const updatePending = () => {
      if (!profileId) return
      const current = ++revision
      void fileOutbox.list(profileId).then(entries => {
        if (live && current === revision) pending = entries.some(entry => !entry.failed)
      }).catch(() => {})
    }
    const warn = (event: BeforeUnloadEvent) => {
      if (pending) { event.preventDefault(); event.returnValue = '' }
    }
    const run = () => { void reconcile() }
    const runFiles = () => { if (profileId) void flushFileOutbox(client, profileId).catch(() => {}) }
    updatePending()
    window.addEventListener('gochat-file-outbox-changed', updatePending)
    window.addEventListener('beforeunload', warn)
    run()
    runFiles()
    window.addEventListener('online', run)
    window.addEventListener('online', runFiles)
    window.addEventListener('offline', pauseFileUploads)
    window.addEventListener('offline', runFiles)
    window.addEventListener('gochat-file-outbox-start', runFiles)
    const timer = window.setInterval(() => { run(); runFiles() }, 15000)
    return () => {
      live = false
      stopListening()
      window.removeEventListener('gochat-file-outbox-changed', updatePending)
      window.removeEventListener('beforeunload', warn)
      window.removeEventListener('online', run)
      window.removeEventListener('online', runFiles)
      window.removeEventListener('offline', pauseFileUploads)
      window.removeEventListener('offline', runFiles)
      window.removeEventListener('gochat-file-outbox-start', runFiles)
      window.clearInterval(timer); pauseFileUploads()
    }
  }, [reconcile, client, profileId])
  return reconcile
}
