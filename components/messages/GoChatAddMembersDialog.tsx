'use client'
import { TbSearch } from 'react-icons/tb'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, X } from 'lucide-react'
import { ChatAvatar } from './ChatAvatar'
import { goChatReferenceFont } from './gochat-reference-font'
import type { Person } from './MessagesView'
import { ROLE_LABELS } from '@/lib/constants'
import type { AppRole } from '@/types/database'

type HistoryChoice = -1 | 25 | 50 | 100
type HistoryCount = 0 | HistoryChoice

export function GoChatShareHistoryDialog({ available, onClose, onShare, confirmLabel = 'Done' }: {
  available: number
  onClose: () => void
  onShare: (count: number | null) => Promise<string | null>
  confirmLabel?: 'Done' | 'Share'
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [choice, setChoice] = useState<number | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    return () => element.close()
  }, [])
  async function submit() {
    setPending(true)
    setError(null)
    try {
      const message = await onShare(choice)
      if (message) setError(message)
      else onClose()
    } catch { setError('Unable to share message history. Please try again.') }
    finally { setPending(false) }
  }
  return <dialog ref={dialog} className={`${goChatReferenceFont.className} gochat-history-dialog`}
    aria-labelledby="gochat-share-history-title"
    onCancel={event => { event.preventDefault(); if (!pending) onClose() }}>
    <header><button type="button" aria-label="Back" disabled={pending} onClick={onClose}><ArrowLeft size={24}/></button>
      <h2 id="gochat-share-history-title">Send messages</h2></header>
    <fieldset><legend className="sr-only">Number of recent messages</legend>
      {([null, 100, 50, 25] as (number | null)[]).map(value =>
        <label key={value ?? 'all'}><input type="radio" name="share-history-count" checked={choice === value}
          onChange={() => setChoice(value)}/><span>{value === null ? 'Last 15 days (all)' : `Last ${value} messages`}</span></label>)}
    </fieldset>
    <p>Numbered options include messages from the last 14 days. All available pinned messages will be included.</p>
    {error && <p role="alert">{error}</p>}
    <footer><button type="button" className="gochat-pin-cancel" disabled={pending} onClick={onClose}>Cancel</button>
      <button type="button" className="gochat-pin-confirm" disabled={pending} onClick={() => void submit()}>{pending ? 'Sending…' : confirmLabel}</button></footer>
  </dialog>
}

function DiscardMembersDialog({ onCancel, onDiscard }: { onCancel: () => void; onDiscard: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    cancel.current?.focus()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} className={`${goChatReferenceFont.className} gochat-discard-members-dialog`}
    aria-labelledby="gochat-discard-members-title" aria-describedby="gochat-discard-members-description"
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onCancel() }}
    onClick={event => {
      event.stopPropagation()
      if (event.target !== event.currentTarget) return
      const rect = event.currentTarget.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onCancel()
    }}>
    <h2 id="gochat-discard-members-title">Discard change?</h2>
    <p id="gochat-discard-members-description">Your changes won&apos;t be saved if you leave before adding members.</p>
    <button type="button" className="gochat-discard-members-confirm" onClick={onDiscard}>Discard</button>
    <button ref={cancel} type="button" className="gochat-discard-members-cancel" onClick={onCancel}>Cancel</button>
  </dialog>
}

function HistoryDialog({ count, onClose, onDone }: {
  count: HistoryCount
  onClose: () => void
  onDone: (count: HistoryChoice) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [choice, setChoice] = useState<HistoryChoice>(count || -1)
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} className={`${goChatReferenceFont.className} gochat-history-dialog`}
    aria-labelledby="gochat-history-title" onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose() }}
    onClick={event => {
      if (event.target !== event.currentTarget) return
      const rect = event.currentTarget.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose()
    }}>
    <header><button type="button" aria-label="Back" onClick={onClose}><ArrowLeft size={24}/></button>
      <h2 id="gochat-history-title">Send messages</h2></header>
    <fieldset>
      <legend className="sr-only">Number of recent messages</legend>
      {([-1, 100, 50, 25] as const).map(value => <label key={value}>
        <input type="radio" name="history-count" checked={choice === value} onChange={() => setChoice(value)}/>
        <span>{value === -1 ? 'Last 15 days (all)' : `Last ${value} messages`}</span>
      </label>)}
    </fieldset>
    <p>Numbered options include messages from the last 14 days. All available pinned messages will be included.</p>
    <footer><button type="button" className="gochat-pin-cancel" onClick={onClose}>Cancel</button>
      <button type="button" className="gochat-pin-confirm" onClick={() => onDone(choice)}>Done</button></footer>
  </dialog>
}

