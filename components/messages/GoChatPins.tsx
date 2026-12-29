'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, ChevronDown, FileText, Image as ImageIcon, PinOff, Video } from 'lucide-react'
import { TbPinned as Pin } from 'react-icons/tb'
import type { Message } from './MessagesView'
import { goChatReferenceFont } from './gochat-reference-font'

export type MessagePin = { message: Message; pinnedAt: string; expiresAt: string | null }
export type PinDuration = '24h' | '7d' | 'always' | 'unpin'

export function GoChatPinBanner({ pins, viewerId, onJump, onUnpin, fileUrls }: {
  pins: MessagePin[]; viewerId: string; onJump: (id: string) => void; onUnpin?: (id: string) => void; fileUrls: Record<string, string>
}) {
  const [index, setIndex] = useState(0)
  const [menu, setMenu] = useState(false)
  const firstPinId = pins[0]?.message.id
  useEffect(() => { setIndex(0); setMenu(false) }, [firstPinId])
  useEffect(() => {
    if (!menu) return
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(false) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [menu])
  const pin = pins[index % Math.max(1, pins.length)]
  if (!pin) return null
  const message = pin.message
  const label = message.kind === 'image' ? 'Photo' : message.kind === 'video' ? 'Video' : message.attachmentName || message.body || (message.kind === 'poll' ? 'Poll' : 'Message')
  const jump = () => {
    setMenu(false)
    onJump(message.id)
    setIndex(i => (i + 1) % pins.length)
  }
  return <div className={`${goChatReferenceFont.className} group/pin relative z-20 flex h-12 shrink-0 items-center bg-[#f7f5f3] text-[#0a0a0a]`}>
    <button type="button" aria-label={`Pinned message ${pins.length - index % pins.length} out of ${pins.length}, ${message.senderId === viewerId ? 'You' : message.senderName || 'Someone'}: ${label}`}
      onClick={jump}
      className="flex h-full min-w-0 flex-1 items-center gap-2 text-left">
      <span aria-hidden="true" className="flex h-8 w-6 shrink-0 items-center justify-center">
        {pins.length > 1 && <span className="flex h-8 w-[3px] flex-col gap-[3px]">
          {Array.from({ length: pins.length }, (_, i) => <span key={i} className={`flex-1 rounded-full ${i === index % pins.length ? 'bg-[#54656f]' : 'bg-[#aeb5b1]'}`}/>)}
        </span>}
      </span>
      <Pin size={18} className="shrink-0 text-black/60"/>
      <span className="-ml-1 flex min-w-0 items-center gap-1 text-[14px] leading-5 text-black/60">
        <span className="shrink-0">{message.senderId === viewerId ? 'You' : message.senderName || 'Someone'}:</span>
        {message.kind === 'image' ? <ImageIcon size={16} className="shrink-0"/> : message.kind === 'video' ? <Video size={16} className="shrink-0"/> : message.attachmentName ? <FileText size={20} className="shrink-0"/> : null}
        <span className="truncate">{label}{message.attachmentPageCount ? ` · ${message.attachmentPageCount} ${message.attachmentPageCount === 1 ? 'page' : 'pages'}` : ''}</span>
      </span>
    </button>
    {((message.kind === 'image' && message.attachmentPath && fileUrls[message.attachmentPath]) ||
      (message.kind === 'video' && message.attachmentThumbnail)) &&
      // Signed URLs are private and expire. The image is used only inside the authorized chat.
      // eslint-disable-next-line @next/next/no-img-element
      <img alt="" src={message.kind === 'video' ? message.attachmentThumbnail! : fileUrls[message.attachmentPath!]} className="h-12 w-12 shrink-0 object-cover"/>}
    <button type="button" aria-label="Pinned message actions" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}
      className="mr-4 flex h-10 w-10 items-center justify-center rounded-full text-black/60 hover:bg-black/5"><ChevronDown size={24}/></button>
    {menu && <><button type="button" aria-label="Close pin actions" className="fixed inset-0 z-0 cursor-default" onClick={() => setMenu(false)}/>
      <div role="menu" className="gochat-pin-menu absolute right-4 top-full z-10 min-w-[150px]">
        {onUnpin && <button role="menuitem" onClick={() => { setMenu(false); onUnpin(message.id) }}><PinOff size={18}/>Unpin</button>}
        <button role="menuitem" onClick={jump}><ArrowRight size={18}/>Go to message</button>
      </div></>}
  </div>
}

export function GoChatPinDialog({ onClose, onConfirm, replacing }: { onClose: () => void; onConfirm: (duration: Exclude<PinDuration, 'unpin'>) => void; replacing: boolean }) {
  const [duration, setDuration] = useState<Exclude<PinDuration, 'unpin'>>('7d')
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])
  return createPortal(<div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/[0.32] p-4" onClick={onClose}>
    <div role="dialog" aria-modal="true" aria-labelledby="gochat-pin-title" onClick={event => event.stopPropagation()}
      className={`${goChatReferenceFont.className} gochat-pin-dialog w-full max-w-[500px] text-[#0a0a0a]`}>
      <h2 id="gochat-pin-title" className="mb-5 text-[20px] font-normal leading-[25px]">Choose how long your pin lasts</h2>
      <p className="mb-3 text-[16px] leading-6">You can unpin at any time.</p>
      {replacing && <p role="status" className="mb-3 text-sm text-black/60">You can pin up to 4 messages. Pinning this message will unpin the oldest one.</p>}
      <fieldset aria-label="Pin duration">
        {([['24h', '24 hours'], ['7d', '7 days'], ['always', 'Always']] as const).map(([value, label]) => <label key={value} className="flex h-10 cursor-pointer items-center text-[14px] leading-[20px]">
          <input type="radio" name="gochat-pin-duration" value={value} checked={duration === value} onChange={() => setDuration(value)} className="gochat-pin-radio"/><span className="pl-3">{label}</span>
        </label>)}
      </fieldset>
      <div className="mt-[50px] flex justify-end gap-2 px-[5px]">
        <button type="button" onClick={onClose} className="gochat-pin-cancel">Cancel</button>
        <button type="button" onClick={() => onConfirm(duration)} className="gochat-pin-confirm">Pin</button>
      </div>
    </div>
  </div>, document.body)
}
