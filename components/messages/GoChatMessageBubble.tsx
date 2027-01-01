'use client'
import { TbChecks } from 'react-icons/tb'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { goChatReferenceFont } from './gochat-reference-font'
import { AlertCircle, Ban, Check, Clock, Download, MoreVertical, PinOff, Plus, Reply, SmilePlus } from 'lucide-react'
import { TbPinned as Pin } from 'react-icons/tb'
import { GoChatAttachment } from './GoChatAttachment'
import { GoChatQuotedMessage } from './GoChatQuotedMessage'
import { HiOutlinePencil } from 'react-icons/hi'
import { GoChatForwardIcon, GoChatMenuIcon } from './GoChatMenuIcon'
import { showErrorToast } from '@/lib/ui-toast'
import { downloadGoChatFile } from '@/lib/gochat/download'
import { GoChatEditorEmojiPicker } from './GoChatEditorEmojiPicker'
import { GoChatEmojiText } from './GoChatEmojiText'
import { GoChatLinkedText } from './GoChatLinkedText'
import { GoChatLinkPreview, useGoChatPreview } from './GoChatLinkPreview'
import { firstGoChatLink } from '@/lib/gochat/links'
import { Avatar } from '@/components/ui/primitives'
import { ROLE_STYLES } from '@/lib/constants'
import type { AppRole } from '@/types/database'

import type { Message, Person } from './MessagesView'

type Props = {
  message: Message
  mine: boolean
  group: boolean
  sender?: Person
  showSender?: boolean
  replyText: string | undefined
  replyLabel?: string
  replySource?: Message
  replyThumbnail?: string
  replyPdfUrl?: string
  onJumpReply?: () => void
  fileUrl: string | undefined
  onRequestPdfUrl?: (paths: string[]) => void
  receipt: { recipients: number; delivered: number; read_count: number } | undefined
  menuOpen: boolean
  onMenuChange: (id: string | null) => void
  onMessageInfo: () => void
  onPrefetchInfo?: () => void
  onReply: () => void
  onReplyPrivately?: () => void
  onForward: () => void
  onMenuForward: () => void
  onEdit: () => void
  onDelete: () => void
  onDeleteForMe?: () => Promise<boolean>
  onSelectDelete?: () => void
  pinned: boolean
  onPin?: () => void
  onReact: (emoji: string) => void
  viewerId: string
  reactionNames: Record<string, string>
  reactionAvatars: Record<string, string | null>
  recentReactions: string[]
  onRetry: () => void
  onVote: (id: string) => void
  onMessageSender?: () => void
  onHideDeleted: () => void
}

const menuItemBaseClass = 'flex min-h-9 w-full cursor-pointer items-center rounded-xl border-0 pr-3 text-left text-[14px] font-normal leading-5 transition-colors'
const menuItemClass = `${menuItemBaseClass} bg-transparent text-[#0a0a0a] hover:bg-[var(--crm-panel)] focus-visible:bg-[var(--crm-panel)]`
const deleteMenuItemClass = `${menuItemBaseClass} bg-transparent text-[#0a0a0a] hover:bg-[#FEF3F2] focus-visible:bg-[#FEF3F2]`

export function getGoChatForwardLabel(message: Message) {
  if (message.deletedAt) return null
  if (message.forwardCount != null) return message.forwardCount >= 5 ? 'Forwarded many times' : message.forwardCount > 0 ? 'Forwarded' : null
  return message.forwardedFrom ? 'Forwarded' : null
}

function AttachmentCaption({ text, time, zip = false }: { text: string; time: React.ReactNode; zip?: boolean }) {
  if (zip) return <div className="relative w-[330px] max-w-full pl-[6px] pr-[4px] pb-[5px] pt-[6px] text-[14.2px] leading-[19px] text-[#0a0a0a]">
    <span className="whitespace-pre-wrap [overflow-wrap:break-word]"><GoChatLinkedText text={text} mine={false} expandable={false}/></span>{' '}
    <span aria-hidden="true" className="invisible inline-block align-bottom">{time}</span>
    <span className="absolute bottom-0 right-[4px]">{time}</span>
  </div>
  return <div className="w-[330px] max-w-full pl-[6px] pr-[4px] pb-[5px] pt-[6px] text-[14.2px] leading-[19px] text-[#0a0a0a]">
    <span className="whitespace-pre-wrap [overflow-wrap:anywhere]"><GoChatLinkedText text={text} mine={false} expandable={false}/></span>{' '}
    <span className="ml-1 inline-block align-bottom">{time}</span>
  </div>
}

export function DoubleCheck({ read }: { read: boolean }) {
  return <TbChecks size={16} role="img" aria-label={read ? 'Read' : 'Delivered'} className={read ? 'text-[#007bfc]' : 'text-[rgba(0,0,0,0.6)]'}/>
}

