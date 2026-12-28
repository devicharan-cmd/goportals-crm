'use client'
import { TbSearch } from 'react-icons/tb'

import { useEffect, useRef, useState } from 'react'
import { Check, Send, X } from 'lucide-react'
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

export function GoChatFileForwardPicker({ recipients, caption, messageCount = 1, busy, error, onClose, onForward }: {
  recipients: FileForwardRecipient[]
  caption: string
  messageCount?: number
  busy: boolean
  error: string | null
  onClose: () => void
  onForward: (recipients: FileForwardRecipient[], caption: string) => void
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
      <h2 id="gochat-file-forward-title">Forward {messageCount === 1 ? 'message' : 'messages'} to</h2>
    </header>
    <div className={styles.searchArea}>
      <div className={styles.search}>
        <TbSearch aria-hidden="true" size={20}/>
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
      {messageCount === 1 && <div className={styles.caption}>
        <textarea ref={captionInput} aria-label="Add a message" placeholder="Add a message" value={message} maxLength={10000}
          rows={1} disabled={busy} onChange={event => setMessage(event.target.value)}/>
      </div>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.actions}>
        <span title={chosen.map(item => item.name).join(', ')}>{chosen.map(item => item.name).join(', ')}</span>
        <button type="button" aria-label="Forward messages" disabled={busy} onClick={() => onForward(chosen, message)}
          className="gochat-composer-send shrink-0 rounded-full bg-[#1d4b40] p-2.5 text-white disabled:opacity-40">
          <Send size={18}/>
        </button>
      </div>
    </footer>}
  </dialog>
}
