'use client'

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import Image from 'next/image'
import { Clock, Image as ImageIcon, Video } from 'lucide-react'
import { GoChatFileIcon } from './GoChatFileIcon'
import { formatGoChatFileSize } from '@/lib/gochat/files'
import { downloadGoChatFile } from '@/lib/gochat/download'
import type { Message } from './MessagesView'

function DownloadIcon({ pdf }: { pdf: boolean }) {
  return <svg aria-hidden="true" width={pdf ? 26 : 34} height={pdf ? 26 : 34} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 15.57a1.1 1.1 0 0 1-.38-.06.88.88 0 0 1-.32-.21l-3.6-3.6a.92.92 0 0 1-.29-.7 1.03 1.03 0 0 1 1-1.01c.28-.01.52.08.71.29L11 12.14V5c0-.28.1-.52.29-.71.19-.2.43-.29.71-.29.28 0 .52.1.71.29.2.19.29.43.29.71v7.15l1.88-1.88c.2-.2.43-.3.7-.28a1.02 1.02 0 0 1 1 1.01c.02.27-.08.5-.28.7l-3.6 3.6a.8.8 0 0 1-.32.21 1.1 1.1 0 0 1-.38.06ZM6 20c-.55 0-1.02-.2-1.41-.59-.4-.39-.59-.86-.59-1.41v-2c0-.28.1-.52.29-.71.19-.2.43-.29.71-.29.28 0 .52.1.71.29.2.19.29.43.29.71v2h12v-2c0-.28.1-.52.29-.71.19-.2.43-.29.71-.29.28 0 .52.1.71.29.2.19.29.43.29.71v2c0 .55-.2 1.02-.59 1.41-.39.4-.86.59-1.41.59H6Z"/>
  </svg>
}

function VideoMark() {
  return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="white" className="absolute bottom-[5px] left-[6px] drop-shadow-sm">
    <path d="M4 20c-.55 0-1.02-.2-1.41-.59-.4-.39-.59-.86-.59-1.41V6c0-.55.2-1.02.59-1.41C2.98 4.19 3.45 4 4 4h12c.55 0 1.02.2 1.41.59.4.39.59.86.59 1.41v4.5l3.15-3.15a.47.47 0 0 1 .54-.11c.2.07.31.23.31.46v8.6c0 .23-.1.39-.31.46a.47.47 0 0 1-.54-.11L18 13.5V18c0 .55-.2 1.02-.59 1.41-.4.39-.86.59-1.41.59H4Z"/>
  </svg>
}

function FileSpinner() {
  return <span role="status" aria-label="Uploading" className="block h-10 w-10 shrink-0 animate-[gochat-file-spin_2s_linear_infinite] text-[rgba(84,101,111,0.5)] motion-reduce:animate-none">
    <svg width="40" height="40" viewBox="0 0 43 43" aria-hidden="true">
      <circle cx="21.5" cy="21.5" r="20" fill="none" stroke="#9db99e" strokeWidth="3" strokeDasharray="90 150" />
    </svg>
  </span>
}