export function GoChatMessageBubble({ message: m, mine, group, sender, showSender = true, replyText, replyLabel, replySource, replyThumbnail, replyPdfUrl, onJumpReply, fileUrl, onRequestPdfUrl, receipt, menuOpen, viewerId, reactionNames, reactionAvatars, recentReactions,
  onMenuChange, onMessageInfo, onPrefetchInfo, onReply, onReplyPrivately, onForward, onMenuForward, onEdit, onDelete, onDeleteForMe, onSelectDelete, pinned, onPin, onReact, onRetry, onVote, onMessageSender, onHideDeleted }: Props) {
  const trigger = useRef<HTMLButtonElement>(null)
  const contextPoint = useRef<{ x: number; y: number } | null>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const reactionTrigger = useRef<HTMLButtonElement>(null)
  const fileError = useRef<HTMLDivElement>(null)
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number; maxHeight: number; origin: string } | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [deleteForMeOpen, setDeleteForMeOpen] = useState(false)
  const [deletingForMe, setDeletingForMe] = useState(false)
  const [fullPicker, setFullPicker] = useState(false)
  const [reactionDetails, setReactionDetails] = useState(false)
  const [detailPosition, setDetailPosition] = useState<{ top: number; left: number } | null>(null)
  const [detailEmoji, setDetailEmoji] = useState<string | null>(null)
  const detailsPanel = useRef<HTMLDivElement>(null)
  const [reactionPosition, setReactionPosition] = useState<{ top: number; left: number } | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [fileErrorOpen, setFileErrorOpen] = useState(false)
  const [toolbarAbove, setToolbarAbove] = useState(false)
  const [toolbarActive, setToolbarActive] = useState(false)
  const [pdfInteracted, setPdfInteracted] = useState(false)

  useEffect(() => {
    if (!fileErrorOpen) return
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setFileErrorOpen(false) }
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('keydown', escape)
    }
  }, [fileErrorOpen])

  useEffect(() => {
    if (!deleteOpen) return
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setDeleteOpen(false) }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [deleteOpen])

  const [previewVisible, setPreviewVisible] = useState(false)
  useEffect(() => {
    if (!bubble.current || m.kind !== 'text' || m.deletedAt || m.linkPreviewDisabled || !firstGoChatLink(m.body)) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setPreviewVisible(true)
        observer.disconnect()
      }
    })
    observer.observe(bubble.current)
    return () => observer.disconnect()
  }, [m.body, m.kind, m.deletedAt, m.linkPreviewDisabled])
  const { url: previewUrl, preview } = useGoChatPreview(m.body, previewVisible && m.kind === 'text' && !m.deletedAt && !m.linkPreviewDisabled)
  const attachmentPath = m.attachmentPath
  const positionToolbar = useCallback(() => {
    const anchor = bubble.current?.getBoundingClientRect()
    const viewport = bubble.current?.closest('[data-gochat-message-scroll]')?.getBoundingClientRect()
    if (!anchor || !viewport) return
    if (attachmentPath) {
      setToolbarAbove(anchor.top - viewport.top >= 36)
      return
    }
    const space = mine ? anchor.left - viewport.left : viewport.right - anchor.right
    setToolbarAbove(space < 112)
  }, [mine, attachmentPath])

  useLayoutEffect(() => {
    if (!toolbarActive) return
    const scroll = bubble.current?.closest('[data-gochat-message-scroll]')
    const update = () => positionToolbar()
    update()
    scroll?.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      scroll?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [toolbarActive, positionToolbar])

  useLayoutEffect(() => {
    if (!menuOpen || !bubble.current || !trigger.current || !menu.current) return
    const anchor = trigger.current.getBoundingClientRect()
    const toolbar = trigger.current.closest('.gochat-message-hover-toolbar')?.getBoundingClientRect() ?? anchor
    const viewport = bubble.current.closest('[data-gochat-message-scroll]')?.getBoundingClientRect()
    const topEdge = Math.max(8, viewport?.top ?? 0) + 8
    const bottomEdge = Math.min(window.innerHeight - 8, viewport?.bottom ?? window.innerHeight) - 8
    const leftEdge = Math.max(8, viewport?.left ?? 0) + 8
    const rightEdge = Math.min(window.innerWidth - 8, viewport?.right ?? window.innerWidth) - 8
    const menuGap = 4
    const above = Math.max(0, toolbar.top - menuGap - topEdge)
    const below = Math.max(0, bottomEdge - toolbar.bottom - menuGap)
    const height = menu.current.offsetHeight
    if (contextPoint.current) {
      const { x, y } = contextPoint.current
      setMenuPosition({
        left: Math.max(leftEdge, Math.min(rightEdge - menu.current.offsetWidth, x)),
        top: Math.max(topEdge, Math.min(bottomEdge - height, y)),
        maxHeight: bottomEdge - topEdge,
        origin: 'top left',
      })
      return
    }
    const openAbove = below < height && above > below
    const available = openAbove ? above : below
    const renderedHeight = Math.min(height, available)
    setMenuPosition({
      left: Math.max(leftEdge, Math.min(rightEdge - menu.current.offsetWidth, anchor.right - menu.current.offsetWidth)),
      top: openAbove ? toolbar.top - menuGap - renderedHeight : toolbar.bottom + menuGap,
      maxHeight: available,
      origin: `${openAbove ? 'bottom' : 'top'} right`,
    })
  }, [menuOpen, mine, m.attachmentPath])

  useEffect(() => {
    if (!menuOpen && !pickerOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !(event.target instanceof Element && event.target.closest('[data-gochat-emoji-picker], [data-gochat-reaction-popover]')) && !trigger.current?.contains(event.target as Node) && !reactionTrigger.current?.contains(event.target as Node)) {
        onMenuChange(null)
        setPickerOpen(false)
        if (document.activeElement === trigger.current) trigger.current?.blur()
        if (document.activeElement === reactionTrigger.current) reactionTrigger.current?.blur()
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
      if (event.target instanceof Element && event.target.closest('[data-gochat-emoji-picker]')) return
      onMenuChange(null)
      setPickerOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside, true)
    document.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', closeOnMove)
    window.addEventListener('scroll', closeOnMove, true)
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true)
      document.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', closeOnMove)
      window.removeEventListener('scroll', closeOnMove, true)
    }
  }, [menuOpen, pickerOpen, onMenuChange])

  function toggleMenu() {
    contextPoint.current = null
    if (menuOpen) { onMenuChange(null); return }
    setPickerOpen(false)
    setMenuPosition(null)
    onMenuChange(m.id)
  }

  useLayoutEffect(() => {
    if (!pickerOpen || !bubble.current) return
    const rect = bubble.current.getBoundingClientRect()
    const width = Math.min(300, window.innerWidth - 16)
    setReactionPosition({
      left: Math.max(8, Math.min(mine ? rect.right - width : rect.left, window.innerWidth - width - 8)),
      top: rect.top >= 52 ? rect.top - 48 : Math.min(rect.bottom + 4, window.innerHeight - 48),
    })
  }, [pickerOpen, mine])

  const reactions = [...new Set((m.reactions ?? []).map(r => r.emoji))]
  useEffect(() => {
    if (!reactionDetails) return
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setReactionDetails(false) }
    const outside = (event: PointerEvent) => {
      if (!detailsPanel.current?.contains(event.target as Node)) setReactionDetails(false)
    }
    document.addEventListener('keydown', close)
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('resize', closeDetails)
    window.addEventListener('scroll', closeDetails, true)
    function closeDetails() { setReactionDetails(false) }
    return () => {
      document.removeEventListener('keydown', close)
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('resize', closeDetails)
      window.removeEventListener('scroll', closeDetails, true)
    }
  }, [reactionDetails])
  useLayoutEffect(() => {
    if (!reactionDetails || !bubble.current) return
    const rect = bubble.current.getBoundingClientRect()
    const width = Math.min(375, window.innerWidth - 16)
    const height = Math.min(detailsPanel.current?.offsetHeight || 256, window.innerHeight - 16)
    setDetailPosition({
      left: Math.max(8, Math.min(mine ? rect.right - width : rect.left, window.innerWidth - width - 8)),
      top: Math.max(8, Math.min(rect.bottom + 8 + height <= window.innerHeight - 8 ? rect.bottom + 8 : rect.top - height - 8, window.innerHeight - height - 8)),
    })
  }, [reactionDetails, mine, detailEmoji])
  function toggleReactions() {
    if (pickerOpen) { setPickerOpen(false); setFullPicker(false); return }
    onMenuChange(null); setFullPicker(true); setPickerOpen(true)
  }

  function selectReaction(emoji: string) {
    const own = m.reactions?.find(r => r.profileId === viewerId)
    onReact(own?.emoji === emoji ? '' : emoji)
    onMenuChange(null)
    setPickerOpen(false)
    setFullPicker(false)
  }

  async function copyMessage() {
    try { await navigator.clipboard.writeText(m.body) }
    catch { showErrorToast("Couldn't copy the message. Please try again.") }
  }

  const read = !!receipt && receipt.recipients > 0 && receipt.read_count === receipt.recipients
  const delivered = !!receipt && receipt.delivered > 0
  const hasAttachment = !!m.attachmentPath && !m.deletedAt
  const isPdf = hasAttachment && /\.pdf$/i.test(m.attachmentName ?? '')
  const isZip = hasAttachment && /\.zip$/i.test(m.attachmentName ?? '')
  const isTxt = (hasAttachment || !!m.localFile) && /\.txt$/i.test(m.attachmentName ?? '')
  const isCompactFileCard = isZip || isTxt
  const senderColor = sender?.role ? ROLE_STYLES[sender.role as AppRole]?.avatar.split(' ').find(value => value.startsWith('text-')) : undefined
  const timeLabel = new Date(m.createdAt).toLocaleTimeString('en-US', {
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
  }).replace(/[\u00a0\u202f]/g, ' ')
  if (m.localFile || m.delivery === 'failed') return <div className="flex w-full min-w-0 justify-end">
    <div ref={bubble} onContextMenu={event => {
      if (!onSelectDelete || (m.filePhase !== 'failed' && m.delivery !== 'failed')) return
      event.preventDefault()
      contextPoint.current = { x: event.clientX, y: event.clientY }
      setMenuPosition(null)
      onMenuChange(m.id)
    }} className={`${goChatReferenceFont.className} gochat-message-bubble gochat-message-bubble-outgoing relative mr-2 w-max max-w-[80%] rounded-[7.5px] rounded-tr-none p-[3px] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]`}>
      {m.localFile && <GoChatAttachment message={m} mine metadata={(isPdf || isCompactFileCard) && !m.body ? () => <span className="inline-flex items-center gap-[2px] text-[12px] leading-[15px] text-black/60">{timeLabel}{m.filePhase !== 'failed' && <Clock size={14} aria-label="Pending"/>}</span> : undefined}/>}
      {(isPdf || isCompactFileCard) && !!m.body ? <AttachmentCaption text={m.body} zip={isCompactFileCard} time={<span className="inline-flex items-center gap-[2px] text-[12px] leading-[15px] text-black/60">{timeLabel}{m.filePhase !== 'failed' && <Clock size={14} aria-label="Pending"/>}</span>}/>
        : (!isPdf && !isCompactFileCard && <>{m.body && <div className="px-2 pt-1 text-sm break-words"><GoChatEmojiText text={m.body}/></div>}
          <div className="flex items-center justify-end gap-1 px-1.5 pb-1 text-[12px] text-black/60">{timeLabel}{m.filePhase !== 'failed' && <Clock size={14} aria-label="Pending"/>}</div></>)}
      {(m.filePhase === 'failed' || m.delivery === 'failed') && onSelectDelete && <div className="absolute left-0 top-0 z-10 pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100">
        <div className="flex rounded-full bg-white p-1 text-[#0a0a0a] shadow-[0_12px_16px_-4px_rgba(10,10,10,0.1)]">
        <button ref={trigger} type="button" aria-label="Failed message actions" aria-expanded={menuOpen} onClick={toggleMenu}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-transparent p-0 text-[#0a0a0a] focus-visible:outline-2 focus-visible:outline-offset-2"><MoreVertical size={20}/></button>
        </div>
        {menuOpen && createPortal(<div ref={menu} role="menu" className={`gochat-message-menu ${goChatReferenceFont.className}`} style={menuPosition ? {
          top: menuPosition.top, left: menuPosition.left, maxHeight: menuPosition.maxHeight,
          transformOrigin: menuPosition.origin,
          '--menu-enter-y': menuPosition.origin.startsWith('bottom') ? '8px' : '-8px',
        } as React.CSSProperties : { visibility: 'hidden' }}>
          {m.localFile && <button role="menuitem" type="button" className={menuItemClass} onClick={() => {
            const url = URL.createObjectURL(m.localFile!)
            const link = document.createElement('a')
            link.href = url; link.download = m.localFile!.name; link.click()
            window.setTimeout(() => URL.revokeObjectURL(url), 1000)
            onMenuChange(null)
          }}><span className="flex w-10 shrink-0 justify-center"><Download size={18}/></span>Download</button>}
          {!m.localFile && !!m.body && <button role="menuitem" type="button" className={menuItemClass} onClick={() => { void copyMessage(); onMenuChange(null) }}><GoChatMenuIcon name="copy"/>Copy</button>}
          <div role="separator" className="my-1 border-t border-black/10"/>
          <button role="menuitem" type="button" className={deleteMenuItemClass} onClick={() => { onMenuChange(null); onSelectDelete() }}><GoChatMenuIcon name="delete"/>Delete</button>
        </div>, document.body)}
      </div>}
      {(m.filePhase === 'failed' || m.delivery === 'failed') && <div ref={fileError} className="absolute left-full top-1/2 z-20 ml-2 -translate-y-1/2">
        <button type="button" aria-label="Message was not sent" aria-expanded={fileErrorOpen} onClick={() => setFileErrorOpen(!fileErrorOpen)}
          className="group/error relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-[0.8px] border-white bg-[#ea0038] text-white shadow-[0_1px_3px_rgba(11,20,26,0.4)]">
          <AlertCircle size={16}/>
        </button>
        {fileErrorOpen && createPortal(<div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40"
          onClick={() => setFileErrorOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Your message was not sent."
            onClick={event => event.stopPropagation()}
            className={`${goChatReferenceFont.className} flex w-[280px] max-w-[90vw] flex-col rounded-[28px] bg-white px-4 pb-4 pt-6 text-center text-[#0a0a0a] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.2)]`}>
            <p className="mb-6 min-h-[56px] px-2 text-[22px] font-normal leading-[28px]">Your message was not sent.</p>
            <button autoFocus onClick={() => { setFileErrorOpen(false); onRetry() }}
              className="h-10 rounded-full bg-[#1daa61] px-6 text-[14px] font-semibold leading-5 text-white hover:bg-[#1b8755]">Try again</button>
            <button onClick={() => setFileErrorOpen(false)}
              className="mt-2 h-10 rounded-full px-4 text-[14px] font-semibold leading-5 text-[#1b8755] hover:bg-black/5">Cancel</button>
          </div>
        </div>, document.body)}
      </div>}
    </div>
  </div>
  const renderTime = (onMedia: boolean) => <span className={`${hasAttachment ? '' : 'relative top-[5px]'} inline-flex h-[15px] shrink-0 items-center gap-[2px] whitespace-nowrap text-[12px] font-normal not-italic leading-[16px] ${onMedia ? 'text-white' : 'text-black/60'} ${mine || hasAttachment || m.replyTo ? '' : 'ml-[4px] align-bottom'}`}>
    {pinned && !m.deletedAt && <Pin size={12} aria-label="Pinned"/>}
    {!m.deletedAt && m.editedAt && <span className="mr-1">edited</span>}{timeLabel}
    {mine && !m.deletedAt && (m.delivery === 'sending' ? <Clock size={14} aria-label="Sending"/> : m.delivery === 'failed'
      ? <button onClick={onRetry} className="text-red-700 underline">Retry</button>
      : read || delivered ? <DoubleCheck read={read}/> : <Check size={16} aria-label="Sent"/>)}
  </span>
  return <div className={`flex w-full min-w-0 ${reactions.length && !m.deletedAt ? 'pb-3' : ''} ${mine ? 'justify-end' : 'justify-start'}`}>
    {group && !mine && <div data-gochat-sender-avatar className="mr-3 w-7 shrink-0 self-start">
      {showSender && <Avatar name={sender?.name || m.senderName} src={sender?.avatar} role={sender?.role as AppRole | undefined} size="sm" />}
    </div>}
    <div ref={bubble} onContextMenu={event => {
      if (m.deletedAt || m.delivery) return
      event.preventDefault()
      contextPoint.current = { x: event.clientX, y: event.clientY }
      setMenuPosition(null)
      setPickerOpen(false)
      onMenuChange(m.id)
    }} onMouseEnter={() => { setToolbarActive(true); positionToolbar(); onPrefetchInfo?.() }} onMouseLeave={() => { setToolbarActive(false); setPdfInteracted(false) }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setToolbarActive(false) }} onFocus={event => {
      setToolbarActive(true)
      positionToolbar()
      if (event.target.matches(':focus-visible')) setPdfInteracted(false)
    }} style={!group && !mine ? { marginLeft: '8px' } : undefined} className={`${goChatReferenceFont.className} gochat-message-bubble group/message relative w-max ${m.replyTo && !m.deletedAt ? 'max-w-[65%]' : m.kind === 'text' && !hasAttachment ? 'max-w-[65%]' : 'max-w-[80%]'} rounded-[7.5px] ${hasAttachment ? 'p-[3px]' : 'pl-[9px] pr-[7px] pt-[6px] pb-[8px]'} shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] ${mine ? 'mr-2 gochat-message-bubble-outgoing' : 'gochat-message-bubble-incoming'} ${m.deletedAt || (!mine && !showSender) ? '' : mine ? 'rounded-tr-none' : 'rounded-tl-none'}`}>
      {!m.deletedAt && mine && <span aria-hidden="true" className="pointer-events-none absolute -right-2 top-0 h-2.5 w-2 [clip-path:path('M0_0H8C4_2_2.5_5.5_0_10Z')] gochat-message-bubble-outgoing" />}
      {!m.deletedAt && !mine && showSender && <svg aria-hidden="true" width="8" height="13" viewBox="0 0 8 13" className="pointer-events-none absolute -left-2 top-0">
        <path fill="#00000020" d="M1.533,3.568L8,12.193V1H2.812 C1.042,1,0.474,2.156,1.533,3.568z" />
        <path fill="var(--WDS-systems-bubble-surface-incoming)" d="M1.533,2.568L8,11.193V0L2.812,0C1.042,0,0.474,1.156,1.533,2.568z" />
      </svg>}
        {hasAttachment && !m.delivery && <button type="button" data-gochat-forward-file aria-label="Forward file" onClick={onForward}
        className={`group/forward absolute top-1/2 z-[3] flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white text-[#0a0a0a] hover:bg-[#f0f2f5] focus-visible:outline-2 focus-visible:outline-[#1d4b40] [&>svg]:relative [&>svg]:left-[0.417px] [&>svg]:top-[0.417px] ${mine ? 'right-full mr-2' : 'left-full ml-2'}`}>
        <GoChatForwardIcon/>
        <span aria-hidden="true" className="pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded bg-[#202c33] px-2 py-1 text-[12px] font-normal text-white opacity-0 transition-opacity delay-500 group-hover/forward:opacity-100 group-focus-visible/forward:opacity-100 motion-reduce:transition-none">Forward</span>
      </button>}
      {(!pdfInteracted || menuOpen || pickerOpen) && <div data-gochat-hover-toolbar={!menuOpen && !pickerOpen ? true : undefined} className={`absolute z-[60] opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none group-hover/message:opacity-100 group-has-[:focus-visible]/message:opacity-100 ${hasAttachment ? (toolbarAbove ? `bottom-full translate-y-[4px] ${mine ? 'left-0' : 'right-0'}` : `top-0 ${mine ? 'left-0' : 'right-0'}`) : toolbarAbove ? `bottom-full translate-y-[4px] ${mine ? 'right-0' : 'left-0'}` : `top-0 ${mine ? 'right-full translate-x-[4px]' : 'left-full -translate-x-[4px]'}`} ${menuOpen || pickerOpen ? 'opacity-100' : 'pointer-events-none group-hover/message:pointer-events-auto group-has-[:focus-visible]/message:pointer-events-auto'}`}>
        <div className="gochat-message-hover-toolbar">
          {!m.deletedAt && <>
            <span className="gochat-message-tool">
              <button ref={reactionTrigger} data-gochat-emoji-trigger type="button" aria-label="React to message" aria-describedby={!pickerOpen && !menuOpen ? `${m.id}-react-tip` : undefined} aria-expanded={pickerOpen} onClick={toggleReactions}><SmilePlus size={20}/></button>
              {!pickerOpen && !menuOpen && <span id={`${m.id}-react-tip`} role="tooltip" className="gochat-message-tool-tooltip">More</span>}
            </span>
            <span className="gochat-message-tool">
              <button type="button" aria-label="Reply to message" aria-describedby={!pickerOpen && !menuOpen ? `${m.id}-reply-tip` : undefined} onClick={onReply}><Reply size={20}/></button>
              {!pickerOpen && !menuOpen && <span id={`${m.id}-reply-tip`} role="tooltip" className="gochat-message-tool-tooltip">Reply</span>}
            </span>
          </>}
          <span className="gochat-message-tool">
            <button ref={trigger} type="button" aria-label="Message actions" aria-describedby={!pickerOpen && !menuOpen ? `${m.id}-menu-tip` : undefined} aria-expanded={menuOpen} onClick={toggleMenu}><MoreVertical size={20} aria-hidden="true"/></button>
            {!pickerOpen && !menuOpen && <span id={`${m.id}-menu-tip`} role="tooltip" className="gochat-message-tool-tooltip">Menu</span>}
          </span>
        </div>
      </div>}
      {group && !mine && (showSender || !!m.deletedAt) && <div className={`text-[12.8px] font-medium leading-[22px] ${hasAttachment ? 'px-[6px] pt-[3px] pb-[5px]' : '-ml-[2px]'} ${senderColor ?? 'text-[#1d4b40]'}`}>{m.senderName || sender?.name || 'Unknown sender'}</div>}
      {!m.deletedAt && m.replyTo && <div className={`min-w-0 ${hasAttachment ? 'mb-[6px]' : `-mr-[4px] mb-[6px] -ml-[6px] ${group && !mine && showSender ? 'mt-[5px]' : '-mt-[3px]'}`}`}>
        <GoChatQuotedMessage source={replySource} label={replyLabel || 'Reply'} text={replyText}
          nameClass={!mine && replySource?.senderId === m.senderId ? senderColor : undefined}
          accentClass={!mine && replySource?.senderId === m.senderId ? senderColor : undefined}
          thumbnail={replyThumbnail} onJump={onJumpReply} pdfUrl={replyPdfUrl} onRequestPdfUrl={onRequestPdfUrl}/>
      </div>}
      {getGoChatForwardLabel(m) && <div className={`flex items-center gap-1 text-[14.2px] italic leading-[19px] text-black/60 ${hasAttachment ? 'px-[6px] pb-[5px]' : 'px-[2px] pb-1'}`}>
        <GoChatForwardIcon size={16}/>{getGoChatForwardLabel(m)}
      </div>}
      {!m.deletedAt && m.attachmentPath && <div onClickCapture={() => { if (isPdf) setPdfInteracted(true) }}>
        <GoChatAttachment message={m} mine={mine} fileUrl={fileUrl} onRequestPdfUrl={onRequestPdfUrl} metadata={m.body ? undefined : renderTime}/>
      </div>}
      {(isPdf || isCompactFileCard) && !!m.body && <AttachmentCaption text={m.body} zip={isCompactFileCard} time={renderTime(false)}/>}
      {preview && previewUrl && <GoChatLinkPreview url={previewUrl} preview={preview}/>}
      {(!hasAttachment || (!isPdf && !isCompactFileCard && !!m.body)) && <div className={`${mine || (m.replyTo && !m.deletedAt) ? `flex justify-between ${m.deletedAt ? 'min-h-[23px] items-end gap-x-[3.2px]' : 'items-end gap-x-[4px]'}` : 'text-[14.2px] leading-[19px]'} text-[#0a0a0a] font-normal`}>
        {m.deletedAt ? <span className={`${mine ? 'flex' : 'inline-flex align-bottom'} items-center text-[14.2px] italic leading-[19px] text-black/60`}>
          <span className="-ml-[2px] mr-[7px] flex w-[24px] shrink-0 items-center"><Ban size={22}/></span>
          <span>{mine ? 'You deleted this message' : 'This message was deleted'}</span>
        </span> : <span className={`min-w-0 whitespace-pre-wrap break-words ${m.kind === 'text' && !hasAttachment && !firstGoChatLink(m.body) ? 'text-[14px] leading-[20px]' : 'text-[14.2px] leading-[19px]'}`}>{m.kind === 'text' && !hasAttachment
          ? <GoChatLinkedText text={m.body} mentions={group ? m.mentions : undefined} mine={mine}/> : <GoChatLinkedText text={m.body} mine={mine} expandable={false}/>}</span>}
        {renderTime(false)}
      </div>}
      {!m.deletedAt && m.kind === 'poll' && m.pollOptions && <div className="mt-3 min-w-[180px]">
        <div className="mb-2 text-xs text-black/60">Select one or more options</div>
        {m.pollOptions.map(option => {
          const total = m.pollOptions!.reduce((sum, item) => sum + item.votes, 0)
          const percent = total ? Math.round(option.votes / total * 100) : 0
          return <button key={option.id} type="button" aria-pressed={option.mine} onClick={() => onVote(option.id)} className="mb-2 block w-full rounded-lg px-1 py-1 text-left text-sm hover:bg-black/5">
            <span className="flex items-center gap-2">
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${option.mine ? 'border-[#1d4b40] bg-[#1d4b40] text-white' : 'border-black/40'}`}>{option.mine && <Check size={14}/>}</span>
              <span className="min-w-0 flex-1 break-words">{option.label}</span>
              <span className="text-xs text-black/60">{option.votes}</span>
            </span>
            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-black/10"><span className="block h-full rounded-full bg-[#1d4b40]" style={{ width: percent + '%' }}/></span>
          </button>
        })}
      </div>}
      {!m.deletedAt && !!reactions.length && <button type="button" className={`gochat-reaction-badge ${mine ? 'gochat-reaction-badge--outgoing' : ''}`}
        aria-label={m.reactions!.map(r => `${r.profileId === viewerId ? 'You' : reactionNames[r.profileId] || 'Member'}: ${r.emoji}`).join(', ')}
        title={m.reactions!.map(r => `${r.profileId === viewerId ? 'You' : reactionNames[r.profileId] || 'Member'}: ${r.emoji}`).join(', ')}
        onClick={() => { setDetailEmoji(null); setDetailPosition(null); setReactionDetails(true) }}>
        {reactions.slice(0, 3).map(emoji => <GoChatEmojiText key={emoji} text={emoji}/>)}
        {m.reactions!.length > 1 && <span>{m.reactions!.length}</span>}
      </button>}
    </div>
    {menuOpen && createPortal(<div ref={menu} role="menu" className={`gochat-message-menu ${goChatReferenceFont.className}`} style={menuPosition ? {
      top: menuPosition.top, left: menuPosition.left, maxHeight: menuPosition.maxHeight,
      transformOrigin: menuPosition.origin,
      '--menu-enter-y': menuPosition.origin.startsWith('bottom') ? '8px' : '-8px',
    } as React.CSSProperties : { visibility: 'hidden' }}>
        {m.deletedAt && onMessageSender && <button role="menuitem" className={menuItemClass} onClick={() => { onMenuChange(null); onMessageSender() }}><GoChatMenuIcon name="message"/>Message {m.senderName || sender?.name}</button>}
        {mine && !m.deletedAt && !m.delivery && <button role="menuitem" className={menuItemClass} onClick={() => { onMenuChange(null); onMessageInfo() }}><GoChatMenuIcon name="info"/>Message info</button>}
        {!m.deletedAt && <button role="menuitem" className={menuItemClass} onClick={() => { onReply(); onMenuChange(null) }}><GoChatMenuIcon name="reply"/>Reply</button>}
        {!m.deletedAt && !m.delivery && <button role="menuitem" className={menuItemClass} onClick={() => { onMenuChange(null); setFullPicker(false); setPickerOpen(true) }}><span className="flex w-10 shrink-0 justify-center"><SmilePlus size={18}/></span>React</button>}
        {onReplyPrivately && !m.deletedAt && <button role="menuitem" className={menuItemClass} onClick={() => { onReplyPrivately(); onMenuChange(null) }}><GoChatMenuIcon name="private"/>Reply privately</button>}
        {!m.deletedAt && onMessageSender && <button role="menuitem" className={menuItemClass} onClick={() => { onMenuChange(null); onMessageSender() }}><GoChatMenuIcon name="message"/>Message {m.senderName || sender?.name}</button>}
        {!m.deletedAt && !!m.body && <button role="menuitem" className={menuItemClass} onClick={() => { void copyMessage(); onMenuChange(null) }}><GoChatMenuIcon name="copy"/>Copy</button>}
        {hasAttachment && <button role="menuitem" className={menuItemClass} onClick={() => { onMenuChange(null); void downloadGoChatFile(m.id) }}>
          <span aria-hidden="true" className="flex w-10 shrink-0 justify-center"><Download size={18}/></span>Download
        </button>}
        {!m.deletedAt && !m.delivery && ['text', 'image', 'video', 'document'].includes(m.kind) && <button role="menuitem" className={menuItemClass} onClick={() => { onMenuForward(); onMenuChange(null) }}><GoChatMenuIcon name="forward"/>Forward</button>}
        {!m.deletedAt && !m.delivery && onPin && <button role="menuitem" className={menuItemClass} onClick={() => { onMenuChange(null); onPin() }}>
          <span aria-hidden="true" className="flex w-10 shrink-0 justify-center">{pinned ? <PinOff size={18}/> : <Pin size={18}/>}</span>{pinned ? 'Unpin' : 'Pin'}
        </button>}
        {mine && !m.deletedAt && !hasAttachment &&
          <button role="menuitem" className={menuItemClass} onClick={() => { onEdit(); onMenuChange(null) }}><span aria-hidden="true" className="flex w-10 shrink-0 justify-center"><HiOutlinePencil size={18}/></span>Edit</button>
        }
        {onDeleteForMe && !m.delivery && <>
          <div role="separator" className="my-1 border-t border-black/10"/>
          <button role="menuitem" className={deleteMenuItemClass} onClick={() => { onMenuChange(null); setDeleteForMeOpen(true) }}><GoChatMenuIcon name="delete"/>Delete for me</button>
        </>}
        {mine && !m.deletedAt && !m.delivery && <>
          {!onDeleteForMe && <div role="separator" className="my-1 border-t border-black/10"/>}
          <button role="menuitem" className={deleteMenuItemClass} onClick={() => { onMenuChange(null); if (onSelectDelete && !m.deletedAt && !m.delivery) onSelectDelete(); else setDeleteOpen(true) }}><GoChatMenuIcon name="delete"/>Delete</button>
        </>}
    </div>, document.body)}
    {deleteForMeOpen && createPortal(<div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 p-4" onClick={() => { if (!deletingForMe) setDeleteForMeOpen(false) }}>
      <div role="dialog" aria-modal="true" aria-label="Delete for me" onClick={event => event.stopPropagation()} className="w-full max-w-[350px] rounded-[24px] border border-[#d6dad0] bg-[#fdfdfa] p-5 shadow-xl">
        <h2 className="mb-5 text-center text-xl font-medium text-[#15201c]">Delete for me?</h2>
        <button type="button" disabled={deletingForMe} onClick={async () => {
          if (!onDeleteForMe) return
          setDeletingForMe(true)
          try { if (await onDeleteForMe()) setDeleteForMeOpen(false) } finally { setDeletingForMe(false) }
        }} className="w-full rounded-full border border-[#d6dad0] px-4 py-2.5 text-sm font-medium text-[#b42318]">Delete for me</button>
        <button type="button" autoFocus disabled={deletingForMe} onClick={() => setDeleteForMeOpen(false)} className="mt-2 w-full rounded-full px-4 py-2.5 text-sm font-medium text-[#1d4b40]">Cancel</button>
      </div>
    </div>, document.body)}
    {deleteOpen && createPortal(<div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 p-4" onClick={() => setDeleteOpen(false)}>
      <div role="dialog" aria-modal="true" aria-labelledby={`delete-message-${m.id}`} onClick={event => event.stopPropagation()} className="w-full max-w-[350px] rounded-[24px] border border-[#d6dad0] bg-[#fdfdfa] p-5 shadow-xl">
        <h2 id={`delete-message-${m.id}`} className="mb-5 text-center text-xl font-medium text-[#15201c]">Delete message?</h2>
        <button type="button" onClick={() => { setDeleteOpen(false); if (m.deletedAt) onHideDeleted(); else onDelete() }} className="w-full rounded-full border border-[#d6dad0] bg-transparent px-4 py-2.5 text-sm font-medium text-[#b42318] transition-colors hover:bg-[#FEF3F2] focus-visible:bg-[#FEF3F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b42318]">{m.deletedAt ? 'Remove from this view' : 'Delete for everyone'}</button>
        <button type="button" autoFocus onClick={() => setDeleteOpen(false)} className="mt-2 w-full rounded-full px-4 py-2.5 text-sm font-medium text-[#1d4b40] hover:bg-[#f2f4ee]">Cancel</button>
      </div>
    </div>, document.body)}
    {pickerOpen && !fullPicker && reactionPosition && createPortal(
      <div data-gochat-reaction-popover role="toolbar" aria-label="React to message" className="gochat-reaction-picker"
        style={reactionPosition}>
        {['👍', '❤️', '😂', '😮', '😢', '🙏'].map(emoji => <button key={emoji} type="button"
          aria-label={emoji} aria-pressed={m.reactions?.some(r => r.profileId === viewerId && r.emoji === emoji) ?? false}
          onClick={() => selectReaction(emoji)}><GoChatEmojiText text={emoji}/></button>)}
        <button type="button" aria-label="More reactions" onClick={() => setFullPicker(true)}><Plus size={18}/></button>
      </div>, document.body)}
    {pickerOpen && fullPicker && <GoChatEditorEmojiPicker mode="reaction" recentReactions={recentReactions} rememberRecent={false} anchor={reactionTrigger.current ?? bubble.current} placement="top" align={mine ? 'end' : 'start'} onClose={() => { setPickerOpen(false); setFullPicker(false) }} onSelect={selectReaction}/>}
    {reactionDetails && createPortal(
      <div ref={detailsPanel} role="dialog" aria-label="Reactions" className="gochat-reaction-details"
        style={detailPosition ? detailPosition : { visibility: 'hidden' }}>
        <div className="gochat-reaction-details-heading">{m.reactions?.length ?? 0} {(m.reactions?.length ?? 0) === 1 ? 'reaction' : 'reactions'}</div>
        <div className="gochat-reaction-details-tabs">
          <button type="button" aria-label="Add reaction" onClick={() => { setReactionDetails(false); setFullPicker(true); setPickerOpen(true) }}><SmilePlus size={19}/></button>
          {reactions.map(emoji => <button key={emoji} type="button" aria-pressed={(detailEmoji ?? reactions[0]) === emoji}
            onClick={() => setDetailEmoji(detailEmoji === emoji ? null : emoji)}>
            <GoChatEmojiText text={emoji}/> {(m.reactions ?? []).filter(r => r.emoji === emoji).length}
          </button>)}
        </div>
        {(m.reactions ?? []).filter(r => !detailEmoji || r.emoji === detailEmoji).map(r => {
          const name = r.profileId === viewerId ? 'You' : reactionNames[r.profileId] || 'Member'
          const contents = <><Avatar name={name} src={reactionAvatars[r.profileId]} size="sm" showTitle={false} className="gochat-reaction-details-avatar"/>
            <span className="gochat-reaction-details-name">{name}{r.profileId === viewerId && <small>Click to remove</small>}</span>
            <GoChatEmojiText text={r.emoji}/></>
          return r.profileId === viewerId
            ? <button type="button" className="gochat-reaction-details-row" key={r.profileId} aria-label="Remove your reaction"
                onClick={() => { onReact(''); setDetailEmoji(null); if (m.reactions?.length === 1) setReactionDetails(false) }}>{contents}</button>
            : <div className="gochat-reaction-details-row" key={r.profileId}>{contents}</div>
        })}
      </div>, document.body)}
  </div>
}
