'use client'
import { TbDownload, TbVideo } from 'react-icons/tb'

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import Image from 'next/image'
import { Clock, Image as ImageIcon, RotateCw, Video } from 'lucide-react'
import { GoChatFileIcon } from './GoChatFileIcon'
import { GoChatVideoStill } from './GoChatVideoStill'
import { formatGoChatFileSize } from '@/lib/gochat/files'
import { downloadGoChatFile, getGoChatDownloadState, refreshGoChatDownloadState, subscribeGoChatDownloads } from '@/lib/gochat/download'
import type { Message } from './MessagesView'

function DownloadIcon({ pdf }: { pdf: boolean }) {
  return <TbDownload aria-hidden="true" size={pdf ? 26 : 24}/>
}

function DownloadProgress({ size, percent }: { size: number; percent: number }) {
  return <span role="status" aria-label={`${percent}% downloaded`} className="relative flex shrink-0 items-center justify-center text-[#008069]" style={{ width: size, height: size }}>
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true" className="-rotate-90 animate-[gochat-file-spin_2s_linear_infinite] motion-reduce:animate-none">
      <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="3"/>
      <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray={`${percent * .942} 95`}/>
    </svg><span className="absolute text-[9px] font-semibold">{percent}</span>
  </span>
}

function VideoMark() {
  return <TbVideo aria-hidden="true" size={14} color="white" className="absolute bottom-[5px] left-[6px] drop-shadow-sm"/>
}

function FileSpinner() {
  return <span role="status" aria-label="Uploading" className="block h-[22px] w-[22px] shrink-0 animate-[gochat-file-spin_2s_linear_infinite] text-[rgba(84,101,111,0.5)] motion-reduce:animate-none">
    <svg width="22" height="22" viewBox="0 0 43 43" aria-hidden="true">
      <circle cx="21.5" cy="21.5" r="20" fill="none" stroke="#9db99e" strokeWidth="3" strokeDasharray="90 150" />
    </svg>
  </span>
}

export function GoChatAttachment({ message, fileUrl, metadata, mine, onRequestPdfUrl }: { message: Message; fileUrl?: string; metadata?: (onMedia: boolean) => ReactNode; mine: boolean; onRequestPdfUrl?: (paths: string[]) => void }) {
  const [imageFailed, setImageFailed] = useState(false)
  const [downloadState, setDownloadState] = useState(() => getGoChatDownloadState(message.id))
  const [localUrl, setLocalUrl] = useState('')
  const [pdfCard, setPdfCard] = useState<{ thumbnail: string | null; pageCount: number | null } | null>(null)
  const cardRef = useRef<HTMLAnchorElement>(null)
  const signingDownload = useRef(false)
  useEffect(() => {
    const refresh = () => setDownloadState(getGoChatDownloadState(message.id))
    refresh()
    void refreshGoChatDownloadState(message.id)
    return subscribeGoChatDownloads(refresh, message.id)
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
  const percent = downloadState.total ? Math.min(100, Math.floor(downloadState.received / downloadState.total * 100)) : 0
  const progressText = downloadState.phase === 'downloading' || downloadState.phase === 'resume'
    ? `${formatGoChatFileSize(downloadState.received)} / ${formatGoChatFileSize(downloadState.total)} · ${percent}%` : size
  const detailLabels = [pageCount ? `${pageCount} ${pageCount === 1 ? 'page' : 'pages'}` : '', extension, progressText].filter(Boolean)
  const downloadRequested = downloadState.phase === 'complete'
  const downloadControl = downloadState.phase === 'downloading'
    ? <DownloadProgress size={isPdf ? 26 : 30} percent={percent}/>
    : downloadState.phase === 'resume'
      ? <RotateCw size={isPdf ? 24 : 28} aria-label="Resume download"/>
      : <DownloadIcon pdf={isPdf}/>


  async function downloadFile(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    if (message.localFile || signingDownload.current) return
    signingDownload.current = true
    try {
      await downloadGoChatFile(message.id)
    } finally {
      signingDownload.current = false
    }
  }

  return <><a ref={cardRef} href={message.localFile ? undefined : `/api/gochat/files/${message.id}`}
    download={message.localFile ? undefined : name} onClick={downloadFile}
    title={!media ? `View "${name}"` : undefined}
    aria-label={message.localFile ? name : downloadState.phase === 'resume' ? `Resume ${name}` : `Download ${name}`}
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
        <span className="block truncate whitespace-nowrap py-[3px] pr-[32px] text-[11px] leading-[15px] text-black/60">{detailLabels.map((label, index) => <span key={`${index}-${label}`}>{index > 0 && ' • '}<span title={message.localFile ? undefined : label} className="inline-block overflow-hidden align-bottom">{label}</span></span>)}</span>
      </span>
      {(!downloadRequested || message.localFile) && <span className="absolute bottom-[12px] right-[19px] flex items-center text-[#54656f]">
        {message.localFile
          ? message.filePhase === 'waiting' ? <Clock size={24} aria-label="Waiting for connection or upload"/>
            : message.filePhase === 'failed' ? null : <FileSpinner/>
          : downloadControl}
      </span>}
    </span>}
    {!media && <span className={`min-w-0 flex-1 ${textInsetFileCard ? 'mx-[10px]' : ''}`}>
      <span className={`text-[14.2px] leading-[19px] ${compactFileCard ? 'block [display:flow-root] break-all' : 'block break-words [overflow-wrap:anywhere]'}`}><span className={compactFileCard ? '[word-break:break-word]' : undefined}>{name}</span></span>
      <span className={`block truncate whitespace-nowrap py-[3px] text-[11px] leading-[15px] text-black/60 ${message.localFile ? '' : 'pr-[32px]'}`}>{detailLabels.map((label, index) => <span key={`${index}-${label}`}>{index > 0 && (isExcel ? <span className="mx-[4px]">•</span> : compactFileCard ? <span className="mr-[4px]">•</span> : ' • ')}<span title={message.localFile ? undefined : label} className={`inline-block overflow-hidden align-bottom ${compactFileCard && index < detailLabels.length - 1 ? 'mr-[4px]' : ''}`}>{label}</span></span>)}</span>
    </span>}
    {!media && (message.localFile || !downloadRequested) && <span className={`shrink-0 text-[#54656f] ${message.localFile ? 'ml-[6px] mr-[12px]' : 'absolute right-[19px] bottom-[12px]'}`}>
      {message.localFile
        ? message.filePhase === 'waiting' ? <Clock size={24} aria-label="Waiting for connection or upload"/>
          : message.filePhase === 'failed' ? null : <FileSpinner/>
        : downloadControl}
    </span>}
    </span>
  </a>{metadata && <div className={isPdf || compactFileCard ? 'flex h-[22px] items-end justify-end px-[3px]' : 'flex justify-end px-1.5 pb-1'}>{metadata(false)}</div>}</>
}
