'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { formatGoChatFileSize } from '@/lib/gochat/files'
import { GoChatFileIcon } from './GoChatFileIcon'
import type { Message } from './MessagesView'

// PDF rendering starts a worker. Keep previews from starting one worker per
// visible document when the sidebar opens.
let previewQueue: Promise<unknown> = Promise.resolve()
const previewCache = new Map<string, { thumbnail: string; pageCount: number | null }>()

function queuePdfPreview(id: string, signal: AbortSignal) {
  const task = previewQueue.then(async () => {
    if (signal.aborted) return null
    const cached = previewCache.get(id)
    if (cached) return cached
    const response = await fetch(`/api/gochat/files/${id}?format=json`, { signal })
    if (!response.ok) return null
    const { url } = await response.json() as { url?: string }
    if (!url || signal.aborted) return null
    const { createPdfCard } = await import('@/lib/gochat/pdf-card')
    const result = await createPdfCard(url, signal)
    if (result.thumbnail && !signal.aborted) {
      if (previewCache.size >= 100) previewCache.delete(previewCache.keys().next().value!)
      previewCache.set(id, { thumbnail: result.thumbnail, pageCount: result.pageCount })
    }
    return result
  })
  previewQueue = task.catch(() => null)
  return task
}

export function GoChatSharedDocument({ message }: { message: Message }) {
  const card = useRef<HTMLDivElement>(null)
  const [thumbnail, setThumbnail] = useState<string | null>(message.attachmentThumbnail ?? null)
  const [pages, setPages] = useState(message.attachmentPageCount)
  const [visible, setVisible] = useState(false)
  const [failed, setFailed] = useState(false)
  const name = message.attachmentName || 'Document'
  const ext = name.includes('.') ? name.split('.').pop()!.toUpperCase() : ''
  const pdf = ext === 'PDF' || message.attachmentType === 'application/pdf'
  useEffect(() => {
    if (!pdf || thumbnail || !card.current) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect() }
    })
    observer.observe(card.current)
    return () => observer.disconnect()
  }, [pdf, thumbnail])
  useEffect(() => {
    if (!visible || !pdf || thumbnail) return
    const controller = new AbortController()
    void queuePdfPreview(message.id, controller.signal).then(result => {
      if (result && !controller.signal.aborted) {
        setThumbnail(result.thumbnail)
        if (result.pageCount) setPages(result.pageCount)
      }
    }).catch(() => {})
    return () => controller.abort()
  }, [visible, pdf, thumbnail, message.id])
  const details = [pdf && pages ? `${pages} ${pages === 1 ? 'page' : 'pages'}` : '', ext,
    message.attachmentSize != null ? formatGoChatFileSize(message.attachmentSize) : ''].filter(Boolean)
  return <div ref={card} className={'gochat-shared-file-card ' + (pdf ? 'is-pdf' : '')}>
    {pdf && thumbnail && !failed && <Image src={thumbnail} alt="" width={660} height={200} unoptimized
      className="gochat-shared-pdf-preview" onError={() => setFailed(true)}/>}
    <span className="gochat-shared-file-details"><GoChatFileIcon name={name}/>
      <span className="gochat-shared-file-copy"><strong>{name}</strong>
        <small>{details.join(' · ')}</small></span>
    </span>
  </div>
}
