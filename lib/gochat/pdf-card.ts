'use client'

// Only the card thumbnail is rendered. The uploaded PDF remains unchanged.
export async function createPdfCard(file: File, signal: AbortSignal): Promise<{ thumbnail: string | null; pageCount: number | null }> {
  const empty = { thumbnail: null, pageCount: null }
  if (file.size > 20 * 1024 * 1024) return empty
  let destroy: (() => Promise<void>) | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  try {
    const result = await Promise.race([
      (async () => {
        const pdf = await import('pdfjs-dist')
        pdf.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
        const data = new Uint8Array(await file.arrayBuffer())
        signal.throwIfAborted()
        if (stopped) return empty
        const task = pdf.getDocument({ data })
        destroy = () => task.destroy()
        const document = await task.promise
        const pageCount = document.numPages
        const page = await document.getPage(1)
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: Math.min(660 / base.width, 1200 / base.height) })
        const canvas = window.document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.min(200, Math.ceil(viewport.height))
        await page.render({ canvas, viewport }).promise
        let thumbnail = canvas.toDataURL('image/jpeg', 0.7)
        if (thumbnail.length > 65536) thumbnail = canvas.toDataURL('image/jpeg', 0.4)
        return { thumbnail: thumbnail.length <= 65536 ? thumbnail : null, pageCount }
      })(),
      new Promise<typeof empty>(resolve => { timer = setTimeout(() => resolve(empty), 10000) }),
    ])
    return result
  } catch { return empty }
  finally { stopped = true; if (timer) clearTimeout(timer); if (destroy) void destroy().catch(() => {}) }
}
