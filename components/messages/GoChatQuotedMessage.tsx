'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { FileText, Image as ImageIcon, Video } from 'lucide-react'
import type { Message } from './MessagesView'
import { GoChatEmojiText } from './GoChatEmojiText'

const pdfQuotePreviews = new Map<string, string>()

export function GoChatQuotedMessage({ source, label, text, thumbnail, onJump, nameClass, accentClass, pdfUrl, onRequestPdfUrl }: {
  source?: Message
  label: string
  text?: string
  thumbnail?: string
  onJump?: () => void
  nameClass?: string
  accentClass?: string
  pdfUrl?: string
  onRequestPdfUrl?: (paths: string[]) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [pdfPreview, setPdfPreview] = useState<{ path: string; image: string } | null>(null)
  const pdfPath = source?.kind === 'document' && /\.pdf$/i.test(source.attachmentName ?? '') && !source.deletedAt ? source.attachmentPath : undefined
  useEffect(() => {
    if (!pdfPath || !container.current) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect() }
    })
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [pdfPath])
  useEffect(() => {
    if (!pdfPath || !visible || pdfQuotePreviews.has(pdfPath)) return
    if (!pdfUrl) { onRequestPdfUrl?.([pdfPath]); return }
    const controller = new AbortController()
    void import('@/lib/gochat/pdf-card').then(({ createPdfCard }) => createPdfCard(pdfUrl, controller.signal, true))
      .then(({ thumbnail }) => {
        if (thumbnail && !controller.signal.aborted) {
          pdfQuotePreviews.set(pdfPath, thumbnail)
          setPdfPreview({ path: pdfPath, image: thumbnail })
        }
      }).catch(() => {})
    return () => controller.abort()
  }, [pdfPath, visible, pdfUrl, onRequestPdfUrl])
  const deleted = !!source?.deletedAt
  const document = !deleted && source?.kind === 'document'
  const media = !deleted && (source?.kind === 'image' || source?.kind === 'video')
  const pages = source?.attachmentPageCount
  const description = deleted ? 'This message was deleted'
    : document ? (source?.attachmentName || 'Document') + (pages ? ` • ${pages} ${pages === 1 ? 'page' : 'pages'}` : '')
    : text || source?.body || (source?.kind === 'image' ? 'Photo' : source?.kind === 'video' ? 'Video' : source?.attachmentName || 'Reply to a message')
  const image = deleted ? undefined : (pdfPath && (pdfQuotePreviews.get(pdfPath) || (pdfPreview?.path === pdfPath ? pdfPreview.image : undefined))) || thumbnail || source?.attachmentThumbnail || undefined
  const fullPdfImage = !!pdfPath && !!(pdfQuotePreviews.get(pdfPath) || pdfPreview?.path === pdfPath)
  const content = <>
    <span aria-hidden="true" className={`w-1 shrink-0 self-stretch rounded-l-[7.5px] ${accentClass ? `${accentClass} bg-current` : 'bg-[#1b8755]'}`}/>
    <span className="flex min-w-0 flex-1 overflow-hidden py-[4px] pr-3 pb-2 pl-2">
      <span className="min-w-0 flex-1 overflow-hidden">
        <span className={`block truncate text-[12.8px] font-medium leading-[22px] ${label !== 'You' ? '-ml-[2px]' : ''} ${nameClass ?? 'text-[#1b8755]'}`}>{label}</span>
        <span className="flex items-start gap-[3px] text-[13.2px] font-normal leading-5 text-black/60">
          {document ? <FileText aria-hidden="true" size={20} className="shrink-0"/>
            : media && !image ? source?.kind === 'video' ? <Video aria-hidden="true" size={20} className="shrink-0"/> : <ImageIcon aria-hidden="true" size={20} className="shrink-0"/> : null}
          <span className="min-w-0 overflow-hidden [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] [overflow-wrap:anywhere]"><GoChatEmojiText text={description}/></span>
        </span>
      </span>
    </span>
    {image && <span className="relative h-[74px] w-[58px] shrink-0 self-center overflow-hidden bg-white">
      <Image src={image} alt="" width={58} height={74} unoptimized className={`h-full w-full object-center ${pdfPath && !fullPdfImage ? 'object-contain' : 'object-cover'}`}/>
    </span>}
  </>
  const classes = 'flex w-full min-w-0 overflow-hidden rounded-[7.5px] bg-[rgba(194,189,184,0.15)] text-left'
  return <div ref={container}>{onJump
    ? <button type="button" onClick={onJump} className={classes} aria-label={`Jump to message from ${label}`}>{content}</button>
    : <div className={classes}>{content}</div>}</div>
}