export function GoChatAddMembersDialog({ candidates, recentIds, loading, loadError, onClose, onAdd }: {
  candidates: Person[]
  recentIds: string[]
  loading: boolean
  loadError: string | null
  onClose: () => void
  onAdd: (ids: string[], count: HistoryCount) => Promise<string | null>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [historyEnabled, setHistoryEnabled] = useState(false)
  const [history, setHistory] = useState<HistoryChoice>(-1)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    element.focus()
    return () => element.close()
  }, [])
  useEffect(() => {
    function warnOnUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnOnUnload)
    return () => window.removeEventListener('beforeunload', warnOnUnload)
  }, [])
  const byId = useMemo(() => new Map(candidates.map(person => [person.id, person])), [candidates])
  const filtered = candidates.filter(person => person.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const recent = new Map(recentIds.map((id, index) => [id, index]))
  const ordered = query.trim() ? filtered : [
    ...filtered.filter(person => recent.has(person.id)).sort((a, b) => recent.get(a.id)! - recent.get(b.id)!),
    ...filtered.filter(person => !recent.has(person.id))
  ]
  function toggle(id: string) {
    setSelected(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])
  }
  function requestClose() {
    if (pending) return
    if (selected.length) setDiscardOpen(true)
    else onClose()
  }
  async function submit() {
    if (!selected.length || pending) return
    setPending(true)
    setError(null)
    try {
      const message = await onAdd(selected, historyEnabled ? history : 0)
      if (message) setError(message)
      else onClose()
    } catch {
      setError('Unable to add members. Please try again.')
    } finally { setPending(false) }
  }
  return <dialog ref={dialog} tabIndex={-1} className={`${goChatReferenceFont.className} gochat-add-members-dialog`}
    aria-labelledby="gochat-add-members-title"
    onCancel={event => { event.preventDefault(); requestClose() }}
    onClick={event => { if (event.target === event.currentTarget) requestClose() }}>
    <header><button type="button" aria-label="Close" onClick={requestClose} disabled={pending}><X size={24}/></button>
      <h2 id="gochat-add-members-title">Add member</h2></header>
    <div className="gochat-add-search">
      <TbSearch aria-hidden="true" className="gochat-add-search-icon" size={20}/>
      <input ref={search} aria-label="Search members by name" placeholder="Search name" value={query}
        onChange={event => setQuery(event.target.value)}/>
      {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); search.current?.focus() }}><X size={16}/></button>}
    </div>
    {!!selected.length && <div className="gochat-selected-members">
      {selected.map(id => {
        const person = byId.get(id)
        return person && <div className="gochat-selected-member" key={id}>
          <ChatAvatar person={person}/><span>{person.name}</span>
          <button type="button" disabled={pending} aria-label={`Remove ${person.name}`} onClick={() => toggle(id)}><X size={24}/></button>
        </div>
      })}
    </div>}
    <div className="gochat-add-members-list">
      {loading ? <p>Loading members…</p> : loadError ? <p role="alert">{loadError}</p> :
        !filtered.length ? <p>{query ? 'No matching members' : 'No available members'}</p> :
          ordered.map((person, index) => <div key={person.id}>
            {!query.trim() && (index === 0 || !recent.has(person.id) && recent.has(ordered[index - 1]?.id)) &&
              <p className="gochat-contact-heading">{recent.has(person.id) ? 'Frequently contacted' : 'Contacts'}</p>}
            <label className="gochat-add-member-row">
            <input type="checkbox" checked={selected.includes(person.id)} onChange={() => toggle(person.id)} disabled={pending}/>
            <span className="gochat-member-check" aria-hidden="true">{selected.includes(person.id) && <Check size={15}/>}</span>
            <ChatAvatar person={person} list/>
            <span className="gochat-member-label"><span>{person.name}</span>
              <small>{ROLE_LABELS[person.role as AppRole] ?? person.role}</small></span>
            </label>
          </div>)}
    </div>
    {!!selected.length && <footer className="gochat-add-members-footer">
      <div className="gochat-history-setting">
        <p><strong>Message history:</strong> Send{' '}
          <button type="button" className="gochat-history-link" onClick={() => setHistoryOpen(true)} disabled={pending}>recent messages</button>{' '}
          to the selected members.</p>
        <button type="button" role="switch" aria-label="Send recent messages" aria-checked={historyEnabled}
          className="gochat-history-switch" disabled={pending}
          onClick={() => setHistoryEnabled(current => !current)}><span/></button>
      </div>
      {(error || loadError) && <p role="alert" className="gochat-add-error">{error || loadError}</p>}
      <button type="button" className="gochat-add-submit" disabled={!selected.length || pending || loading || !!loadError}
        onClick={() => void submit()}>{pending ? 'Adding…' : 'Add members'}</button>
      <p className="gochat-add-note">Only group admins can add members.</p>
    </footer>}
    {historyOpen && <HistoryDialog count={history} onClose={() => setHistoryOpen(false)}
      onDone={count => { setHistory(count); setHistoryEnabled(true); setHistoryOpen(false) }}/>}
    {discardOpen && <DiscardMembersDialog onCancel={() => setDiscardOpen(false)} onDiscard={onClose}/>}
  </dialog>
}
