'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { LoaderCircle, Smile, X } from 'lucide-react'
import { GoChatFileIcon } from './GoChatFileIcon'
import { GoChatSelectionIcon } from './GoChatSelectionIcon'
import { GoChatPdfPreview } from './GoChatPdfPreview'
import { GoChatImageEditor } from './GoChatImageEditor'
import { GoChatEditorEmojiPicker } from './GoChatEditorEmojiPicker'
import { goChatInputFontFamily, goChatReferenceFont } from './gochat-reference-font'
import { describeGoChatSelection, formatGoChatFileSize, goChatClipboardImages, GOCHAT_DOCUMENT_ACCEPT, GOCHAT_MEDIA_ACCEPT, type GoChatUploadMode } from '@/lib/gochat/files'
import { pickGoChatFiles } from '@/lib/gochat/picker'
import { validateFileSelection } from '@/lib/gochat/file-outbox'

type Selection = { id: string; file: File; caption: string; history?: File[]; historyIndex?: number }

function SelectionTile({ file, mode, thumbnail }: { file: File; mode: GoChatUploadMode; thumbnail?: string }) {
  const [url, setUrl] = useState('')
  const info = describeGoChatSelection(file.name, file.type, mode)
  useEffect(() => {
    if (mode !== 'media') return
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file, mode])
  if (thumbnail) return <Image src={thumbnail} alt="" width={85} height={85} unoptimized className="h-full w-full object-cover"/>
  if (!url || mode !== 'media') return <GoChatFileIcon name={file.name} selection/>
  return info?.kind === 'image'
    ? <Image src={url} alt="" width={85} height={85} unoptimized className="h-full w-full rounded-sm object-cover"/>
    : <video src={url} muted preload="metadata" className="h-full w-full rounded-sm object-cover"/>
}

function DocumentPlaceholder({ name }: { name: string }) {
  const ext = name.split('.').pop()?.toLowerCase()
  const sheet = ext === 'xlsx'
  return <GoChatSelectionIcon name={sheet ? 'sheet' : 'generic'}
    width={sheet ? 110 : 88} height={sheet ? 88 : 110} className="mb-5 shrink-0"/>
}

function FileDisplay({ file, mode, onPreview }: { file: File; mode: GoChatUploadMode; onPreview: (count: number, thumbnail: string) => void }) {
  const [url, setUrl] = useState('')
  const [ready, setReady] = useState(false)
  const [mediaReady, setMediaReady] = useState(false)
  const [mediaFailed, setMediaFailed] = useState(false)
  const info = describeGoChatSelection(file.name, file.type, mode)
  useEffect(() => {
    let live = true
    let next = ''
    void file.slice(0, 4096).arrayBuffer().then(() => {
      if (!live) return
      if (mode === 'media') { next = URL.createObjectURL(file); setUrl(next) }
      setReady(true)
    }).catch(() => { if (live) { setMediaFailed(true); setReady(true) } })
    return () => { live = false; if (next) URL.revokeObjectURL(next) }
  }, [file, mode])
  const fallback = <div className="flex max-h-full max-w-full flex-col items-center justify-center rounded-[10px] bg-[#f0f2f5] px-[100px] py-[50px] text-[#aebac1] max-[480px]:px-4">
    <DocumentPlaceholder name={file.name}/>
    <span className="my-[10px] whitespace-nowrap text-[24px] font-normal leading-6">No preview available</span>
    <span className="text-[14px] font-normal leading-[14px]">{formatGoChatFileSize(file.size)} - {file.name.split('.').pop()?.toUpperCase()}</span>
  </div>
  if (mode === 'document' && describeGoChatSelection(file.name, file.type, mode)?.type === 'application/pdf')
    return <GoChatPdfPreview file={file} onPreview={onPreview} fallback={fallback}/>
  if (!ready) return <LoaderCircle role="status" aria-label="Preparing file" className="animate-spin text-[#8696a0]" size={36}/>
  if (mode === 'media' && url && !mediaFailed) return <div className="relative flex h-full w-full items-center justify-center">
    {!mediaReady && <LoaderCircle role="status" aria-label="Loading media" className="absolute animate-spin text-[#8696a0]" size={36}/>}
    {info?.kind === 'image'
      ? <Image src={url} alt={file.name} width={1} height={1} unoptimized style={{ width: 'auto', height: 'auto' }} onLoad={() => setMediaReady(true)} onError={() => setMediaFailed(true)} className={`max-h-full max-w-full object-contain ${mediaReady ? '' : 'invisible'}`}/>
      : <video src={url} controls onLoadedMetadata={() => setMediaReady(true)} onError={() => setMediaFailed(true)} className={`max-h-full max-w-full ${mediaReady ? '' : 'invisible'}`}/>}
  </div>
  return fallback
}

