'use client'

import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { ChatAvatar } from './ChatAvatar'
import { goChatReferenceFont } from './gochat-reference-font'

type Recipient = {
  key: string
  chatId: string | null
  personId: string | null
  name: string
  avatar: string | null
  role?: string
  group: boolean
  subtitle: string
}

export function GoChatForwardPicker({ recipients, busy, onClose, onForward }: {
  recipients: Recipient[]
  busy: boolean
  onClose: () => void
  onForward: (recipient: Recipient) => void
}) {
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
  }, [])
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose() }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [busy, onClose])
  const term = query.trim().toLocaleLowerCase()
  const matches = recipients.filter(recipient =>
    `${recipient.name} ${recipient.subtitle}`.toLocaleLowerCase().includes(term))

  return createPortal(<div className={`${goChatReferenceFont.className} fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4`}
    onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <div role="dialog" aria-modal="true" aria-label="Forward to" className="flex max-h-[min(620px,85vh)] w-full max-w-[420px] flex-col overflow-hidden rounded-[20px] bg-[#fdfdfa] text-[#0a0a0a] shadow-xl">
      <div className="flex items-center justify-between px-5 pb-3 pt-5">
        <h2 className="text-[20px] font-medium">Forward to</h2>
        <button type="button" aria-label="Close" disabled={busy} onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-[#54656f] hover:bg-black/5"><X size={20}/></button>
      </div>
      <div className="px-5 pb-3">
        <div className="flex h-10 items-center gap-3 rounded-full bg-[#f0f2f1] px-4 text-[#54656f]">
          <Search size={18} aria-hidden="true"/>
          <input ref={input} type="search" aria-label="Search recipients" placeholder="Search name or group" value={query}
            onChange={event => setQuery(event.target.value)} className="min-w-0 flex-1 bg-transparent text-[15px] text-[#0a0a0a] outline-none placeholder:text-[#667781]"/>
        </div>
      </div>
      <div className="min-h-0 overflow-y-auto px-2 pb-3">
        {matches.map(recipient => <button key={recipient.key} type="button" disabled={busy} onClick={() => onForward(recipient)}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-[#f0f2f1] focus-visible:bg-[#f0f2f1] disabled:opacity-60">
          <ChatAvatar person={recipient} group={recipient.group}/>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] leading-5">{recipient.name}</span>
            <span className="block truncate text-[12px] leading-4 text-[#667781]">{recipient.subtitle}</span>
          </span>
        </button>)}
        {!matches.length && <p className="px-3 py-6 text-center text-sm text-[#667781]">No recipients found.</p>}
      </div>
    </div>
  </div>, document.body)
}
