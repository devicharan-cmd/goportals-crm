'use client'
import { TbDownload, TbVideo } from 'react-icons/tb'

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import Image from 'next/image'
import { Clock, Image as ImageIcon, Video } from 'lucide-react'
import { GoChatFileIcon } from './GoChatFileIcon'
import { GoChatVideoStill } from './GoChatVideoStill'
import { formatGoChatFileSize } from '@/lib/gochat/files'
import { downloadedGoChatFiles, downloadGoChatFile, subscribeGoChatDownloads } from '@/lib/gochat/download'
import type { Message } from './MessagesView'

function DownloadIcon({ pdf }: { pdf: boolean }) {
  return <TbDownload aria-hidden="true" size={pdf ? 26 : 34}/>
}

function VideoMark() {
  return <TbVideo aria-hidden="true" size={14} color="white" className="absolute bottom-[5px] left-[6px] drop-shadow-sm"/>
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
  useEffect(() => {
    const refresh = () => setDownloadRequested(downloadedGoChatFiles().has(message.id))
    refresh()
    return subscribeGoChatDownloads(refresh)
  }, [message.id])
  const [visible, setVisible] = useState(false)
  const isPdf = /\.pdf$/i.test(message.attachmentName ?? '') || message.attachmentType === 'application/pdf'
  useEffect(() => {
    if (!message.localFile || message.kind !== 'image') return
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
  const extension = name.includes('.') ? (name.split('.').pop()?.toUpperCase() ?? '') : ''
  const media = message.kind === 'image' || message.kind === 'video'
  const isZip = !media && extension === 'ZIP'
  const isTxt = !media && extension === 'TXT'
  const isExcel = !media && ['XLS', 'XLSX'].includes(extension)
  const compactFileCard = isZip || isTxt
  const textInsetFileCard = compactFileCard || isExcel
  const browserImage = message.kind === 'image' && /^image\/(jpeg|png|webp|avif|bmp)$/i.test(message.attachmentType ?? '')
  const visual = message.kind === 'video' ? message.attachmentThumbnail : browserImage ? (localUrl || fileUrl) : null
  const pdfThumbnail = isPdf && (message.attachmentThumbnail || pdfCard?.thumbnail)
  const pdfPreviewPending = isPdf && !pdfThumbnail && pdfCard === null
  const pageCount = isPdf ? (message.attachmentPageCount ?? pdfCard?.pageCount) : null
  const detailLabels = [pageCount ? `${pageCount} ${pageCount === 1 ? 'page' : 'pages'}` : '', extension, size].filter(Boolean)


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
    title={!media ? `View "${name}"` : undefined}
    aria-label={message.localFile ? name : `Download ${name}`}
    className={`group/file relative flex w-[330px] max-w-full flex-col overflow-hidden rounded-[6px] text-[#0a0a0a] focus-visible:outline-2 focus-visible:outline-[#1d4b40] ${message.localFile ? '' : 'cursor-pointer'} ${isPdf || (isTxt && mine) ? '' : 'bg-[rgba(194,189,184,.15)]'}`}>
    {pdfPreviewPending && <span aria-hidden="true" className="block h-[100px] w-full bg-white"/>}
    {pdfThumbnail && !imageFailed && <Image src={pdfThumbnail} alt="" width={660} height={200} unoptimized
      onError={() => setImageFailed(true)} className="h-[100px] w-full bg-white object-cover object-top"/>}
    <span className={`relative flex w-full ${isPdf || isExcel ? 'items-start' : 'items-center'} ${isPdf ? 'rounded-[6px] bg-[rgba(194,189,184,.15)]' : ''} ${(pdfThumbnail && !imageFailed) || pdfPreviewPending ? 'rounded-t-none' : ''} ${media ? '' : `${isPdf ? 'gap-[10px]' : textInsetFileCard ? '' : 'gap-[20px]'} px-[19px] py-[13px]`}`}>
    {media ? <span className="relative flex h-[85px] w-[85px] shrink-0 items-center justify-center overflow-hidden bg-black/10 text-[#54656f]">
      {message.localFile && message.kind === 'video' ? <GoChatVideoStill file={message.localFile} compact/> : visual && !imageFailed ? <Image src={visual} alt="" width={85} height={85} unoptimized
        onError={() => setImageFailed(true)} className="h-full w-full object-cover"/>
        : message.kind === 'video' ? <Video size={24}/> : <ImageIcon size={24}/>}
      {message.kind === 'video' && <VideoMark/>}
    </span> : <GoChatFileIcon name={name}/>}
    {media && <span className="relative flex min-w-0 flex-1 items-start py-[13px] pr-[19px]">
      <span className="mx-[10px] flex min-w-0 flex-1 flex-col">
        <span className="block break-words text-[14.2px] leading-[19px] [overflow-wrap:anywhere]">{name}</span>
        <span className="block py-[3px] text-[11px] leading-[15px] text-black/60">{detailLabels.map((label, index) => <span key={`${index}-${label}`}>{index > 0 && ' • '}<span title={message.localFile ? undefined : label} className="inline-block overflow-hidden">{label}</span></span>)}</span>
      </span>
      {(!downloadRequested || message.localFile) && <span className="absolute right-[19px] top-1/2 flex -translate-y-1/2 items-center text-[#54656f]">
        {message.localFile
          ? message.filePhase === 'waiting' ? <Clock size={24} aria-label="Waiting for connection or upload"/>
            : message.filePhase === 'failed' ? null : <FileSpinner/>
          : !mine && <DownloadIcon pdf={false}/>}
      </span>}
    </span>}
    {!media && <span className={`min-w-0 flex-1 ${textInsetFileCard ? 'mx-[10px]' : ''}`}>
      <span className={`text-[14.2px] leading-[19px] ${compactFileCard ? 'block [display:flow-root] break-all' : 'block break-words [overflow-wrap:anywhere]'}`}><span className={compactFileCard ? '[word-break:break-word]' : undefined}>{name}</span></span>
      <span className="block py-[3px] text-[11px] leading-[15px] text-black/60">{detailLabels.map((label, index) => <span key={`${index}-${label}`}>{index > 0 && (isExcel ? <span className="mx-[4px]">•</span> : compactFileCard ? <span className="mr-[4px]">•</span> : ' • ')}<span title={message.localFile ? undefined : label} className={`inline-block overflow-hidden ${compactFileCard && index < detailLabels.length - 1 ? 'mr-[4px]' : ''}`}>{label}</span></span>)}</span>
    </span>}
    {!media && (!compactFileCard || message.localFile) && (!isPdf || message.localFile || (!mine && !downloadRequested && !pdfThumbnail && !pdfPreviewPending)) && <span className={`shrink-0 text-[#54656f] ${message.localFile ? 'ml-[6px] mr-[12px]' : isPdf ? 'ml-[10px]' : 'absolute right-[19px] opacity-0 group-hover/file:opacity-100 group-focus-visible/file:opacity-100'}`}>
      {message.localFile
        ? message.filePhase === 'waiting' ? <Clock size={24} aria-label="Waiting for connection or upload"/>
          : message.filePhase === 'failed' ? null : <FileSpinner/>
        : <DownloadIcon pdf={isPdf}/>}
    </span>}
    </span>
  </a>{metadata && <div className={isPdf || compactFileCard ? 'flex h-[22px] items-end justify-end px-[3px]' : 'flex justify-end px-1.5 pb-1'}>{metadata(false)}</div>}</>
}
