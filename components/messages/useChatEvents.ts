'use client'

import { useEffect, useRef } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

export type ChatEvent = {
  conversation_id: string | null
  event_kind: 'message' | 'message_batch_deleted' | 'group_history_cleared' | 'personal_message_hidden' | 'personal_history_cleared' | 'personal_chat_deleted' | 'membership' | 'conversation' | 'typing' | 'state' | 'receipts' | 'call'
  actor_id: string | null
  is_typing: boolean | null
  message_id: string | null
  version: number
}

// Signals carry identifiers only. All content is fetched through authorized RPCs.
export function useChatEvents(
  client: SupabaseClient,
  profileId: string | undefined,
  onEvent: (event: ChatEvent) => void,
  onResync: () => void,
) {
  const callbacks = useRef({ onEvent, onResync })
  callbacks.current = { onEvent, onResync }

  useEffect(() => {
    if (!profileId) return
    let connected = false
    let disposed = false
    const resync = () => {
      if (!disposed && document.visibilityState === 'visible' && navigator.onLine) callbacks.current.onResync()
    }
    const channel = client.channel('chat-events-' + profileId + '-' + crypto.randomUUID())
    for (const event of ['INSERT', 'UPDATE'] as const) {
      channel.on('postgres_changes', {
        event, schema: 'public', table: 'chat_events', filter: 'profile_id=eq.' + profileId,
      }, payload => callbacks.current.onEvent(payload.new as ChatEvent))
    }
    channel.subscribe(status => {
      if (disposed) return
      const wasConnected = connected
      connected = status === 'SUBSCRIBED'
      if (connected && !wasConnected) resync()
    })
    // Realtime is the primary path. Reconcile after gaps and while disconnected.
    const timer = window.setInterval(() => { if (!connected) resync() }, 15000)
    const reconcile = window.setInterval(resync, 60000)
    window.addEventListener('online', resync)
    document.addEventListener('visibilitychange', resync)
    return () => {
      disposed = true
      window.clearInterval(timer)
      window.clearInterval(reconcile)
      window.removeEventListener('online', resync)
      document.removeEventListener('visibilitychange', resync)
      void client.removeChannel(channel)
    }
  }, [client, profileId])
}
