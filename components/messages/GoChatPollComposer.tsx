'use client'

import { useRef, useState } from 'react'
import { Grip, Send, Smile, X } from 'lucide-react'
import { GoChatEditorEmojiPicker } from './GoChatEditorEmojiPicker'

type Props = {
  question: string
  options: string[]
  onQuestion: (value: string) => void
  onOptions: (value: string[]) => void
  onClose: () => void
  onCreate: (settings: { multiple: boolean; hideNames: boolean; endsAt: string | null }) => Promise<void>
}

export function GoChatPollComposer({ question, options, onQuestion, onOptions, onClose, onCreate }: Props) {
  const [multiple, setMultiple] = useState(true)
  const [hideNames, setHideNames] = useState(false)
  const [endEnabled, setEndEnabled] = useState(false)
  const [endTime, setEndTime] = useState('')
  const [emojiField, setEmojiField] = useState<number | null>(null)
  const emojiTrigger = useRef<HTMLButtonElement | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const filled = options.filter(option => option.trim())
  const valid = !!question.trim() && filled.length >= 2 &&
    new Set(filled.map(option => option.trim().toLowerCase())).size === filled.length &&
    (!endEnabled || (!!endTime && new Date(endTime).getTime() > Date.now()))

  function updateField(index: number, value: string) {
    if (index === -1) onQuestion(value)
    else onOptions(options.map((option, i) => i === index ? value : option))
  }
  function moveOption(to: number) {
    if (dragIndex === null || dragIndex === to) return
    const next = [...options]
    const [item] = next.splice(dragIndex, 1)
    next.splice(to, 0, item)
    onOptions(next)
    setDragIndex(null)
  }
  async function submit() {
    if (!valid || saving) return
    setSaving(true)
    try {
      await onCreate({ multiple, hideNames, endsAt: endEnabled ? new Date(endTime).toISOString() : null })
    } finally { setSaving(false) }
  }
  function emojiPicker(index: number) {
    return emojiField === index && <GoChatEditorEmojiPicker anchor={emojiTrigger.current} placement="bottom" align="end" onClose={() => setEmojiField(null)} onSelect={emoji => {
      updateField(index, (index === -1 ? question : options[index]) + emoji)
      setEmojiField(null)
    }}/>
  }
  function toggle(label: string, value: boolean, change: (value: boolean) => void) {
    return <button type="button" role="switch" aria-checked={value} className="gochat-poll-toggle" onClick={() => change(!value)}>
      <span>{label}</span><span aria-hidden="true" className={`gochat-poll-switch ${value ? 'is-on' : ''}`}><span/></span>
    </button>
  }
  return <div className="gochat-poll-overlay" onClick={onClose} onKeyDown={event => {
    if (event.key === 'Escape') { event.stopPropagation(); if (emojiField !== null) setEmojiField(null); else onClose() }
  }}>
    <section role="dialog" aria-modal="true" aria-labelledby="gochat-poll-title" className="gochat-poll-panel" onClick={event => event.stopPropagation()}>
      <header className="gochat-poll-header">
        <button type="button" aria-label="Close poll" onClick={onClose}><X size={20}/></button>
        <h2 id="gochat-poll-title">Create poll</h2>
      </header>
      <div className="gochat-poll-content">
        <h3>Question</h3>
        <div className="gochat-poll-field">
          <input autoFocus aria-label="Question" placeholder="Ask question" maxLength={500} value={question} onChange={event => onQuestion(event.target.value)}/>
          <button data-gochat-emoji-trigger type="button" aria-label="Add question emoji" onClick={event => { emojiTrigger.current = event.currentTarget; setEmojiField(emojiField === -1 ? null : -1) }}><Smile size={19}/></button>
        </div>
        {emojiPicker(-1)}
        <h3 className="gochat-poll-options-title">Options</h3>
        {options.map((option, index) => <div key={index} className="gochat-poll-option" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); moveOption(index) }}>
          <div className="gochat-poll-field">
            <input aria-label={`Option ${index + 1}`} placeholder="Add text" maxLength={200} value={option} onChange={event => {
              const next = options.map((item, i) => i === index ? event.target.value : item)
              if (index === options.length - 1 && event.target.value && next.length < 12) next.push('')
              onOptions(next)
            }}/>
            <button data-gochat-emoji-trigger type="button" aria-label={`Add emoji to option ${index + 1}`} onClick={event => { emojiTrigger.current = event.currentTarget; setEmojiField(emojiField === index ? null : index) }}><Smile size={19}/></button>
            <span className="gochat-poll-grip" draggable onDragStart={() => setDragIndex(index)} onDragEnd={() => setDragIndex(null)} aria-label="Drag to reorder"><Grip size={18}/></span>
          </div>
          {emojiPicker(index)}
        </div>)}
        <div className="gochat-poll-settings">
          {toggle('Allow multiple answers', multiple, setMultiple)}
          {toggle('Hide voter names', hideNames, setHideNames)}
          {toggle('Set end time', endEnabled, setEndEnabled)}
          {endEnabled && <input aria-label="Poll end time" type="datetime-local" className="gochat-poll-date" value={endTime} onChange={event => setEndTime(event.target.value)}/>}
        </div>
      </div>
      <footer className="gochat-poll-footer">
        <button type="button" aria-label="Send poll" disabled={!valid || saving} onClick={() => void submit()}><Send size={20}/></button>
      </footer>
    </section>
  </div>
}
