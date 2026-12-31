'use client'

import Image from 'next/image'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Bell, Check, ChevronLeft, ChevronRight, Download, Forward, Image as ImageIcon, Images, RotateCw, Video, X } from 'lucide-react'
import { DoubleCheck } from './GoChatMessageBubble'
import { createClient } from '@/lib/supabase/client'
import { downloadedGoChatFiles, downloadGoChatFile, getGoChatDownloadState, refreshGoChatDownloadState, subscribeGoChatDownloads } from '@/lib/gochat/download'
import { sharedGoChatContent } from '@/lib/gochat/shared-content'
import { GoChatSharedDocument } from './GoChatSharedDocument'
import { GoChatSharedLink } from './GoChatSharedLink'
import { GoChatLinkedText } from './GoChatLinkedText'
import type { Message } from './MessagesView'

type Tab = 'media' | 'docs' | 'links'

function SharedDownloadAction({ id, compact = false }: { id: string; compact?: boolean }) {
  const [state, setState] = useState(() => getGoChatDownloadState(id))
  useEffect(() => {
    const refresh = () => setState(getGoChatDownloadState(id))
    refresh()
    void refreshGoChatDownloadState(id)
    return subscribeGoChatDownloads(refresh, id)
  }, [id])
  if (state.phase === 'complete') return null
  const label = state.phase === 'downloading' ? 'Downloading' : state.phase === 'resume' ? 'Resume' : 'Download'
  const percent = state.total ? Math.min(100, Math.floor(state.received / state.total * 100)) : 0
  return <button type="button" className={compact ? 'gochat-shared-download-compact' : ''}
    aria-label={state.phase === 'downloading' ? `${percent}% downloaded` : label}
    title={state.phase === 'downloading' ? `${percent}% · ${Math.round(state.received / 1024)} / ${Math.round(state.total / 1024)} KB` : label}
    disabled={state.phase === 'downloading'}
    onClick={event => { event.preventDefault(); event.stopPropagation(); void downloadGoChatFile(id) }}>
    {state.phase === 'downloading' ? <span className="gochat-shared-download-progress" role="status" aria-label={`${percent}% downloaded`}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="2"/>
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={`${percent * .628} 63`}/></svg>
      <span>{percent}</span>
    </span>
      : state.phase === 'resume' ? <RotateCw size={compact ? 15 : 18}/> : <Download size={compact ? 15 : 18}/>}
    {!compact && <span>{label}</span>}
  </button>
}

function SharedDocumentTarget({ message }: { message: Message }) {
  const anchor = useRef<HTMLAnchorElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [point, setPoint] = useState<{ x: number; y: number; left: number; right: number; scale: number } | null>(null)
  const label = `View '${message.attachmentName || 'Document'}'`
  function hide() {
    if (timer.current) clearTimeout(timer.current)
    setPoint(null)
  }
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  useEffect(() => {
    if (!point) return
    const dismiss = () => setPoint(null)
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('resize', dismiss)
    return () => {
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('resize', dismiss)
    }
  }, [point])
  function show(x: number, y: number) {
    if (!anchor.current) return
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const panel = anchor.current?.closest('.gochat-shared-panel')?.getBoundingClientRect()
      const bounds = panel ?? { left: 0, right: window.innerWidth, width: window.innerWidth }
      timer.current = null
      setPoint({ x, y, left: bounds.left, right: bounds.right, scale: Math.min(1, bounds.width / 576) })
    }, 500)
  }
  useLayoutEffect(() => {
    if (!point || !tip.current) return
    const element = tip.current
    const inset = 4 * point.scale
    const width = element.getBoundingClientRect().width
    const preferredLeft = point.x + 10 * point.scale
    const left = preferredLeft + width <= point.right - inset
      ? preferredLeft
      : Math.min(point.left + 54 * point.scale, point.right - inset - width)
    element.style.left = `${Math.max(point.left + inset, left)}px`
    const height = element.getBoundingClientRect().height
    element.style.top = `${point.y + 18 * point.scale + height < window.innerHeight ? point.y + 18 * point.scale : point.y - height - 4 * point.scale}px`
    element.style.visibility = 'visible'
  }, [point])
  return <>
    <a ref={anchor} href={`/api/gochat/files/${message.id}?format=view`} target="_blank" rel="noopener noreferrer"
      aria-label={label} className="gochat-shared-file-target"
      onMouseEnter={event => show(event.clientX, event.clientY)}
      onMouseMove={event => { if (!point) show(event.clientX, event.clientY) }}
      onMouseLeave={hide} onBlur={hide}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) {
        const rect = event.currentTarget.getBoundingClientRect()
        show(rect.left + rect.width / 2, rect.bottom)
      } }}><GoChatSharedDocument message={message}/></a>
    {point && createPortal(<span ref={tip} aria-hidden="true" className="gochat-shared-document-tooltip"
      style={{ fontSize: 14 * point.scale, lineHeight: `${20 * point.scale}px`, borderWidth: 2 * point.scale,
        padding: `${4 * point.scale}px ${8 * point.scale}px`, maxWidth: point.right - point.left - 62 * point.scale }}>
      {label}
    </span>, document.body)}
  </>
}

