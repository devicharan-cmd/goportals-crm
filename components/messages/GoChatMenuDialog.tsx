'use client'

import { useEffect, useState } from 'react'
import { ArrowLeft, Search, X } from 'lucide-react'
import type { Message } from './MessagesView'

export function GoChatMenuDialog({ mode, sidebar = false, onClose, onSearch, onJump, onTheme }: {
  mode: 'search' | 'theme'
  sidebar?: boolean
  onClose: () => void
  onSearch: (query: string) => Promise<Message[]>
  onJump: (message: Message) => void
  onTheme: (color: string) => void
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Message[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [onClose])
  return <div className={sidebar ? 'gochat-contact-search gochat-info-sidebar gochat-reference-font absolute inset-y-0 right-0 z-10 w-full overflow-y-auto md:relative min-[768px]:w-[303px] min-[768px]:flex-[0_0_303px]' : 'fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4'} onClick={sidebar ? undefined : onClose}>
    <section role={sidebar ? 'region' : 'dialog'} aria-modal={sidebar ? undefined : true} aria-label={mode === 'search' ? 'Search chat' : 'Chat theme'} className={sidebar ? '' : 'max-h-[75vh] w-full max-w-sm overflow-y-auto rounded-xl bg-[#fdfdfa] p-5 shadow-lg'} onClick={event => event.stopPropagation()}>
      <header className="mb-4 flex items-center justify-between"><h2 className="font-semibold">{mode === 'search' ? 'Search chat' : 'Chat theme'}</h2><button type="button" aria-label={sidebar ? 'Close search' : 'Close'} onClick={onClose}>{sidebar ? <ArrowLeft size={24}/> : <X size={19}/>}</button></header>
      {mode === 'search' && <><form className="flex gap-2" onSubmit={async event => {
        event.preventDefault(); if (!query.trim()) return
        setBusy(true); setError('')
        try { setResults(await onSearch(query.trim())) } catch { setError('Could not search this chat. Please try again.') } finally { setBusy(false) }
      }}><input autoFocus className="form-field min-w-0 flex-1" value={query} onChange={event => { setQuery(event.target.value); setResults(null); setError('') }} placeholder="Search messages"/><button disabled={busy || !query.trim()} aria-label="Search" className="rounded-lg bg-[#1d4b40] px-3 text-white">{sidebar ? <Search size={20}/> : 'Search'}</button></form>
        {error && <p role="alert">{error}</p>}{results && <div className="mt-3">{results.length ? results.map(message => <button key={message.id} type="button" className="block w-full border-b border-black/10 p-2 text-left text-sm" onClick={() => onJump(message)}>{message.body} <small>{new Date(message.createdAt).toLocaleDateString()}</small></button>) : <p>No matches.</p>}</div>}</>}
      {mode === 'theme' && <div className="grid grid-cols-4 gap-3">{[['Default',''],['Mint','#e1efe5'],['Sand','#f4eadc'],['Sky','#e0edf6'],['Rose','#f5e1e6'],['Slate','#e3e6ea'],['Lavender','#ebe5f5'],['Cream','#f7f1d8']].map(([name, color]) => <button key={name} type="button" onClick={() => onTheme(color)} className="text-xs"><span className="mb-1 block h-10 rounded-lg border border-black/10" style={{ backgroundColor: color || '#f3f3ef' }}/>{name}</button>)}</div>}
    </section>
  </div>
}
