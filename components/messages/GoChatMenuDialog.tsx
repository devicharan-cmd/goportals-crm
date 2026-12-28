'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import type { Message } from './MessagesView'

export function GoChatMenuDialog({ mode, onClose, onSearch, onJump, onTheme }: {
  mode: 'search' | 'theme'
  onClose: () => void
  onSearch: (query: string) => Promise<Message[]>
  onJump: (message: Message) => void
  onTheme: (color: string) => void
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Message[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-label={mode} className="max-h-[75vh] w-full max-w-sm overflow-y-auto rounded-xl bg-[#fdfdfa] p-5 shadow-lg" onClick={event => event.stopPropagation()}>
      <header className="mb-4 flex items-center justify-between"><h2 className="font-semibold">{mode === 'search' ? 'Search chat' : 'Chat theme'}</h2><button type="button" aria-label="Close" onClick={onClose}><X size={19}/></button></header>
      {mode === 'search' && <><form className="flex gap-2" onSubmit={async event => {
        event.preventDefault(); if (!query.trim()) return
        setBusy(true); setError('')
        try { setResults(await onSearch(query.trim())) } catch { setError('Could not search this chat. Please try again.') } finally { setBusy(false) }
      }}><input autoFocus className="form-field min-w-0 flex-1" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search messages"/><button disabled={busy} className="rounded-lg bg-[#1d4b40] px-3 text-white">Search</button></form>
        {error && <p role="alert">{error}</p>}{results && <div className="mt-3">{results.length ? results.map(message => <button key={message.id} type="button" className="block w-full border-b border-black/10 p-2 text-left text-sm" onClick={() => onJump(message)}>{message.body} <small>{new Date(message.createdAt).toLocaleDateString()}</small></button>) : <p>No matches.</p>}</div>}</>}
      {mode === 'theme' && <div className="grid grid-cols-4 gap-3">{[['Default',''],['Mint','#e1efe5'],['Sand','#f4eadc'],['Sky','#e0edf6'],['Rose','#f5e1e6'],['Slate','#e3e6ea'],['Lavender','#ebe5f5'],['Cream','#f7f1d8']].map(([name, color]) => <button key={name} type="button" onClick={() => onTheme(color)} className="text-xs"><span className="mb-1 block h-10 rounded-lg border border-black/10" style={{ backgroundColor: color || '#f3f3ef' }}/>{name}</button>)}</div>}
    </section>
  </div>
}
