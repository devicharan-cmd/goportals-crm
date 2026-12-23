'use client'

import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist'
import { LoaderCircle } from 'lucide-react'

export function GoChatPdfPreview({ file, onPreview, fallback }: {
  file: File
  onPreview: (count: number, thumbnail: string) => void
  fallback: React.ReactNode
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')

  useEffect(() => {
    let active = true
    let task: PDFDocumentLoadingTask | undefined
    let render: RenderTask | undefined
    const url = URL.createObjectURL(file)
    async function load() {
      try {
        const pdf = await import('pdfjs-dist')
        if (!active) return
        pdf.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
        task = pdf.getDocument({ url })
        const document = await task.promise
        if (!active) return
        const page = await document.getPage(1)
        if (!active || !canvasRef.current) return
        const canvas = canvasRef.current
        const base = page.getViewport({ scale: 1 })
        const scale = Math.min(1000 / base.width, 1400 / base.height)
        const viewport = page.getViewport({ scale })
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        render = page.render({ canvas, viewport })
        await render.promise
        if (active) {
          const tile = window.document.createElement('canvas')
          tile.width = 104
          tile.height = 104
          const side = Math.min(canvas.width, canvas.height)
          tile.getContext('2d')?.drawImage(canvas, (canvas.width - side) / 2, (canvas.height - side) / 2, side, side, 0, 0, 104, 104)
          onPreview(document.numPages, tile.toDataURL('image/jpeg', 0.7))
          setStatus('ready')
        }
      } catch {
        if (active) setStatus('failed')
      }
    }
    void load()
    return () => {
      active = false
      render?.cancel()
      if (task) void task.destroy().catch(() => {})
      URL.revokeObjectURL(url)
    }
  }, [file, onPreview])

  return <div className="flex h-full min-h-0 w-full flex-col items-center px-5 pt-5 pb-[68px]">
    {status === 'loading' && <LoaderCircle role="status" aria-label="Loading PDF preview" className="animate-spin text-[#8696a0]" size={36}/>}
    {status === 'failed' && fallback}
    <canvas ref={canvasRef} aria-label={`First page of ${file.name}`}
      className={`min-h-0 max-h-full max-w-full rounded-[8px] border border-black/20 bg-white object-contain shadow-[0_0_6px_rgba(0,0,0,0.15)] ${status === 'ready' ? 'block' : 'hidden'}`}/>
  </div>
}
