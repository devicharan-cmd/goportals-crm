'use client'

import { useCallback, useEffect, useRef } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { chatOutbox } from '@/lib/gochat/outbox'

// Mounted in the application shell so delivery continues outside the chat page.
export function useGoChatTransport(client: SupabaseClient, profileId?: string) {
  const busy = useRef(false)
  const reconcile = useCallback(async () => {
    if (!profileId || !navigator.onLine || busy.current) return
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
    finally { busy.current = false }
  }, [client, profileId])

  useEffect(() => {
    const run = () => { void reconcile() }
    run()
    window.addEventListener('online', run)
    const timer = window.setInterval(run, 15000)
    return () => { window.removeEventListener('online', run); window.clearInterval(timer) }
  }, [reconcile])
  return reconcile
}
