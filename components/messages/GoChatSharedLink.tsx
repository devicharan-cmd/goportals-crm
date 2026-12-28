'use client'

import { Link2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useGoChatPreview } from './GoChatLinkPreview'

export function GoChatSharedLink({ url }: { url: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!ref.current) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect() }
    })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  const { preview } = useGoChatPreview(url, visible)
  const domain = new URL(url).hostname
  return <div ref={ref} className="gochat-shared-link-preview">
    <span className="gochat-shared-link-image">
      {preview?.image ? <ImagePreview src={preview.image}/> : <Link2 aria-hidden="true"/>}
    </span>
    <span className="gochat-shared-link-copy"><strong>{preview?.title || domain}</strong>
      {preview?.description && preview.description !== url && <small>{preview.description}</small>}
      <small>{domain}</small>
    </span>
  </div>
}

function ImagePreview({ src }: { src: string }) {
  // The preview endpoint returns a size-limited data URL.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt=""/>
}
