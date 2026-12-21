'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Clock, Copy, FileText, Forward, Info, Pencil, Reply, SmilePlus, Trash2 } from 'lucide-react'
import { showErrorToast } from '@/lib/ui-toast'
import type { Message } from './MessagesView'

type Props = {
  message: Message
  mine: boolean
  group: boolean
  replyText: string | undefined
  fileUrl: string | undefined
  receipt: { recipients: number; delivered: number; read_count: number } | undefined
  menuOpen: boolean
  onMenuChange: (id: string | null) => void
  onReply: () => void
  onForward: () => void
  onEdit: () => void
  onDelete: () => void
  onReact: (emoji: string) => void
  onRetry: () => void
  onVote: (id: string) => void
}

const menuItemClass = 'flex min-h-[38px] w-full cursor-pointer items-center gap-2.5 rounded-[10px] border-0 bg-transparent px-2.5 py-[7px] text-left text-[13px] font-medium leading-[1.3] text-[var(--crm-muted)] transition-[background-color,color] duration-[180ms] ease-[ease] hover:bg-[var(--crm-panel)] hover:text-[var(--crm-ink)] focus-visible:bg-[var(--crm-panel)]'

export function DoubleCheck({ read }: { read: boolean }) {
  return <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" role="img"
    aria-label={read ? 'Read' : 'Delivered'} className={read ? 'text-[#007bfc]' : 'text-[rgba(0,0,0,0.6)]'}>
    <path d="M14.73 6.01a1 1 0 0 1 1.41-.15l.01.01a1 1 0 0 1 .15 1.41L7.6 18.01a1 1 0 0 1-.73.37h-.05c-.26 0-.52-.11-.71-.3l-4.03-4.09a.99.99 0 0 1 0-1.41.99.99 0 0 1 1.41 0l3.25 3.29 7.99-9.86Zm5.71.12a1 1 0 0 1 1.41-.15h-.01a1 1 0 0 1 .15 1.41l-8.41 10.45a1 1 0 0 1-.73.37h-.05a1 1 0 0 1-.71-.3l-1.36-1.26a.55.55 0 0 1-.02-.81l.56-.68c.21-.2.53-.21.75-.03l.71.58 7.71-9.58Z"/>
  </svg>
}

