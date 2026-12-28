'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { firstGoChatLink } from '@/lib/gochat/links'

type Preview = { title: string; description: string; domain: string; image?: string }
const cache = new Map<string, Promise<Preview | null>>()

function loadPreview(url: string) {
  let request = cache.get(url)
  if (!request) {
    request = fetch('/api/gochat/link-preview', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }),
    }).then(response => response.ok ? response.json() as Promise<Preview> : null).catch(() => null)
    cache.set(url, request)
    if (cache.size > 200) cache.delete(cache.keys().next().value!)
  }
  return request
}

export function useGoChatPreview(text: string, enabled = true) {
  const url = enabled ? firstGoChatLink(text) : undefined
  const [result, setResult] = useState<{ url: string; preview: Preview | null } | null>(null)
  useEffect(() => {
    if (!url) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      void loadPreview(url).then(preview => { if (!cancelled) setResult({ url, preview }) })
    }, 650)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [url])
  let fallback: Preview | null = null
  if (url) {
    const parsed = new URL(url)
    const display = parsed.pathname === '/' && !parsed.search && !parsed.hash ? url.replace(/\/$/, '') : url
    fallback = { title: parsed.hostname, description: display, domain: parsed.hostname }
  }
  return { url, preview: result && result.url === url ? result.preview ?? fallback : fallback }
}

export function GoChatLinkPreview({ url, preview, onDismiss }: {
  url: string; preview: Preview; onDismiss?: () => void
}) {
  const inner = <>
    {/* Preview images are already size-limited data URLs from the server. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {preview.image && <img className="gochat-preview-image" src={preview.image} alt=""/>}
    <span className="gochat-preview-copy">
      <strong>{preview.title}</strong>
      {preview.description && <span>{preview.description}</span>}
      <small>{preview.domain}</small>
    </span>
  </>
  return <div className={'gochat-link-preview ' + (onDismiss ? 'gochat-preview-draft' : '')}>
    {onDismiss ? <div className="gochat-preview-body">{inner}</div> :
      <a className="gochat-preview-body" href={url} target="_blank" rel="noopener noreferrer">{inner}</a>}
    {onDismiss && <button type="button" aria-label="Remove link preview" className="gochat-preview-dismiss" onClick={onDismiss}><X size={20}/></button>}
  </div>
}
