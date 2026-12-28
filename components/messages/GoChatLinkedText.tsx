'use client'

import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import { goChatLinkParts } from '@/lib/gochat/links'
import type { GoChatMention } from '@/lib/gochat/mentions'
import { GoChatEmojiText } from './GoChatEmojiText'

function LinkedText({ text, mentions = [] }: { text: string; mentions?: GoChatMention[] }) {
  const chars = Array.from(text)
  const nodes: React.ReactNode[] = []
  const appendLinks = (value: string, key: number) => {
    nodes.push(<Fragment key={key}>{goChatLinkParts(value).map((part, index) => part.href
      ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer" className="gochat-message-link">{part.text}</a>
      : <GoChatEmojiText key={index} text={part.text}/>)}</Fragment>)
  }
  let cursor = 0
  for (const mention of mentions) {
    if (mention.start < cursor || mention.end > chars.length ||
      chars.slice(mention.start, mention.end).join('') !== '@' + mention.label) continue
    appendLinks(chars.slice(cursor, mention.start).join(''), cursor)
    nodes.push(<span key={'mention-' + mention.start} data-mentioned-profile-id={mention.id ?? undefined}
      className="font-medium text-[#008069]">{'@' + mention.label}</span>)
    cursor = mention.end
  }
  appendLinks(chars.slice(cursor).join(''), cursor)
  return <>{nodes}</>
}

export function GoChatLinkedText({ text, mentions, mine, expandable = true }: {
  text: string; mentions?: GoChatMention[]; mine: boolean; expandable?: boolean
}) {
  const content = useRef<HTMLSpanElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflow, setOverflow] = useState(false)
  useLayoutEffect(() => { setExpanded(false) }, [text])
  useLayoutEffect(() => {
    const el = content.current
    if (!el || !expandable) return
    const measure = () => setOverflow(Math.max(el.scrollHeight, el.getBoundingClientRect().height) > 570 || Array.from(text).length > 1024)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el.closest('.gochat-message-bubble') ?? el.parentElement ?? el)
    window.addEventListener('resize', measure)
    return () => { observer.disconnect(); window.removeEventListener('resize', measure) }
  }, [text, expandable])
  return <span className={'gochat-linked-text ' + (!expandable ? 'gochat-linked-inline ' : '') + (mine ? 'gochat-linked-text-outgoing' : '')}>
    <span ref={content} className={'gochat-linked-content ' + (overflow && !expanded && Array.from(text).length <= 1024 ? 'gochat-linked-collapsed' : '')}>
      <LinkedText text={overflow && !expanded ? Array.from(text).slice(0, 1024).join('') : text} mentions={mentions}/>
    </span>
    {overflow && !expanded && <button type="button" className={'gochat-read-more ' + (Array.from(text).length <= 1024 ? 'gochat-read-more-line' : '')} onClick={() => setExpanded(true)}
      aria-expanded={false}>… Read more</button>}
  </span>
}