export function GoChatMessageBubble({ message: m, mine, group, replyText, fileUrl, receipt, menuOpen,
  onMenuChange, onReply, onForward, onEdit, onDelete, onReact, onRetry, onVote }: Props) {
  const trigger = useRef<HTMLButtonElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const reactionTrigger = useRef<HTMLButtonElement>(null)
  const [position, setPosition] = useState({ top: 0, left: 0 })
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number; maxHeight: number; origin: string } | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)

  useLayoutEffect(() => {
    if (!menuOpen || !bubble.current || !menu.current) return
    const anchor = bubble.current.getBoundingClientRect()
    const viewport = bubble.current.closest('[data-gochat-message-scroll]')?.getBoundingClientRect()
    const topEdge = Math.max(8, viewport?.top ?? 0) + 8
    const bottomEdge = Math.min(window.innerHeight - 8, viewport?.bottom ?? window.innerHeight) - 8
    const leftEdge = Math.max(8, viewport?.left ?? 0) + 8
    const rightEdge = Math.min(window.innerWidth - 8, viewport?.right ?? window.innerWidth) - 8
    const above = Math.max(0, anchor.top - 8 - topEdge)
    const below = Math.max(0, bottomEdge - anchor.bottom - 8)
    const height = menu.current.offsetHeight
    const openAbove = above >= height || above >= below
    const available = openAbove ? above : below
    const renderedHeight = Math.min(height, available)
    setMenuPosition({
      left: Math.max(leftEdge, Math.min(rightEdge - menu.current.offsetWidth, mine ? anchor.right - menu.current.offsetWidth : anchor.left)),
      top: openAbove ? anchor.top - 8 - renderedHeight : anchor.bottom + 8,
      maxHeight: available,
      origin: `${openAbove ? 'bottom' : 'top'} ${mine ? 'right' : 'left'}`,
    })
  }, [menuOpen, mine])

  useEffect(() => {
    if (!menuOpen && !pickerOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node) && !reactionTrigger.current?.contains(event.target as Node)) {
        onMenuChange(null)
        setPickerOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onMenuChange(null)
        setPickerOpen(false)
        if (pickerOpen) reactionTrigger.current?.focus()
        else trigger.current?.focus()
      }
    }
    const closeOnMove = (event: Event) => {
      if (event.target instanceof Node && menu.current?.contains(event.target)) return
      onMenuChange(null)
      setPickerOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', closeOnMove)
    window.addEventListener('scroll', closeOnMove, true)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', closeOnMove)
      window.removeEventListener('scroll', closeOnMove, true)
    }
  }, [menuOpen, pickerOpen, onMenuChange])

  function toggleMenu() {
    if (menuOpen) { onMenuChange(null); return }
    setPickerOpen(false)
    setMenuPosition(null)
    onMenuChange(m.id)
  }

  function toggleReactions() {
    if (pickerOpen) { setPickerOpen(false); return }
    const rect = reactionTrigger.current?.getBoundingClientRect()
    if (!rect) return
    onMenuChange(null)
    setPosition({ left: Math.max(8, Math.min(window.innerWidth - 220, rect.left - 80)), top: Math.max(8, rect.top - 44) })
    setPickerOpen(true)
  }

  async function copyMessage() {
    try { await navigator.clipboard.writeText(m.body) }
    catch { showErrorToast("Couldn't copy the message. Please try again.") }
  }

  const read = !!receipt && receipt.recipients > 0 && receipt.read_count === receipt.recipients
  const delivered = !!receipt && receipt.delivered > 0
  const compact = !!m.body && m.body.length <= 24 && !/[\r\n]/.test(m.body) && !m.replyTo && !m.attachmentPath && m.kind !== 'poll'
  const timeLabel = new Date(m.createdAt).toLocaleTimeString('en-US', {
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
  }).replace(/[\u00a0\u202f]/g, ' ')
  return <div className={`flex w-full min-w-0 ${mine ? 'justify-end' : 'justify-start'}`}>
    <div ref={bubble} className={`group/message relative w-max max-w-[80%] rounded-[8px] pl-[9px] pr-[7px] pt-[6px] pb-[8px] shadow-sm ${mine ? 'mr-2 rounded-tr-none bg-[#d9fdd3]' : 'rounded-tl-none bg-[#fdfdfa]'}`}>
      <span aria-hidden="true" className={`pointer-events-none absolute top-0 h-2.5 w-2 [clip-path:path('M0_0H8C4_2_2.5_5.5_0_10Z')] ${mine ? '-right-2 bg-[#d9fdd3]' : '-left-2 -scale-x-100 bg-[#fdfdfa]'}`} />
      {!m.deletedAt && <button ref={reactionTrigger} type="button" aria-label="React to message" aria-expanded={pickerOpen} onClick={toggleReactions}
        className={`absolute top-1/2 -translate-y-1/2 rounded-full bg-[#fdfdfa] p-1 text-[#66726c] shadow-sm opacity-0 transition-opacity group-hover/message:opacity-100 focus-visible:opacity-100 ${mine ? 'right-full mr-1' : 'left-full ml-1'} ${pickerOpen ? 'opacity-100' : ''}`}>
        <SmilePlus size={16}/>
      </button>}
      <button ref={trigger} type="button" aria-label="Message actions" aria-expanded={menuOpen} onClick={toggleMenu}
        className={`absolute right-0 z-10 rounded-bl-lg p-0.5 text-[#66726c] opacity-0 transition-opacity group-hover/message:opacity-100 focus-visible:opacity-100 ${compact ? '-top-3 rounded-full' : 'top-0'} ${mine ? 'bg-[#d9fdd3]' : 'bg-[#fdfdfa]'} ${menuOpen ? 'opacity-100' : ''}`}>
        <ChevronDown size={16}/>
      </button>
      {group && !mine && <div className="text-xs font-semibold text-[#1d4b40]">{m.senderName}</div>}
      {m.replyTo && <div className="mb-1 border-l-2 border-[#1d4b40] bg-[#fdfdfa]/50 px-2 text-xs">{replyText || 'Reply to a message'}</div>}
      {m.attachmentPath && fileUrl && (m.kind === 'image'
        ? <a href={fileUrl} target="_blank" rel="noopener noreferrer"><img src={fileUrl} alt={m.attachmentName || 'Attached image'} className="max-h-72 max-w-full rounded-lg object-contain"/></a>
        : <a href={fileUrl} download={m.attachmentName || true} className="flex items-center gap-2 text-sm text-[#1d4b40]"><FileText size={18}/>{m.attachmentName || 'Document'}</a>)}
      <div className="font-[Roboto_Variable,Roboto,Segoe_UI,Helvetica_Neue,Helvetica,Arial,sans-serif] text-[14px] leading-5 text-[#15201c]">
        {!!m.body && <><span className="whitespace-pre-wrap break-words">{m.body}</span>{' '}</>}
        <span className={`relative top-[7.5px] inline-block whitespace-nowrap align-baseline text-[11px] leading-[15px] text-[#66726c] ${mine && m.delivery !== 'failed' ? 'pr-[19px]' : ''}`}>
          {m.editedAt && <span className="mr-1">edited</span>}
          {timeLabel}
          {mine && <span className={m.delivery === 'failed' ? 'ml-1 inline-block' : 'absolute right-0 top-1/2 flex w-[16px] -translate-y-1/2 items-center justify-center'}>
            {m.delivery === 'sending' ? <Clock size={14} aria-label="Sending"/> : m.delivery === 'failed'
              ? <button onClick={onRetry} className="text-red-700 underline">Retry</button>
              : read || delivered ? <DoubleCheck read={read}/>
                : <Check size={16} aria-label="Sent"/>}
          </span>}
        </span>
      </div>
      {m.forwardedFrom && <small className="text-[#66726c]">Forwarded</small>}
      {m.kind === 'poll' && m.pollOptions?.map(option => <button key={option.id} onClick={() => onVote(option.id)} className="mt-1 flex w-full justify-between rounded-lg border bg-[#fdfdfa] px-3 py-2 text-left text-sm"><span>{option.mine ? 'Yes ' : 'No '}{option.label}</span><span>{option.votes}</span></button>)}
      {!!m.reactions?.length && <div className="mt-1 text-xs">{m.reactions.map(r => r.emoji).join(' ')}</div>}
    </div>
    {menuOpen && createPortal(<div ref={menu} role="menu" className="gochat-message-menu" style={menuPosition ? {
      top: menuPosition.top, left: menuPosition.left, maxHeight: menuPosition.maxHeight,
      transformOrigin: menuPosition.origin,
      '--menu-enter-y': menuPosition.origin.startsWith('bottom') ? '8px' : '-8px',
    } as React.CSSProperties : { visibility: 'hidden' }}>
        {mine && <button role="menuitem" className={menuItemClass} onClick={() => { onMenuChange(null); setInfoOpen(true) }}><Info size={14}/>Message info</button>}
        <button role="menuitem" className={menuItemClass} onClick={() => { onReply(); onMenuChange(null) }}><Reply size={14}/>Reply</button>
        {!!m.body && <button role="menuitem" className={menuItemClass} onClick={() => { void copyMessage(); onMenuChange(null) }}><Copy size={14}/>Copy</button>}
        <button role="menuitem" className={menuItemClass} onClick={() => { onForward(); onMenuChange(null) }}><Forward size={14}/>Forward</button>
        {mine && !m.deletedAt && <>
          <button role="menuitem" className={menuItemClass} onClick={() => { onEdit(); onMenuChange(null) }}><Pencil size={14}/>Edit</button>
          <button role="menuitem" className={menuItemClass} onClick={() => { onDelete(); onMenuChange(null) }}><Trash2 size={14}/>Delete</button>
        </>}
    </div>, document.body)}
    {pickerOpen && createPortal(<div ref={menu} style={position} className="fixed z-50 flex w-[212px] justify-between rounded-full bg-[#fdfdfa] px-2 py-1 shadow-lg ring-1 ring-[#d6dad0]">
      {['👍', '❤️', '😂', '😮', '😢', '🙏'].map(emoji => <button key={emoji} onClick={() => { onReact(emoji); setPickerOpen(false) }} className="rounded-full p-1 text-base hover:bg-[#f2f4ee]">{emoji}</button>)}
    </div>, document.body)}
    {infoOpen && createPortal(<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={() => setInfoOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Message info" className="w-72 rounded-xl bg-[#fdfdfa] p-4 text-sm shadow-lg" onClick={event => event.stopPropagation()}>
        <h2 className="mb-3 font-semibold">Message info</h2>
        <p>Read: {receipt ? `${receipt.read_count} of ${receipt.recipients}` : 'Unavailable'}</p>
        <p>Delivered: {receipt ? `${receipt.delivered} of ${receipt.recipients}` : 'Unavailable'}</p>
        <button className="mt-4 text-[#1d4b40]" onClick={() => setInfoOpen(false)}>Close</button>
      </div>
    </div>, document.body)}
  </div>
}
