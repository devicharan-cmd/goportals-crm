'use client'

// Only the card thumbnail is rendered. The uploaded PDF remains unchanged.
export async function createPdfCard(file: File | string, signal: AbortSignal, fullPage = false): Promise<{ thumbnail: string | null; pageCount: number | null }> {
  const empty: { thumbnail: string | null; pageCount: number | null } = { thumbnail: null, pageCount: null }
  let destroy: (() => Promise<void>) | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let pageCount: number | null = null
  const url = typeof file === 'string' ? file : URL.createObjectURL(file)
  const abort = () => { stopped = true; if (destroy) void destroy().catch(() => {}) }
  signal.addEventListener('abort', abort, { once: true })
  try {
    const result = await Promise.race([
      (async () => {
        const pdf = await import('pdfjs-dist')
        pdf.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
        signal.throwIfAborted()
        if (stopped) return empty
        const task = pdf.getDocument({ url, ...(typeof file === 'string' ? { disableAutoFetch: true, disableStream: true } : {}) })
        destroy = () => task.destroy()
        const document = await task.promise
        pageCount = document.numPages
        const page = await document.getPage(1)
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: Math.min((fullPage ? 160 : 660) / base.width, (fullPage ? 240 : 1200) / base.height) })
        const canvas = window.document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = fullPage ? Math.ceil(viewport.height) : Math.min(200, Math.ceil(viewport.height))
        await page.render({ canvas, viewport }).promise
        let thumbnail = canvas.toDataURL('image/jpeg', 0.7)
        if (thumbnail.length > 65536) thumbnail = canvas.toDataURL('image/jpeg', 0.4)
        return { thumbnail: thumbnail.length <= 65536 ? thumbnail : null, pageCount }
      })(),
      new Promise<typeof empty>(resolve => { timer = setTimeout(() => resolve({ thumbnail: null, pageCount }), 10000) }),
    ])
    return result
  } catch { return { thumbnail: null, pageCount } }
  finally {
    stopped = true
    signal.removeEventListener('abort', abort)
    if (timer) clearTimeout(timer)
    if (destroy) void destroy().catch(() => {})
    if (typeof file !== 'string') URL.revokeObjectURL(url)
  }
}
