'use client'

import { useLayoutEffect, useRef, type ClipboardEventHandler, type KeyboardEventHandler, type RefObject } from 'react'
import { emojiSequence } from './GoChatEmojiText'
import { goChatLinkParts } from '@/lib/gochat/links'

function selectionOffsets(field: HTMLElement) {
  const selection = window.getSelection()
  if (!selection?.rangeCount || !field.contains(selection.anchorNode) || !field.contains(selection.focusNode)) return null
  const offset = (node: Node, position: number) => {
    const range = document.createRange()
    range.selectNodeContents(field)
    range.setEnd(node, position)
    return range.toString().length
  }
  return [offset(selection.anchorNode!, selection.anchorOffset), offset(selection.focusNode!, selection.focusOffset)] as const
}

function restoreSelection(field: HTMLElement, offsets: readonly [number, number]) {
  const locate = (offset: number): [Node, number] => {
    const emptyParagraph = field.querySelector('p:has(br)')
    if (offset === 0 && emptyParagraph && !field.textContent) return [emptyParagraph, 0]
    const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT)
    let node: Node | null
    let last: [Node, number] = [field, 0]
    while ((node = walker.nextNode())) {
      const length = node.textContent?.length ?? 0
      const emoji = node.parentElement?.closest('.gochat-composer-emoji')
      if (emoji?.parentNode) {
        const index = Array.prototype.indexOf.call(emoji.parentNode.childNodes, emoji) as number
        if (offset <= length) return [emoji.parentNode, index + (offset > 0 ? 1 : 0)]
        last = [emoji.parentNode, index + 1]
      } else {
        if (offset <= length) return [node, offset]
        last = [node, length]
      }
      offset -= length
    }
    return last
  }
  const [anchor, anchorOffset] = locate(offsets[0])
  const [focus, focusOffset] = locate(offsets[1])
  window.getSelection()?.setBaseAndExtent(anchor, anchorOffset, focus, focusOffset)
}

function renderText(field: HTMLElement, value: string) {
  const offsets = selectionOffsets(field)
  if (!value) {
    const paragraph = document.createElement('p')
    paragraph.append(document.createElement('br'))
    field.replaceChildren(paragraph)
    if (offsets) restoreSelection(field, offsets)
    return
  }
  const fragment = document.createDocumentFragment()
  for (const [index, part] of value.split(emojiSequence).entries()) {
    if (!part) continue
    if (index % 2) {
      const emoji = document.createElement('span')
      emoji.className = 'gochat-composer-emoji'
      emoji.contentEditable = 'false'
      emoji.textContent = part
      fragment.append(emoji)
    } else {
      for (const token of goChatLinkParts(part)) {
        if (token.href) {
          const link = document.createElement('span')
          link.className = 'gochat-composer-link'
          link.textContent = token.text
          fragment.append(link)
        } else fragment.append(document.createTextNode(token.text))
      }
    }
  }
  field.replaceChildren(fragment)
  if (offsets) restoreSelection(field, offsets)
}

export function composerSelection(field: HTMLElement) {
  const offsets = selectionOffsets(field)
  return offsets ? [Math.min(...offsets), Math.max(...offsets)] as const : [field.textContent?.length ?? 0, field.textContent?.length ?? 0] as const
}

export function insertComposerText(field: HTMLDivElement, text: string, selection: readonly [number, number]) {
  const old = field.textContent ?? ''
  const start = Math.min(selection[0], old.length)
  const end = Math.min(selection[1], old.length)
  const next = old.slice(0, start) + text + old.slice(end)
  field.focus({ preventScroll: true })
  renderText(field, next)
  restoreSelection(field, [start + text.length, start + text.length])
  return next
}

export function GoChatComposerInput({ fieldRef, value, onChange, onPaste, onKeyDown, onSelectionChange }: {
  fieldRef: RefObject<HTMLDivElement>
  value: string
  onChange: (value: string) => void
  onPaste: ClipboardEventHandler<HTMLDivElement>
  onKeyDown: KeyboardEventHandler<HTMLDivElement>
  onSelectionChange?: (selection: readonly [number, number]) => void
}) {
  const rendered = useRef<string | null>(null)
  const composing = useRef(false)

  useLayoutEffect(() => {
    const field = fieldRef.current
    if (field && !composing.current && (rendered.current !== value || field.textContent !== value)) {
      renderText(field, value)
      rendered.current = value
    }
  }, [fieldRef, value])

  function insert(text: string) {
    const field = fieldRef.current
    if (!field) return
    const [start, end] = composerSelection(field)
    const old = field.textContent ?? ''
    const next = old.slice(0, start) + text + old.slice(end)
    renderText(field, next)
    restoreSelection(field, [start + text.length, start + text.length])
    rendered.current = next
    onChange(next)
  }

  function update(field: HTMLDivElement) {
    const next = field.textContent ?? ''
    const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT)
    let node: Node | null
    let unwrappedEmoji = false
    while ((node = walker.nextNode())) {
      if (!node.parentElement?.closest('.gochat-composer-emoji') && (node.textContent ?? '').split(emojiSequence).length > 1) {
        unwrappedEmoji = true
        break
      }
    }
    if (field.querySelector('div, p, br, .gochat-composer-link') || unwrappedEmoji || goChatLinkParts(next).some(part => part.href)) renderText(field, next)
    rendered.current = next
    onChange(next)
  }

  return <div className="gochat-composer-field" style={{ fontFamily: 'Roboto, "Helvetica Neue", Helvetica, sans-serif' }}>
    <div ref={fieldRef} contentEditable suppressContentEditableWarning role="textbox" aria-label="Message" aria-placeholder="Type a message"
    aria-multiline="true" data-empty={!value || undefined} data-trailing-line={value.endsWith('\n') || undefined} spellCheck={false}
    className="gochat-composer-input"
    onSelect={event => { const offsets = selectionOffsets(event.currentTarget); if (offsets) onSelectionChange?.([Math.min(...offsets), Math.max(...offsets)]) }}
    onBlur={event => { const offsets = selectionOffsets(event.currentTarget); if (offsets) onSelectionChange?.([Math.min(...offsets), Math.max(...offsets)]) }}
    onInput={event => {
      const field = event.currentTarget
      if (!composing.current && !(event.nativeEvent as InputEvent).isComposing) update(field)
    }}
    onCompositionStart={() => { composing.current = true }}
    onCompositionEnd={event => { composing.current = false; update(event.currentTarget) }}
    onPaste={event => {
      onPaste(event)
      if (event.defaultPrevented) return
      event.preventDefault()
      insert(event.clipboardData.getData('text/plain'))
    }}
    onDrop={event => { event.preventDefault(); insert(event.dataTransfer.getData('text/plain')) }}
    onKeyDown={event => {
      if (event.key === 'Enter' && event.shiftKey && !event.nativeEvent.isComposing) {
        event.preventDefault()
        insert('\n')
      } else onKeyDown(event)
    }} />
    <span className="gochat-composer-placeholder" aria-hidden="true">Type a message</span>
  </div>
}
