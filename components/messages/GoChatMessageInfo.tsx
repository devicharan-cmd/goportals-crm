'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import type { AppRole } from '@/types/database'
import { ChatAvatar } from './ChatAvatar'
import { GoChatAttachment } from './GoChatAttachment'
import { DoubleCheck } from './GoChatMessageBubble'
import { GoChatForwardIcon } from './GoChatMenuIcon'
import { goChatReferenceFont } from './gochat-reference-font'
import type { Message, Person } from './MessagesView'

type Recipient = {
  profile_id: string
  full_name: string | null
  avatar_url: string | null
  role: AppRole
  delivered_at: string | null
  read_at: string | null
}

function receiptTime(value: string) {
  const date = new Date(value)
  const zone = 'Asia/Kolkata'
  const day = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  const now = new Date()
  const yesterday = new Date(now.getTime() - 86400000)
  const label = day(date) === day(now) ? 'Today' : day(date) === day(yesterday) ? 'Yesterday'
    : date.toLocaleDateString('en-US', { timeZone: zone, month: 'short', day: 'numeric', year: 'numeric' })
  return `${label} at ${date.toLocaleTimeString('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).replace(/[\u00a0\u202f]/g, ' ')}`
}

export function GoChatMessageInfo({ message, members, fileUrl, onRequestPdfUrl, pinned, revision, suspended, onClose, onForward }: {
  message: Message
  members: Person[]
  fileUrl?: string
  onRequestPdfUrl: (paths: string[]) => void
  pinned: boolean
  revision: number
  suspended: boolean
  onClose: () => void
  onForward: () => void
}) {
  const [rows, setRows] = useState<Recipient[] | null>(null)
  const [error, setError] = useState(false)
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    setError(false)
    void fetch(`/api/gochat/messages/${message.id}/info`, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Message info unavailable')
        return await response.json() as { recipients: Recipient[] }
      }).then(data => { if (!controller.signal.aborted) setRows(data.recipients) },
        () => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [message.id, revision])
  useEffect(() => {
    close.current?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    if (suspended) return
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [onClose, suspended])

  const sentTime = new Date(message.createdAt).toLocaleTimeString('en-US', {
    timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit',
  }).replace(/[\u00a0\u202f]/g, ' ')
  const read = rows?.filter(row => row.read_at) ?? []
  const delivered = rows?.filter(row => row.delivered_at && !row.read_at) ?? []
  const pending = rows?.filter(row => !row.delivered_at && !row.read_at) ?? []
  const recipientRow = (person: Recipient, time: string) => <div key={person.profile_id} className="gochat-message-info-person">
    <ChatAvatar list person={{ name: person.full_name || 'Unknown', avatar: person.avatar_url, role: person.role }}/>
    <div className="min-w-0">
      <div className="gochat-message-info-name">{person.full_name || 'Unknown'}</div>
      <div className="gochat-message-info-date">{receiptTime(time)}</div>
    </div>
  </div>
  return <aside aria-label="Message info" className={`${goChatReferenceFont.className} gochat-info-panel gochat-message-info absolute inset-y-0 right-0 z-10 md:relative`}>
    <header className="gochat-message-info-header">
      <button ref={close} type="button" aria-label="Close message info" title="Close" onClick={onClose}><X size={24}/></button>
      <h2>Message info</h2>
    </header>
    <div className="gochat-message-info-scroll">
      <div className="gochat-message-info-preview gochat-conversation-surface">
        <div className="gochat-message-info-preview-row">
          <button type="button" className="gochat-message-info-forward" aria-label="Forward message" title="Forward" onClick={onForward}><GoChatForwardIcon size={18}/></button>
          <div data-kind={message.kind} className="gochat-message-info-bubble gochat-message-bubble gochat-message-bubble-outgoing">
            {message.forwardedFrom && <div className="gochat-message-info-forwarded"><GoChatForwardIcon size={15}/>Forwarded</div>}
            {message.attachmentPath && <GoChatAttachment message={message} mine fileUrl={fileUrl} onRequestPdfUrl={onRequestPdfUrl}/>}
            {message.body && <div className="gochat-message-info-body">{message.body}</div>}
            <div className="gochat-message-info-time">
              {pinned && <span aria-label="Pinned">⌖</span>}
              {message.editedAt && <span>edited</span>}{sentTime}
              {!!rows?.length && read.length === rows.length ? <DoubleCheck read/>
                : read.length || delivered.length ? <DoubleCheck read={false}/> : <Check size={15} aria-label="Sent"/>}
            </div>
          </div>
        </div>
      </div>
      {error ? <section className="gochat-message-info-section">
        <h3>Recipients</h3>
        {members.map(person => <div key={person.id} className="gochat-message-info-person">
          <ChatAvatar list person={person}/>
          <div className="min-w-0"><div className="gochat-message-info-name">{person.name}</div>
            <div className="gochat-message-info-date">Status unavailable</div></div>
        </div>)}
      </section> : !rows ? <div className="gochat-message-info-status" role="status">Loading message info…</div>
        : <>
          {!rows.length && <div className="gochat-message-info-status">No recipient information available.</div>}
          {!!rows.length && <section className="gochat-message-info-section">
            <h3><DoubleCheck read/><span>Read by</span></h3>
            {read.map(person => recipientRow(person, person.read_at!))}
            {rows.length > read.length && <div className="gochat-message-info-remaining">{rows.length - read.length} remaining</div>}
          </section>}
          {rows.length > read.length && <section className="gochat-message-info-section">
            <h3><DoubleCheck read={false}/><span>Delivered to</span></h3>
            {delivered.map(person => recipientRow(person, person.delivered_at!))}
            {!!pending.length && <div className="gochat-message-info-remaining">{pending.length} remaining</div>}
          </section>}
        </>}
    </div>
  </aside>
}
