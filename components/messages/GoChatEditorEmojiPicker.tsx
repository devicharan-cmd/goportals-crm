'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Car, Cat, Clock, Coffee, Dribbble, Flag, Hash, Lightbulb, Smile } from 'lucide-react'
import { emojiVariantName, loadNotoEmojiCatalog, type GoChatEmojiCatalog, type GoChatEmojiItem } from '@/lib/gochat/noto-emoji-catalog'
import { goChatReferenceFont } from './gochat-reference-font'

const groups = [
  { name: 'Recent', icon: Clock },
  { name: 'Smileys & People', icon: Smile },
  { name: 'Animals & Nature', icon: Cat },
  { name: 'Food & Drink', icon: Coffee },
  { name: 'Sports & Activities', icon: Dribbble },
  { name: 'Travel & Places', icon: Car },
  { name: 'Objects', icon: Lightbulb },
  { name: 'Symbols', icon: Hash },
  { name: 'Flags', icon: Flag },
] as const

type EmojiItem = GoChatEmojiItem

export function GoChatEditorEmojiPicker({ onSelect, onClose, anchor, placement = 'bottom', align = 'start', rememberRecent = true, mode = 'editor', recentReactions = [], className = 'gochat-emoji-picker-panel gochat-emoji-picker-panel--embedded', style }: {
  onSelect: (emoji: string) => void; onClose: () => void; anchor?: HTMLElement | null
  placement?: 'top' | 'bottom'; align?: 'start' | 'center' | 'end'; className?: string; style?: CSSProperties
  rememberRecent?: boolean
  mode?: 'editor' | 'reaction'
  recentReactions?: string[]
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(mode === 'reaction' && recentReactions.length ? 0 : 1)
  const [recent, setRecent] = useState<string[]>([])
  const [variants, setVariants] = useState<EmojiItem | null>(null)
  const [catalog, setCatalog] = useState<GoChatEmojiCatalog>({})
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const names = useMemo(() => new Map(Object.values(catalog).flat().map(item => [item.value, item.name])), [catalog])
  useEffect(() => {
    let active = true
    setLoadFailed(false)
    void loadNotoEmojiCatalog().then(data => { if (active) setCatalog(data) }).catch(() => { if (active) setLoadFailed(true) })
    return () => { active = false }
  }, [loadAttempt])
  const press = useRef<ReturnType<typeof setTimeout> | null>(null)
  const held = useRef(false)
  const sections = useRef<(HTMLElement | null)[]>([])
  const scroll = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLDivElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)
  const pickerReady = !anchor || position !== null
  useLayoutEffect(() => {
    if (pickerReady) searchInput.current?.focus({ preventScroll: true })
  }, [pickerReady])
  useLayoutEffect(() => {
    if (!anchor) return
    const update = (event?: Event) => {
      if (event?.target instanceof Node && picker.current?.contains(event.target)) return
      const rect = anchor.getBoundingClientRect()
      const width = Math.min(mode === 'reaction' ? 388 : 560, Math.max(0, window.innerWidth - 32))
      const above = rect.top - 8 - 16
      const below = window.innerHeight - 16 - rect.bottom - 8
      const height = Math.min(486, Math.max(0, window.innerHeight - 32), mode === 'reaction' ? Math.max(240, above, below) : 486)
      const topSide = placement === 'top' ? above >= height || above > below : below < height && above > below
      const left = align === 'end' ? rect.right - width : align === 'center' ? rect.left + rect.width / 2 - width / 2 : rect.left
      const top = topSide ? rect.top - height - 8 : rect.bottom + 8
      setPosition({ left: Math.max(16, Math.min(left, window.innerWidth - width - 16)), top: Math.max(16, Math.min(top, window.innerHeight - height - 16)), ...(mode === 'reaction' ? { height } : {}) })
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => { window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true) }
  }, [anchor, placement, align, mode])
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !picker.current?.contains(target)
        && !(anchor && target instanceof Element && target.closest('[data-gochat-emoji-trigger]') === anchor)) onClose()
    }
    document.addEventListener('pointerdown', outside, true)
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape) }
  }, [anchor, onClose])
  useEffect(() => {
    if (!rememberRecent) return
    try {
      const saved: unknown = JSON.parse(localStorage.getItem('gochat-recent-editor-emoji') ?? '[]')
      if (Array.isArray(saved)) setRecent(saved.filter((value): value is string => typeof value === 'string'))
    } catch {}
  }, [rememberRecent])
  useEffect(() => () => { if (press.current) clearTimeout(press.current) }, [])
  function endPress() {
    if (press.current) clearTimeout(press.current)
    press.current = null
  }
  function choose(emoji: string) {
    if (rememberRecent) try { localStorage.setItem('gochat-recent-editor-emoji', JSON.stringify([emoji, ...recent.filter(e => e !== emoji)].slice(0, 24))) } catch {}
    onSelect(emoji)
  }
  function goTo(index: number) {
    setQuery('')
    setActive(index)
    requestAnimationFrame(() => {
      const container = scroll.current, section = sections.current[index]
      if (container) container.scrollTop += section ? section.getBoundingClientRect().top - container.getBoundingClientRect().top : -container.scrollTop
    })
  }
  const content = <div ref={picker} data-gochat-emoji-picker style={anchor ? (position ?? { visibility: 'hidden' }) : style}
    className={anchor ? `gochat-emoji-picker-panel gochat-emoji-picker-panel--floating${mode === 'reaction' ? ' gochat-emoji-picker-panel--reaction' : ''}` : className} role="dialog" aria-label={mode === 'reaction' ? 'Choose reaction' : 'Choose emoji'}>
    <div className="gochat-editor-emoji-tabs">
      {groups.map(({ name, icon: Icon }, i) => <button type="button" key={name} aria-label={name}
        aria-pressed={!query && active === i} onClick={() => goTo(i)}><Icon size={20}/></button>)}
    </div>
    <label className={`gochat-editor-emoji-search ${goChatReferenceFont.className}`}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="9.5" cy="9.5" r="5.75"/><path d="m13.6 13.6 6.4 6.4"/></svg><input ref={searchInput} className="gochat-emoji-search-input" aria-label={mode === 'reaction' ? 'Search reaction' : 'Search emoji'}
      placeholder={mode === 'reaction' ? 'Search reaction' : 'Search emoji'} value={query} onChange={e => { setQuery(e.target.value); if (scroll.current) scroll.current.scrollTop = 0 }}/></label>
    <div className="gochat-editor-emoji-scroll" ref={scroll} onScroll={() => {
      if (query || !scroll.current) return
      const top = scroll.current.getBoundingClientRect().top
      let index = 0
      sections.current.forEach((section, i) => { if (section && section.getBoundingClientRect().top <= top + 16) index = i })
      setActive(index)
    }}>
      {loadFailed && <button type="button" onClick={() => setLoadAttempt(n => n + 1)}>Couldn’t load emojis. Retry</button>}
      {!loadFailed && !Object.keys(catalog).length && <p>Loading emojis…</p>}
      {groups.map(({ name }, i) => {
        const items: EmojiItem[] = i === 0 ? (mode === 'reaction' ? recentReactions : recent).map(value => ({ value, name: names.get(value) ?? value })) : catalog[name] ?? []
        const term = query.trim().toLowerCase()
        const searchable = term ? items.flatMap(item => [
          item,
          ...(item.variants ?? []).map(value => ({ value, name: emojiVariantName(item.name, value) })),
        ]) : items
        const filtered: EmojiItem[] = term
          ? [...new Map(searchable.filter(item => item.name.toLowerCase().includes(term) || item.value.includes(term)).map(item => [item.value, item])).values()]
          : searchable
        if (!filtered.length) return null
        return <section key={name} ref={el => { sections.current[i] = el }}>
          <h3>{mode === 'reaction' && i === 0 ? 'Recent reactions' : name}</h3>
          <div className="gochat-editor-emoji-grid">
            {filtered.map(item => <button type="button" key={item.value}
              aria-label={item.name} title={item.variants?.length ? `${item.name} · Hold or right-click for variants` : item.name}
              aria-haspopup={item.variants?.length ? 'dialog' : undefined}
              onKeyDown={e => {
                if (item.variants?.length && (e.key === 'ArrowDown' || (e.shiftKey && e.key === 'F10'))) {
                  e.preventDefault()
                  setVariants(item)
                }
              }}
              onPointerDown={() => {
                held.current = false
                if (item.variants?.length) press.current = setTimeout(() => { held.current = true; setVariants(item) }, 500)
              }}
              onPointerUp={endPress} onPointerCancel={endPress} onPointerLeave={endPress}
              onContextMenu={e => { if (item.variants?.length) { e.preventDefault(); endPress(); held.current = true; setVariants(item) } }}
              onClick={() => { if (held.current) { held.current = false; return }; choose(item.value) }}>{item.value}</button>)}
          </div>
        </section>
      })}
    </div>
    {variants && <div className="gochat-emoji-variants" role="dialog" aria-label="Emoji variants"
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setVariants(null) } }}>
      {[variants.value, ...(variants.variants ?? [])].map((value, index) => <button key={value} type="button" autoFocus={index === 0}
        aria-label={emojiVariantName(variants.name, value)} title={emojiVariantName(variants.name, value)} onClick={() => { setVariants(null); choose(value) }}>{value}</button>)}
      <button type="button" aria-label="Close variants" onClick={() => setVariants(null)}>×</button>
    </div>}
  </div>
  return anchor ? createPortal(content, document.body) : content
}