export function GoChatSharedContent({ conversationId, viewerId, refreshKey, group = false, onForward }: { conversationId: string | null; viewerId: string; refreshKey?: string; group?: boolean; onForward?: (ids: string[]) => void }) {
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
  const previewClose = useRef<HTMLButtonElement>(null)
  const previewOpen = !!preview
  useEffect(() => {
    if (!previewOpen) return
    const previous = document.activeElement
    previewClose.current?.focus()
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }) }
  }, [previewOpen])
  const [selected, setSelected] = useState<string[]>([])
  const [receipts, setReceipts] = useState<Record<string, { delivered: number; read_count: number; recipients: number }>>({})
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const refresh = () => setDownloaded(downloadedGoChatFiles())
    refresh()
    return subscribeGoChatDownloads(refresh)
  }, [])
  useEffect(() => {
    for (const message of messages) if (message.attachmentPath) void refreshGoChatDownloadState(message.id)
  }, [messages])
  useEffect(() => {
    setTab(null); setPreview(null); setUrls({}); setLimit(48); setSelected([]); setReceipts({}); setActionError('')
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
  const receiptIds = useMemo(() => {
    const items = tab === 'docs' ? content.docs : tab === 'links' ? content.links.map(link => link.message) : []
    return [...new Set(items.slice(0, limit).filter(message => message.senderId === viewerId).map(message => message.id))]
  }, [tab, content, limit, viewerId])
  useEffect(() => {
    if (!conversationId || !receiptIds.length) return
    let live = true
    void client.rpc('chat_receipt_summary', { p_conversation_id: conversationId, p_message_ids: receiptIds })
      .then(({ data, error }) => {
        if (!live || error || !Array.isArray(data)) return
        const next: typeof receipts = {}
        for (const row of data) next[row.message_id] = {
          delivered: Number(row.delivered), read_count: Number(row.read_count), recipients: Number(row.recipients),
        }
        setReceipts(next)
      })
    return () => { live = false }
  }, [client, conversationId, receiptIds])
  function receiptTick(id: string) {
    const receipt = receipts[id]
    if (receipt && receipt.recipients > 0 && receipt.delivered > 0) {
      return <DoubleCheck read={receipt.read_count === receipt.recipients}/>
    }
    return <Check size={16} aria-label="Sent"/>
  }
  const imagePaths = useMemo(() => {
    const visible = content.media.slice(0, tab === 'media' ? limit : 4)
    const paths = visible.flatMap(m => m.kind === 'image' && m.attachmentPath ? [m.attachmentPath] : [])
    if (preview?.attachmentPath && !paths.includes(preview.attachmentPath)) paths.push(preview.attachmentPath)
    return paths.join('\n')
  }, [content.media, tab, limit, preview])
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
    setTab(null); setPreview(null); setSelected([]); setActionError('')
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
  }
  function thumb(message: Message) {
    return message.kind === 'video' ? message.attachmentThumbnail : message.attachmentPath ? urls[message.attachmentPath] : undefined
  }
  const month = (value: string) => new Date(value).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const dayLabel = (value: string) => {
    const date = new Date(value)
    const today = new Date()
    const yesterday = new Date(today)
    yesterday.setDate(today.getDate() - 1)
    if (date.toDateString() === today.toDateString()) return 'Today'
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  }
  const rows = tab === 'media' ? content.media : tab === 'docs' ? content.docs : []
  const total = content.media.length + content.docs.length + content.links.length
  function toggle(id: string) {
    setActionError('')
    setSelected(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])
  }
  const selectedMessages = messages.filter(message => selected.includes(message.id))
  async function downloadSelected() {
    if (busy) return
    setBusy(true); setActionError('')
    let failed = false
    for (const message of selectedMessages) {
      if (message.attachmentPath && !(await downloadGoChatFile(message.id))) failed = true
    }
    setBusy(false)
    if (failed) setActionError('Some files couldn’t be downloaded.')
    else setSelected([])
  }
  function checkControl(message: Message) {
    return <label className="gochat-shared-check" onClick={event => event.stopPropagation()}>
      <input type="checkbox" aria-label={`Select ${message.attachmentName || 'message'}`}
        checked={selected.includes(message.id)} onChange={() => toggle(message.id)}/>
    </label>
  }
  return <section ref={section} className="gochat-shared-section">
    {group && <h4 className="gochat-shared-section-label">Media</h4>}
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
      </div> : <p className="gochat-shared-muted">No photos or videos</p>}
    {tab && <div className="gochat-shared-panel" onKeyDown={event => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      if (preview) setPreview(null)
      else if (selected.length) setSelected([])
      else closePanel()
    }}>
      <header>{selected.length ? <>
        <button ref={panelHeader} type="button" onClick={() => setSelected([])} aria-label="Cancel selection"><X size={21}/></button>
        <span className="gochat-shared-selection-count" role="status">{selected.length} selected</span>
        {onForward && <button type="button" disabled={busy} onClick={() => onForward(selected)} aria-label="Forward selected" title="Forward"><Forward size={21}/></button>}
        {selectedMessages.some(message => message.attachmentPath) && <button type="button" disabled={busy} onClick={() => void downloadSelected()} aria-label="Download selected" title="Download"><Download size={21}/></button>}
      </> : <>
        <button ref={panelHeader} type="button" onClick={closePanel} aria-label="Back" title="Back"><ArrowLeft size={21}/></button>
        <h2>Media, links and docs</h2>
      </>}</header>
      <nav aria-label="Shared content">{(['media', 'links', 'docs'] as const).map(t => <button type="button" key={t}
        aria-current={tab === t ? 'page' : undefined} className={tab === t ? 'is-active' : ''} onClick={() => { setTab(t); setLimit(48); setPreview(null) }}>{t}</button>)}</nav>
      {actionError && <p role="alert" className="gochat-shared-action-error">{actionError}</p>}
      {loading ? <p className="gochat-shared-muted">Loading…</p> : error ?
        <button className="gochat-shared-muted" onClick={() => setRevision(v => v + 1)}>Couldn’t load. Retry</button> :
        tab === 'links' ? <div className="gochat-shared-list">
          {!content.links.length && <p className="gochat-shared-muted">No links shared</p>}
          {content.links.slice(0, limit).map(({ message: m, url }, index) => <div key={m.id + url}>
            {(index === 0 || month(content.links[index - 1].message.createdAt) !== month(m.createdAt)) && <h3>{month(m.createdAt)}</h3>}
            <div className={`gochat-shared-entry is-link ${selected.length ? 'is-selecting' : ''}`} onClick={event => { if (selected.length) { event.preventDefault(); toggle(m.id) } }}>
              {checkControl(m)}
              <div className={`gochat-shared-bubble ${m.senderId === viewerId ? 'is-mine' : ''}`}>
                {group && m.senderId !== viewerId && <small className="gochat-shared-sender">{m.senderName || 'Member'}</small>}
                <a href={url} target="_blank" rel="noopener noreferrer" className="gochat-shared-link-target"><GoChatSharedLink url={url}/></a>
                <div className="gochat-shared-caption"><GoChatLinkedText text={m.body || url} mine={m.senderId === viewerId} expandable={false}/></div>
                <span className="gochat-shared-stamp">{dayLabel(m.createdAt)} {m.senderId === viewerId && receiptTick(m.id)}</span>
              </div>
            </div>
          </div>)}
        </div> : tab === 'media' ? <div className="gochat-shared-list">
          {!rows.length && <p className="gochat-shared-muted">No media shared</p>}
          {Array.from(new Set(rows.slice(0, limit).map(m => month(m.createdAt)))).map(group => <div key={group}>
            <h3>{group}</h3><div className="gochat-shared-grid">
              {rows.slice(0, limit).filter(m => month(m.createdAt) === group).map(m => <div className="gochat-shared-tile" key={m.id}>
                <button type="button" onClick={() => selected.length ? toggle(m.id) : setPreview(m)} aria-label={m.kind === 'video' ? 'View video details' : 'View photo'}>
                  {thumb(m) ? <Image src={thumb(m)!} alt="" fill unoptimized/> : <ImageIcon size={23}/>}
                  {m.kind === 'video' && <Video className="gochat-shared-video" size={18}/>}
                </button>
                {checkControl(m)}
                {!selected.length && <SharedDownloadAction id={m.id} compact/>}
              </div>)}
            </div>
          </div>)}
        </div> : <div className="gochat-shared-list gochat-shared-doc-list">
          {!rows.length && <p className="gochat-shared-muted">No documents shared</p>}
          {rows.slice(0, limit).map((m, index) => <div key={m.id}>
            {(index === 0 || month(rows[index - 1].createdAt) !== month(m.createdAt)) && <h3>{month(m.createdAt)}</h3>}
            <div className={`gochat-shared-entry is-doc ${selected.length ? 'is-selecting' : ''}`} onClick={event => { if (selected.length) { event.preventDefault(); toggle(m.id) } }}>
              {checkControl(m)}
              <div className={`gochat-shared-bubble ${m.senderId === viewerId ? 'is-mine' : ''}`}>
                {group && m.senderId !== viewerId && <small className="gochat-shared-sender">{m.senderName || 'Member'}</small>}
                <SharedDocumentTarget message={m}/>
                {!selected.length && <SharedDownloadAction id={m.id} compact/>}
                {m.body && <div className="gochat-shared-caption"><GoChatLinkedText text={m.body} mine={m.senderId === viewerId} expandable={false}/></div>}
                <span className="gochat-shared-stamp">{dayLabel(m.createdAt)} {m.senderId === viewerId && receiptTick(m.id)}</span>
              </div>
            </div>
          </div>)}
        </div>}
      {(tab === 'links' ? content.links.length : rows.length) > limit && <button className="gochat-shared-more" type="button" onClick={() => setLimit(v => v + 48)}>Load more</button>}
      {preview && <div className="gochat-shared-preview-overlay" role="dialog" aria-modal="true" aria-label={preview.kind === 'video' ? 'Video preview' : 'Photo preview'}
        onKeyDown={event => {
          if (event.key !== 'Tab') return
          const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), video[controls]'))
          if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus() }
          else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus() }
        }}>
        <button ref={previewClose} type="button" onClick={() => setPreview(null)} aria-label="Close preview"><X size={22}/></button>
        {preview.kind === 'video' && preview.attachmentPath ? <video key={preview.id} controls playsInline preload="metadata"
          poster={thumb(preview) ?? undefined} src={urls[preview.attachmentPath]}/>
          : thumb(preview) ? <Image src={thumb(preview)!} alt="Shared photo" width={270} height={270} unoptimized/>
          : <p>Preview unavailable</p>}
        <p>{preview.senderId === viewerId ? 'You' : preview.senderName || 'Member'} · {dayLabel(preview.createdAt)}</p>
        {preview.body && <p className="gochat-shared-preview-caption">{preview.body}</p>}
        <div className="gochat-shared-preview-actions">
          <button type="button" aria-label="Previous media" disabled={content.media.findIndex(m => m.id === preview.id) <= 0}
            onClick={() => setPreview(content.media[content.media.findIndex(m => m.id === preview.id) - 1])}><ChevronLeft size={22}/></button>
          <button type="button" aria-label="Next media" disabled={content.media.findIndex(m => m.id === preview.id) >= content.media.length - 1}
            onClick={() => setPreview(content.media[content.media.findIndex(m => m.id === preview.id) + 1])}><ChevronRight size={22}/></button>
          {onForward && <button type="button" aria-label="Forward media" onClick={() => onForward([preview.id])}><Forward size={20}/></button>}
          {!downloaded.has(preview.id) && <SharedDownloadAction id={preview.id} compact/>}
        </div>
      </div>}
    </div>}
  </section>
}

export function GoChatNotificationPreview({ settingsRow = false }: { settingsRow?: boolean }) {
  if (settingsRow) return <button type="button" className="gochat-info-permissions gochat-info-notification-row" disabled>
    <span className="gochat-info-row-icon"><Bell size={20} aria-hidden="true"/></span>
    <span className="flex-1 text-left">Notification settings</span><ChevronRight size={18} aria-hidden="true"/>
  </button>
  return <div className="gochat-shared-notifications"><Bell size={20} aria-hidden="true"/><span>Notifications</span>
    <button type="button" role="switch" aria-label="Notifications (preview only)" aria-checked={false} disabled><span/></button>
  </div>
}
