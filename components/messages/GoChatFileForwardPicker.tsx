'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Send, UserRoundPlus, X } from 'lucide-react'
import { ChatAvatar } from './ChatAvatar'
import { goChatReferenceFont } from './gochat-reference-font'
import styles from './GoChatFileForwardPicker.module.css'

export type FileForwardRecipient = {
  key: string
  chatId: string | null
  personId: string | null
  name: string
  avatar: string | null
  role?: string
  group: boolean
  subtitle: string
  recent: boolean
}

export function GoChatFileForwardPicker({ recipients, caption, busy, error, onClose, onForward, onNewGroup }: {
  recipients: FileForwardRecipient[]
  caption: string
  busy: boolean
  error: string | null
  onClose: () => void
  onForward: (recipients: FileForwardRecipient[], caption: string) => void
  onNewGroup?: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const captionInput = useRef<HTMLTextAreaElement>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [message, setMessage] = useState(caption)
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    searchInput.current?.focus()
    return () => element.close()
  }, [])
  useEffect(() => {
    const input = captionInput.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${input.scrollHeight}px`
  }, [message, selected.length])
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  const term = query.trim().toLocaleLowerCase()
  const matches = recipients.filter(item => (item.name + ' ' + item.subtitle).toLocaleLowerCase().includes(term))
  const chosen = selected.flatMap(key => {
    const item = recipients.find(recipient => recipient.key === key)
    return item ? [item] : []
  })
  function toggle(key: string) {
    setSelected(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key])
  }
  return <dialog ref={dialog} className={`${goChatReferenceFont.className} ${styles.dialog}`}
    aria-labelledby="gochat-file-forward-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}
    onClick={event => {
      if (event.target !== event.currentTarget || busy) return
      const rect = event.currentTarget.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose()
    }}>
    <header className={styles.header}>
      <button type="button" aria-label="Close" disabled={busy} onClick={onClose}><X size={20}/></button>
      <h2 id="gochat-file-forward-title">Forward message to</h2>
      {onNewGroup && <button type="button" className={styles.newGroup} aria-label="New group" title="New group" disabled={busy} onClick={onNewGroup}><UserRoundPlus size={24}/></button>}
    </header>
    <div className={styles.searchArea}>
      <div className={styles.search}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
          <path d="M9.5 16a6.27 6.27 0 0 1-4.61-1.89A6.27 6.27 0 0 1 3 9.5c0-1.82.63-3.35 1.89-4.61A6.27 6.27 0 0 1 9.5 3c1.82 0 3.35.63 4.61 1.89A6.27 6.27 0 0 1 16 9.5a6.1 6.1 0 0 1-1.3 3.8l5.6 5.6c.18.18.27.42.27.7 0 .28-.09.52-.27.7a.95.95 0 0 1-.7.27c-.28 0-.52-.09-.7-.27l-5.6-5.6A5.96 5.96 0 0 1 9.5 16Zm0-2c1.25 0 2.31-.44 3.19-1.31A4.34 4.34 0 0 0 14 9.5c0-1.25-.44-2.31-1.31-3.19A4.34 4.34 0 0 0 9.5 5c-1.25 0-2.31.44-3.19 1.31A4.34 4.34 0 0 0 5 9.5c0 1.25.44 2.31 1.31 3.19A4.34 4.34 0 0 0 9.5 14Z"/>
        </svg>
        <input ref={searchInput} aria-label="Search name or group" placeholder="Search name, number or @username" value={query}
          onChange={event => setQuery(event.target.value)}/>
        {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); searchInput.current?.focus() }}><X size={18}/></button>}
      </div>
    </div>
    <div className={styles.list}>
      {matches.map((item, index) => <div key={item.key}>
        {(index === 0 || !item.recent && matches[index - 1]?.recent) &&
          <p className={styles.heading}>{item.recent ? 'Recent chats' : 'Contacts'}</p>}
        <label className={styles.row}>
          <input type="checkbox" checked={selected.includes(item.key)} disabled={busy} onChange={() => toggle(item.key)}/>
          <span className={styles.check} aria-hidden="true">{selected.includes(item.key) && <Check size={15}/>}</span>
          <ChatAvatar person={item} group={item.group} list/>
          <span className={styles.label}><span>{item.name}</span><small>{item.subtitle}</small></span>
        </label>
      </div>)}
      {!matches.length && <p className={styles.empty}>No chats found</p>}
    </div>
    {!!chosen.length && <footer className={styles.footer}>
      <div className={styles.caption}>
        <textarea ref={captionInput} aria-label="Add a message" placeholder="Add a message" value={message} maxLength={10000}
          rows={1} disabled={busy} onChange={event => setMessage(event.target.value)}/>
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.actions}>
        <span title={chosen.map(item => item.name).join(', ')}>{chosen.map(item => item.name).join(', ')}</span>
        <button type="button" aria-label="Forward files" disabled={busy} onClick={() => onForward(chosen, message)}>
          <Send size={23} fill="currentColor"/>
        </button>
      </div>
    </footer>}
  </dialog>
}