export function GoChatFileComposer({ initialFiles, initialCaption = '', mode, onClose, onSend, onDiscardCancel }: {
  initialFiles: File[]; initialCaption?: string; mode: GoChatUploadMode; onClose: () => void
  onSend: (items: { file: File; caption: string }[]) => Promise<boolean>
  onDiscardCancel?: () => void
}) {
  const [items, setItems] = useState<Selection[]>(() => initialFiles.map((file, index) => ({ id: crypto.randomUUID(), file, caption: index === 0 ? initialCaption : '' })))
  const [selected, setSelected] = useState(0)
  const [discard, setDiscard] = useState(false)
  const [emoji, setEmoji] = useState(false)
  const [saving, setSaving] = useState(false)
  const [cropping, setCropping] = useState(false)
  const [editing, setEditing] = useState(false)
  const [previews, setPreviews] = useState<Record<string, { count: number; thumbnail: string }>>({})
  const input = useRef<HTMLInputElement>(null)
  const captionInput = useRef<HTMLTextAreaElement>(null)
  const emojiTrigger = useRef<HTMLButtonElement>(null)
  const tileStrip = useRef<HTMLDivElement>(null)
  const discardDialog = useRef<HTMLDivElement>(null)
  const sending = useRef(false)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const current = items[selected]
  const currentId = current?.id
  const onPreview = useCallback((count: number, thumbnail: string) => {
    if (currentId) setPreviews(old => ({ ...old, [currentId]: { count, thumbnail } }))
  }, [currentId])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (discard && event.key === 'Tab') {
        const buttons = discardDialog.current?.querySelectorAll('button')
        if (buttons?.length) {
          const first = buttons[0]
          const last = buttons[buttons.length - 1]
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
        }
        return
      }
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (discard) { setDiscard(false); onDiscardCancel?.() }
      else if (editing) return
      else if (cropping) setCropping(false)
      else if (emoji) setEmoji(false)
      else setDiscard(true)
    }
    const request = () => { setEmoji(false); setDiscard(true) }
    window.addEventListener('keydown', key)
    window.addEventListener('gochat-discard-selection', request)
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('gochat-discard-selection', request) }
  }, [discard, emoji, cropping, editing, onDiscardCancel])
  useEffect(() => { if (discard) cancelButton.current?.focus() }, [discard])
  useEffect(() => {
    const field = captionInput.current
    if (!field) return
    field.style.height = 'auto'
    field.style.height = Math.min(field.scrollHeight, 125) + 'px'
  }, [current?.caption, current?.id])
  useEffect(() => {
    const strip = tileStrip.current
    const tile = strip?.querySelector<HTMLElement>('[data-selected="true"]')
    if (!strip || !tile) return
    const bounds = strip.getBoundingClientRect()
    const selectedBounds = tile.getBoundingClientRect()
    if (selectedBounds.left < bounds.left) strip.scrollLeft -= bounds.left - selectedBounds.left + 5
    else if (selectedBounds.right > bounds.right) strip.scrollLeft += selectedBounds.right - bounds.right + 5
  }, [selected, items.length])
  if (!current) return null
  function add(files: File[]) {
    const valid = files.filter(file => validateFileSelection(file, mode))
    const added = valid.slice(0, Math.max(0, 100 - items.length))
    if (!added.length) return
    setItems(old => [...old, ...added.map(file => ({ id: crypto.randomUUID(), file, caption: '' }))])
    setSelected(items.length)
    setEmoji(false)
  }
  function remove(index: number) {
    if (items.length === 1) { onClose(); return }
    setItems(old => old.filter((_, i) => i !== index))
    setSelected(old => Math.max(0, Math.min(old > index ? old - 1 : old, items.length - 2)))
    setEmoji(false)
  }
  function commitImage(file: File) {
    setItems(old => old.map(item => {
      if (item.id !== currentId) return item
      const index = item.historyIndex ?? 0
      const history = [...(item.history ?? [item.file]).slice(0, index + 1), file]
      return { ...item, file, history, historyIndex: history.length - 1 }
    }))
  }
  function stepImage(direction: number) {
    setItems(old => old.map(item => {
      if (item.id !== currentId || !item.history) return item
      const index = Math.max(0, Math.min(item.history.length - 1, (item.historyIndex ?? 0) + direction))
      return { ...item, file: item.history[index], historyIndex: index }
    }))
  }
  async function send() {
    if (sending.current || cropping || editing) return
    sending.current = true
    setSaving(true)
    try { await onSend(items.map(({ file, caption }) => ({ file, caption }))) }
    finally { sending.current = false; setSaving(false) }
  }
  const editableImage = mode === 'media' && /\.(png|jpe?g|webp|avif|bmp)$/i.test(current.file.name)
  return <div role="dialog" aria-label="Send attachments" onPaste={e => {
    if (mode !== 'media' || cropping || editing) return
    const images = goChatClipboardImages(e.clipboardData).filter(file => validateFileSelection(file, 'media'))
    if (images.length) { e.preventDefault(); add(images) }
  }} className={`${goChatReferenceFont.className} @container gochat-file-composer absolute inset-x-0 bottom-0 top-[66px] z-30 flex min-h-0 flex-col bg-white text-[#0a0a0a]`}>
    {editableImage ? <GoChatImageEditor key={current.id} file={current.file} original={current.history?.[0] ?? current.file}
      canUndo={(current.historyIndex ?? 0) > 0} canRedo={(current.historyIndex ?? 0) < (current.history?.length ?? 1) - 1}
      cropping={cropping} onCropping={setCropping} onEditing={setEditing} onCommit={commitImage} onUndo={() => stepImage(-1)}
      onRedo={() => stepImage(1)} onClose={() => setDiscard(true)}/> : <>
    <div className="relative flex h-[60px] shrink-0 items-center justify-center px-14">
      <button type="button" aria-label="Close selection" onClick={() => setDiscard(true)} className="absolute left-4 rounded-full hover:bg-black/5"><GoChatSelectionIcon name="close" width={24} height={24}/></button>
      <div className="min-w-0 text-center">
        <span className="block truncate text-[14px] font-normal leading-[14px]">{current.file.name}</span>
        {previews[current.id] && <span className="mt-[5px] block text-[12px] font-normal leading-[12px] text-black/60">{previews[current.id].count} {previews[current.id].count === 1 ? 'page' : 'pages'}</span>}
      </div>
    </div>
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto"><FileDisplay key={current.id} file={current.file} mode={mode} onPreview={onPreview}/></div></>}
    {!cropping && !editing && <div className="relative mx-auto my-[14px] flex w-[min(650px,calc(100%_-_160px))] shrink-0 items-center rounded-[8px] bg-[#f7f5f3] px-4 py-1 max-sm:w-[calc(100%_-_32px)]">
      <textarea ref={captionInput} rows={1} aria-label="Add a caption" placeholder="Add a caption" maxLength={10000} value={current.caption}
        style={{ fontFamily: goChatInputFontFamily }}
        onChange={e => setItems(old => old.map(item => item.id === current.id ? { ...item, caption: e.target.value } : item))}
        className="my-[6px] max-h-[125px] min-w-0 flex-1 resize-none bg-transparent text-[17px] font-normal leading-[25px] outline-none placeholder:text-[#667781]"/>
      {current.caption && <button type="button" aria-label="Clear caption" className="gochat-selection-control rounded-full" onClick={() => setItems(old => old.map(item => item.id === current.id ? { ...item, caption: '' } : item))}><X size={20}/></button>}
      <button ref={emojiTrigger} data-gochat-emoji-trigger type="button" aria-label="Choose caption emoji" aria-expanded={emoji} onClick={() => setEmoji(!emoji)} className="gochat-selection-control ml-2 flex h-[35px] w-8 shrink-0 items-center justify-center rounded-full text-[#6b6b6b]"><Smile size={24}/></button>
      {emoji && <GoChatEditorEmojiPicker anchor={emojiTrigger.current} placement="top" align="end" onClose={() => setEmoji(false)} onSelect={symbol => { setItems(old => old.map(item => item.id === current.id ? { ...item, caption: item.caption + symbol } : item)); setEmoji(false) }}/>}
    </div>}
    <div className="relative flex h-[99px] shrink-0 items-center justify-center border-t border-[#e9edef] px-4 py-2">
      <div ref={tileStrip} className="flex max-w-[calc(100%_-_80px)] items-center overflow-x-auto [justify-content:safe_center]">
        {items.map((item, index) => <div key={item.id} data-selected={selected === index} className={`group relative mx-[5px] my-[7px] shrink-0 rounded-[5px] border ${selected === index ? 'border-[#1b8755] outline-2 outline-[#1b8755]' : 'border-[#d1d7db]'}`}>
          <button type="button" disabled={cropping || editing} aria-label={item.file.name} onClick={() => { setSelected(index); setEmoji(false) }} className="flex h-[52px] w-[52px] items-center justify-center overflow-hidden">
            <SelectionTile file={item.file} mode={mode} thumbnail={previews[item.id]?.thumbnail}/>
          </button>
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[4px] bg-black/30 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"/>
          <button type="button" disabled={cropping || editing} aria-label={'Remove ' + item.file.name} onClick={() => remove(index)}
            className="absolute right-[3px] top-[6px] flex h-6 w-6 items-center justify-center text-[#242626] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100">
            <GoChatSelectionIcon name="close" width={19} height={19} color="currentColor"/>
          </button>
        </div>)}
        <button type="button" disabled={cropping || editing} aria-label="Add more files" onClick={() => void pickGoChatFiles(mode, input.current, add)} className="gochat-selection-control mx-[5px] flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[5px] border border-[#8a8d91]"><GoChatSelectionIcon name="add" width={24} height={24}/></button>
        <input ref={input} type="file" hidden multiple accept={mode === 'media' ? GOCHAT_MEDIA_ACCEPT : GOCHAT_DOCUMENT_ACCEPT}
          onChange={e => { if (e.target.files) add(Array.from(e.target.files)); e.target.value = '' }}/>
      </div>
      <button type="button" aria-label={`Send ${items.length} selected`} disabled={saving || cropping || editing} onClick={() => void send()} className="absolute right-4 flex h-[60px] w-[60px] items-center justify-center rounded-full bg-[#1daa61] text-white shadow-[0_1px_3px_rgba(11,20,26,0.4)] hover:brightness-95 disabled:opacity-50">
        {saving ? <LoaderCircle className="animate-spin" size={22}/> : <GoChatSelectionIcon name="send" width={30} height={30}/>}
        {items.length > 1 && <span aria-hidden="true" className="pointer-events-none absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-white px-1 text-[14px] font-medium leading-none text-[#111b21] shadow">{items.length}</span>}
      </button>
    </div>
    {discard && createPortal(<div className={`${goChatReferenceFont.className} fixed inset-0 z-[100] flex items-center justify-center bg-black/[0.32]`} onClick={() => { setDiscard(false); onDiscardCancel?.() }}>
      <div ref={discardDialog} role="alertdialog" aria-modal="true" aria-label="Discard selection?" onClick={e => e.stopPropagation()} className="gochat-selection-discard w-[min(280px,92vw)] rounded-[28px] bg-white px-4 pb-4 pt-6 text-center text-[#0a0a0a] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.2)] motion-safe:animate-[gochat-discard-enter_0.2s_ease-out_forwards]">
        <h2 className="mb-6 text-[22px] font-normal leading-7">Discard selection?</h2>
        <button type="button" onClick={onClose} className="gochat-discard-members-confirm h-10 w-full rounded-full text-[14px] font-semibold leading-5 text-[#b80531] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1daa61]">Discard</button>
        <button ref={cancelButton} type="button" onClick={() => { setDiscard(false); onDiscardCancel?.() }} className="gochat-discard-members-cancel mt-2 h-10 w-full rounded-full text-[14px] font-semibold leading-5 text-[#1b8755] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1daa61]">Cancel</button>
      </div>
    </div>, document.body)}
  </div>
}
