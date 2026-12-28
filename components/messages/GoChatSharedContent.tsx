'use client'

import Image from 'next/image'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Bell, Download, Image as ImageIcon, Images, Link2, Video, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { downloadedGoChatFiles, downloadGoChatFile, subscribeGoChatDownloads } from '@/lib/gochat/download'
import { sharedGoChatContent } from '@/lib/gochat/shared-content'
import { formatGoChatFileSize } from '@/lib/gochat/files'
import { GoChatFileIcon } from './GoChatFileIcon'
import type { Message } from './MessagesView'

type Tab = 'media' | 'docs' | 'links'

export function GoChatSharedContent({ conversationId, viewerId, refreshKey }: { conversationId: string | null; viewerId: string; refreshKey?: string }) {
  const client = useMemo(() => createClient(), [])
  const section = useRef<HTMLElement>(null)
  const panelHeader = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLButtonElement>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const [tab, setTab] = useState<Tab | null>(null)
  const [limit, setLimit] = useState(48)
  const [downloaded, setDownloaded] = useState<Set<string>>(new Set())
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState<Message | null>(null)
  const [notify, setNotify] = useState(false)
  useEffect(() => {
    const refresh = () => setDownloaded(downloadedGoChatFiles())
    refresh()
    return subscribeGoChatDownloads(refresh)
  }, [])
  useEffect(() => {
    setTab(null); setPreview(null); setUrls({}); setLimit(48)
  }, [conversationId])
  useEffect(() => {
    if (tab) panelHeader.current?.focus({ preventScroll: true })
  }, [tab])
  useEffect(() => {
    let live = true
    setMessages([]); setError(false)
    if (!conversationId) { setLoading(false); return }
    setLoading(true)
    async function load() {
      const all: Message[] = []
      let before: Message | undefined
      while (live) {
        const result = await client.rpc('chat_messages_before', {
          p_conversation_id: conversationId, p_before_at: before?.createdAt ?? null,
          p_before_id: before?.id ?? null, p_limit: 200,
        })
        if (!live) return
        if (result.error) throw result.error
        const page = (result.data ?? []) as Message[]
        if (!page.length || page[0].id === before?.id) break
        all.unshift(...page)
        if (page.length < 200) break
        before = page[0]
      }
      if (live) setMessages(all.reverse())
    }
    void load().catch(() => { if (live) setError(true) }).finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [client, conversationId, refreshKey, revision])
  const content = useMemo(() => sharedGoChatContent(messages), [messages])
  const imagePaths = useMemo(() => {
    const visible = content.media.slice(0, tab === 'media' ? limit : 4)
    return visible.flatMap(m => m.kind === 'image' && m.attachmentPath ? [m.attachmentPath] : []).join('\n')
  }, [content.media, tab, limit])
  useEffect(() => {
    if (!imagePaths) return
    let live = true
    void client.storage.from('chat-files').createSignedUrls(imagePaths.split('\n'), 3600).then(({ data }) => {
      if (live && data) {
        const next: Record<string, string> = {}
        for (const file of data) if (file.path && file.signedUrl) next[file.path] = file.signedUrl
        setUrls(current => ({ ...current, ...next }))
      }
    })
    return () => { live = false }
  }, [client, imagePaths])
  function open(next: Tab) {
    section.current?.closest('aside')?.scrollTo({ top: 0 })
    setLimit(48); setTab(next)
  }
  function closePanel() {
    setTab(null); setPreview(null)
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
  }
  function thumb(message: Message) {
    return message.kind === 'video' ? message.attachmentThumbnail : message.attachmentPath ? urls[message.attachmentPath] : undefined
  }
  const month = (value: string) => new Date(value).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const rows = tab === 'media' ? content.media : tab === 'docs' ? content.docs : []
  const total = content.media.length + content.docs.length + content.links.length
  return <section ref={section} className="gochat-shared-section">
    <button ref={heading} type="button" className="gochat-shared-heading" onClick={() => open('media')}>
      <Images size={22} aria-hidden="true"/><span>Media, links and docs</span>
      {!loading && !error && <small>{total}</small>}
    </button>
    {loading ? <p className="gochat-shared-muted">Loading shared files…</p> : error ?
      <button className="gochat-shared-muted" onClick={() => setRevision(v => v + 1)}>Couldn’t load. Retry</button> :
      content.media.length ? <div className="gochat-shared-grid gochat-shared-preview">
        {content.media.slice(0, 4).map(m => <button type="button" key={m.id} onClick={() => { open('media'); setPreview(m) }} aria-label={m.kind === 'video' ? 'View video details' : 'View photo'}>
          {thumb(m) ? <Image src={thumb(m)!} alt="" fill unoptimized/> : <ImageIcon size={22}/>}
          {m.kind === 'video' && <Video className="gochat-shared-video" size={18}/>}
        </button>)}
      </div> : <p className="gochat-shared-muted">{content.docs.length || content.links.length ? 'No photos or videos' : 'No media, links or docs yet'}</p>}
    <div className="gochat-shared-notifications"><Bell size={18}/><span>Notifications</span>
      <button type="button" role="switch" aria-label="Notifications (preview only)" aria-checked={notify} onClick={() => setNotify(v => !v)} className={notify ? 'is-on' : ''}><span/></button>
    </div>
    {tab && <div className="gochat-shared-panel" onKeyDown={event => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      if (preview) setPreview(null)
      else closePanel()
    }}>
      <header><button ref={panelHeader} type="button" onClick={closePanel} aria-label="Back"><ArrowLeft size={21}/></button><h2>Media, links and docs</h2></header>
      <nav aria-label="Shared content">{(['media', 'docs', 'links'] as const).map(t => <button type="button" key={t}
        aria-current={tab === t ? 'page' : undefined} className={tab === t ? 'is-active' : ''} onClick={() => { setTab(t); setLimit(48); setPreview(null) }}>{t}</button>)}</nav>
      {loading ? <p className="gochat-shared-muted">Loading…</p> : error ?
        <button className="gochat-shared-muted" onClick={() => setRevision(v => v + 1)}>Couldn’t load. Retry</button> :
        tab === 'links' ? <div className="gochat-shared-list">
          {!content.links.length && <p className="gochat-shared-muted">No links shared</p>}
          {content.links.slice(0, limit).map(({ message: m, url }, index) => <div key={m.id + url}>
            {(index === 0 || month(content.links[index - 1].message.createdAt) !== month(m.createdAt)) && <h3>{month(m.createdAt)}</h3>}
            <div className={`gochat-shared-message ${m.senderId === viewerId ? 'is-mine' : ''}`}>
            {m.senderId !== viewerId && <small className="gochat-shared-sender">{m.senderName || 'Member'}</small>}
            <a className="gochat-shared-link-card" href={url} target="_blank" rel="noopener noreferrer"><Link2 size={20}/><span><strong>{new URL(url).hostname}</strong><small>{url}</small></span></a>
            </div>
          </div>)}
        </div> : tab === 'media' ? <div className="gochat-shared-list">
          {!rows.length && <p className="gochat-shared-muted">No media shared</p>}
          {Array.from(new Set(rows.slice(0, limit).map(m => month(m.createdAt)))).map(group => <div key={group}>
            <h3>{group}</h3><div className="gochat-shared-grid">
              {rows.slice(0, limit).filter(m => month(m.createdAt) === group).map(m => <div className="gochat-shared-tile" key={m.id}>
                <button type="button" onClick={() => setPreview(m)} aria-label={m.kind === 'video' ? 'View video details' : 'View photo'}>
                  {thumb(m) ? <Image src={thumb(m)!} alt="" fill unoptimized/> : <ImageIcon size={23}/>}
                  {m.kind === 'video' && <Video className="gochat-shared-video" size={18}/>}
                </button>
                {!downloaded.has(m.id) && <button className="gochat-shared-tile-download" type="button" aria-label="Download media"
                  onClick={() => void downloadGoChatFile(m.id)}><Download size={16}/></button>}
                <small className={m.senderId === viewerId ? 'is-mine' : ''}>{m.senderId === viewerId ? 'You' : m.senderName || 'Member'}</small>
              </div>)}
            </div>
          </div>)}
        </div> : <div className="gochat-shared-list">
          {!rows.length && <p className="gochat-shared-muted">No documents shared</p>}
          {rows.slice(0, limit).map((m, index) => <div key={m.id}>
            {(index === 0 || month(rows[index - 1].createdAt) !== month(m.createdAt)) && <h3>{month(m.createdAt)}</h3>}
            <div className={`gochat-shared-message ${m.senderId === viewerId ? 'is-mine' : ''}`}>
              {m.senderId !== viewerId && <small className="gochat-shared-sender">{m.senderName || 'Member'}</small>}
            <div className="gochat-shared-doc-row"><GoChatFileIcon name={m.attachmentName || 'File'}/>
              <span><a href={`/api/gochat/files/${m.id}?format=view`} target="_blank" rel="noopener noreferrer"><strong>{m.attachmentName || 'Document'}</strong></a>
                <small>{[m.attachmentName?.split('.').pop()?.toUpperCase(), m.attachmentSize != null ? formatGoChatFileSize(m.attachmentSize) : ''].filter(Boolean).join(' · ')}</small></span>
              {!downloaded.has(m.id) && <button type="button" aria-label="Download document" onClick={() => void downloadGoChatFile(m.id)}><Download size={20}/></button>}
            </div>
            </div>
          </div>)}
        </div>}
      {(tab === 'links' ? content.links.length : rows.length) > limit && <button className="gochat-shared-more" type="button" onClick={() => setLimit(v => v + 48)}>Load more</button>}
      {preview && <div className="gochat-shared-preview-overlay">
        <button type="button" onClick={() => setPreview(null)} aria-label="Close preview"><X size={22}/></button>
        {thumb(preview) ? <Image src={thumb(preview)!} alt={preview.kind === 'video' ? 'Video thumbnail' : 'Shared photo'} width={270} height={270} unoptimized/>
          : <p>Preview unavailable</p>}
        <p>{preview.senderId === viewerId ? 'You' : preview.senderName || 'Member'}</p>
        {!downloaded.has(preview.id) && <button type="button" onClick={() => void downloadGoChatFile(preview.id)}><Download size={18}/> Download</button>}
      </div>}
    </div>}
  </section>
}
