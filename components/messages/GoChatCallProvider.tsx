'use client'

import { createContext, useCallback, useContext, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { GoChatAudioCalls, type GoChatAudioCallHandle } from './GoChatAudioCalls'

const CallContext = createContext<React.RefObject<GoChatAudioCallHandle> | null>(null)

export function useGoChatCalls() {
  return useContext(CallContext)
}

export function GoChatCallProvider({ userId, portal = false, children }: {
  userId: string
  portal?: boolean
  children: React.ReactNode
}) {
  const calls = useRef<GoChatAudioCallHandle>(null)
  const router = useRouter()
  const openChat = useCallback((id: string) => {
    const path = portal ? '/portal/messages' : '/messages'
    if (window.location.pathname === path) {
      window.dispatchEvent(new CustomEvent('gochat-open-call-chat', { detail: id }))
    } else {
      router.push(`${path}?gochatCall=${encodeURIComponent(id)}`)
    }
  }, [portal, router])

  return <CallContext.Provider value={calls}>
    {children}
    <GoChatAudioCalls ref={calls} me={{ id: userId }} openChat={openChat}/>
  </CallContext.Provider>
}