export function GoChatAttachment({ message, fileUrl, metadata, mine, onRequestPdfUrl }: { message: Message; fileUrl?: string; metadata?: (onMedia: boolean) => ReactNode; mine: boolean; onRequestPdfUrl?: (paths: string[]) => void }) {
  const [imageFailed, setImageFailed] = useState(false)
  const [downloadRequested, setDownloadRequested] = useState(false)
  const [localUrl, setLocalUrl] = useState('')
  const [pdfCard, setPdfCard] = useState<{ thumbnail: string | null; pageCount: number | null } | null>(null)
  const cardRef = useRef<HTMLAnchorElement>(null)
  const signingDownload = useRef(false)
  const [visible, setVisible] = useState(false)
  const isPdf = /\.pdf$/i.test(message.attachmentName ?? '') || message.attachmentType === 'application/pdf'
  useEffect(() => {
    if (!message.localFile || (message.kind !== 'image' && message.kind !== 'video')) return
    const url = URL.createObjectURL(message.localFile); setLocalUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [message.localFile, message.kind])
  useEffect(() => {
    if (!isPdf || message.attachmentThumbnail || message.localFile || !cardRef.current) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect() }
    })
    observer.observe(cardRef.current)
    return () => observer.disconnect()
  }, [isPdf, message.attachmentThumbnail, message.localFile])
  useEffect(() => {
    if (visible && isPdf && !message.attachmentThumbnail && !fileUrl && message.attachmentPath && !message.localFile)
      onRequestPdfUrl?.([message.attachmentPath])
  }, [visible, isPdf, message.attachmentThumbnail, message.attachmentPath, message.localFile, fileUrl, onRequestPdfUrl])
  useEffect(() => {
    const file = message.localFile || (visible ? fileUrl : undefined)
    if (!file || !isPdf || message.attachmentThumbnail) return
    const controller = new AbortController()
    void import('@/lib/gochat/pdf-card').then(({ createPdfCard }) => createPdfCard(file, controller.signal))
      .then(card => { if (!controller.signal.aborted) setPdfCard(card) })
      .catch(() => {})
    return () => controller.abort()
  }, [message.localFile, message.attachmentThumbnail, fileUrl, visible, isPdf])
  const name = message.attachmentName || 'File'
  const size = message.attachmentSize != null ? formatGoChatFileSize(message.attachmentSize) : ''
  const extension = name.includes('.') ? name.split('.').pop()?.toUpperCase() : ''
  const media = message.kind === 'image' || message.kind === 'video'
  const browserImage = message.kind === 'image' && /^image\/(jpeg|png|webp|avif|bmp)$/i.test(message.attachmentType ?? '')
  const visual = message.kind === 'video' ? message.attachmentThumbnail : browserImage ? (localUrl || fileUrl) : null
  const pdfThumbnail = isPdf && (message.attachmentThumbnail || pdfCard?.thumbnail)
  const details = [extension, size].filter(Boolean).join(' • ')
  const pageCount = isPdf ? (message.attachmentPageCount ?? pdfCard?.pageCount) : null

  async function downloadFile(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    if (message.localFile || signingDownload.current) return
    signingDownload.current = true
    try {
      if (await downloadGoChatFile(message.id)) setDownloadRequested(true)
    } finally {
      signingDownload.current = false
    }
  }

  return <><a ref={cardRef} href={message.localFile ? undefined : `/api/gochat/files/${message.id}`}
    download={message.localFile ? undefined : name} onClick={downloadFile}
    aria-label={message.localFile ? name : `Download ${name}`}
    className={`group/file relative flex w-[330px] max-w-full flex-col overflow-hidden rounded-[6px] text-[#0a0a0a] focus-visible:outline-2 focus-visible:outline-[#1d4b40] ${isPdf ? '' : 'bg-[rgba(194,189,184,.15)]'}`}>
    {pdfThumbnail && !imageFailed && <Image src={pdfThumbnail} alt="" width={660} height={200} unoptimized
      onError={() => setImageFailed(true)} className="h-[100px] w-full bg-white object-cover object-top"/>}
    <span className={`relative flex w-full ${isPdf ? 'items-start rounded-[6px] bg-[rgba(194,189,184,.15)]' : 'items-center'} ${pdfThumbnail && !imageFailed ? 'rounded-t-none' : ''} ${media ? '' : `${isPdf ? 'gap-[10px]' : 'gap-[20px]'} px-[19px] py-[13px]`}`}>
    {media ? <span className="relative flex h-[85px] w-[85px] shrink-0 items-center justify-center overflow-hidden bg-black/10 text-[#54656f]">
      {message.localFile && message.kind === 'video' && localUrl ? <video src={localUrl} muted preload="metadata" className="h-full w-full object-cover"/> : visual && !imageFailed ? <Image src={visual} alt="" width={85} height={85} unoptimized
        onError={() => setImageFailed(true)} className="h-full w-full object-cover"/>
        : message.kind === 'video' ? <Video size={24}/> : <ImageIcon size={24}/>}
      {message.kind === 'video' && <VideoMark/>}
    </span> : <GoChatFileIcon name={name}/>}
    <span className={`min-w-0 flex-1 ${media ? 'ml-[10px] py-[13px]' : ''}`}>
      <span className="block break-words text-[14.2px] leading-[19px] [overflow-wrap:anywhere]">{name}</span>
      <span className="block py-[3px] text-[11px] leading-[15px] text-black/60">{pageCount ? `${pageCount} ${pageCount === 1 ? 'page' : 'pages'} • ${details}` : details}</span>
    </span>
    {(!isPdf || message.localFile || (!mine && !downloadRequested && !pdfThumbnail)) && <span className={`shrink-0 text-[#54656f] ${message.localFile ? 'ml-[6px] mr-[12px]' : media ? 'ml-[6px] mr-[19px]' : isPdf ? 'ml-[10px]' : 'absolute right-[19px] opacity-0 group-hover/file:opacity-100 group-focus-visible/file:opacity-100'}`}>
      {message.localFile
        ? message.filePhase === 'waiting' ? <Clock size={24} aria-label="Waiting for connection or upload"/>
          : message.filePhase === 'failed' ? null : <FileSpinner/>
        : <DownloadIcon pdf={isPdf}/>}
    </span>}
    </span>
  </a>{metadata && <div className={isPdf ? 'flex h-[22px] items-end justify-end px-[3px]' : 'flex justify-end px-1.5 pb-1'}>{metadata(false)}</div>}</>
}
