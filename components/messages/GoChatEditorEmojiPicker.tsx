'use client'

import { useEffect, useRef, useState } from 'react'
import { Car, Cat, Clock, Coffee, Flag, Hash, Lightbulb, Search, Smile, Trophy } from 'lucide-react'
import catalog from '@/lib/gochat/editor-emoji.json'

const groups = [
  { name: 'Recent', icon: Clock },
  { name: 'Smileys & People', icon: Smile },
  { name: 'Animals & Nature', icon: Cat },
  { name: 'Food & Drink', icon: Coffee },
  { name: 'Activity', icon: Trophy },
  { name: 'Travel & Places', icon: Car },
  { name: 'Objects', icon: Lightbulb },
  { name: 'Symbols', icon: Hash },
  { name: 'Flags', icon: Flag },
] as const

const names = new Map(Object.values(catalog).flat().map(item => [item.value, item.name]))
type EmojiItem = { value: string; name: string; tones?: string[] }

export function GoChatEditorEmojiPicker({ onSelect, onClose }: { onSelect: (emoji: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [recent, setRecent] = useState<string[]>([])
  const [variants, setVariants] = useState<EmojiItem | null>(null)
  const press = useRef<ReturnType<typeof setTimeout> | null>(null)
  const held = useRef(false)
  const sections = useRef<(HTMLElement | null)[]>([])
  const scroll = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !picker.current?.contains(target)
        && !(target instanceof Element && target.closest('[data-gochat-emoji-trigger]'))) onClose()
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [onClose])
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem('gochat-recent-editor-emoji') ?? '[]')
      if (Array.isArray(saved)) setRecent(saved.filter((value): value is string => typeof value === 'string'))
    } catch {}
  }, [])
  useEffect(() => () => { if (press.current) clearTimeout(press.current) }, [])
  function endPress() {
    if (press.current) clearTimeout(press.current)
    press.current = null
  }
  function choose(emoji: string) {
    try { localStorage.setItem('gochat-recent-editor-emoji', JSON.stringify([emoji, ...recent.filter(e => e !== emoji)].slice(0, 24))) } catch {}
    onSelect(emoji)
  }
  function goTo(index: number) {
    setQuery('')
    setActive(index)
    requestAnimationFrame(() => {
      const container = scroll.current, section = sections.current[index]
      if (container) container.scrollTop = section ? section.offsetTop - container.offsetTop : 0
    })
  }
  return <div ref={picker} className="gochat-editor-emoji-picker" role="dialog" aria-label="Choose emoji">
    <div className="gochat-editor-emoji-tabs">
      {groups.map(({ name, icon: Icon }, i) => <button type="button" key={name} aria-label={name}
        aria-pressed={!query && active === i} onClick={() => goTo(i)}><Icon size={20}/></button>)}
    </div>
    <label className="gochat-editor-emoji-search"><Search size={18}/><input aria-label="Search emoji"
      placeholder="Search emoji" value={query} onChange={e => { setQuery(e.target.value); if (scroll.current) scroll.current.scrollTop = 0 }}/></label>
    <div className="gochat-editor-emoji-scroll" ref={scroll} onScroll={() => {
      if (query || !scroll.current) return
      const top = scroll.current.getBoundingClientRect().top
      let index = 0
      sections.current.forEach((section, i) => { if (section && section.getBoundingClientRect().top <= top + 16) index = i })
      setActive(index)
    }}>
      {groups.map(({ name }, i) => {
        const items: EmojiItem[] = i === 0 ? recent.map(value => ({ value, name: names.get(value) ?? value })) : catalog[name as keyof typeof catalog] ?? []
        const term = query.trim().toLowerCase()
        const filtered = term ? items.filter(item => item.name.toLowerCase().includes(term) || item.value.includes(term)) : items
        if (!filtered.length) return null
        return <section key={name} ref={el => { sections.current[i] = el }}>
          <h3>{name}</h3>
          <div className="gochat-editor-emoji-grid">
            {filtered.map(item => <button type="button" key={item.value}
              aria-label={item.name} title={item.name}
              onPointerDown={() => {
                held.current = false
                if (item.tones?.length) press.current = setTimeout(() => { held.current = true; setVariants(item) }, 500)
              }}
              onPointerUp={endPress} onPointerCancel={endPress} onPointerLeave={endPress}
              onContextMenu={e => { if (item.tones?.length) { e.preventDefault(); endPress(); held.current = true; setVariants(item) } }}
              onClick={() => { if (held.current) { held.current = false; return }; choose(item.value) }}>{item.value}</button>)}
          </div>
        </section>
      })}
    </div>
    {variants && <div className="gochat-emoji-variants" role="group" aria-label="Skin tones">
      {[variants.value, ...(variants.tones ?? [])].map(value => <button key={value} type="button"
        aria-label={value} onClick={() => choose(value)}>{value}</button>)}
      <button type="button" aria-label="Close skin tones" onClick={() => setVariants(null)}>×</button>
    </div>}
  </div>
}
