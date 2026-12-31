'use client'

import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Info, MessageSquare, MoreVertical, Phone, PhoneCall, Search, Video, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { ChatAvatar } from './ChatAvatar'
import { CallHistoryIcon } from './GoChatCallHistory'

export type GoChatHistoryEntry = {
  id: string; conversationId: string; callerId: string; mediaType: 'voice' | 'video';
  name: string; avatar: string | null; kind: 'direct' | 'group'; direction: 'incoming' | 'outgoing';
  outcome: 'completed' | 'missed' | 'declined' | 'cancelled' | 'disconnected';
  createdAt: string; startedAt: string | null; endedAt: string | null; durationSeconds: number | null
  participants?: { id: string; name: string; avatar: string | null; joined: boolean; creator: boolean }[]
  related?: GoChatHistoryEntry[]
}

const filters = [ ['all', 'All'], ['voice', 'Voice'], ['video', 'Video'], ['missed', 'Missed'] ] as const
type Filter = typeof filters[number][0]

function historyTime(value: string) {
  const date = new Date(value)
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const day = date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  return day === today ? date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toLowerCase().replace(/[\u00a0\u202f]/g, ' ')
    : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' })
}

function historyLabel(entry: GoChatHistoryEntry) {
  return entry.outcome === 'completed' ? (entry.direction === 'incoming' ? 'Incoming' : 'Outgoing')
    : entry.outcome.charAt(0).toUpperCase() + entry.outcome.slice(1)
}

export function GoChatCallsList({ selected, onSelect, onNewCall, navigation }: { selected: string | null; onSelect: (entry: GoChatHistoryEntry) => void; onNewCall: () => void; navigation: ReactNode }) {
  const client = useMemo(() => createClient(), [])
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [entries, setEntries] = useState<GoChatHistoryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [offset, setOffset] = useState(0)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const runs = useMemo(() => entries.reduce<GoChatHistoryEntry[][]>((groups, entry) => {
    const last = groups[groups.length - 1]
    const first = last?.[0]
    const day = (value: string) => new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    if (first && first.conversationId === entry.conversationId && first.mediaType === entry.mediaType &&
      first.direction === entry.direction && first.outcome === entry.outcome && day(first.createdAt) === day(entry.createdAt)) last.push(entry)
    else groups.push([entry])
    return groups
  }, []), [entries])
  useEffect(() => { setOffset(0) }, [filter, search])
  useEffect(() => {
    let live = true
    setLoading(true); setError(false)
    const timer = window.setTimeout(() => {
      void Promise.resolve(client.rpc('chat_call_history', { p_filter: filter, p_search: search.trim(), p_offset: offset })).then(result => {
        if (!live) return
        if (result.error) { setError(true); return }
        const rows = (result.data ?? []) as GoChatHistoryEntry[]
        setEntries(current => offset ? [...current, ...rows.slice(0, 50)] : rows.slice(0, 50))
        setMore(rows.length > 50)
      }).catch(() => { if (live) setError(true) }).finally(() => { if (live) setLoading(false) })
    }, search ? 250 : 0)
    return () => { live = false; window.clearTimeout(timer) }
  }, [client, filter, search, offset, retry])
  return <>
    <div className="shrink-0 border-b border-[#e5e8e0] px-[14px] pb-[10px] pt-3">
      <div className="flex items-center gap-2"><div className="relative min-w-0 flex-1"><Search aria-hidden="true" className="crm-toolbar-search-icon pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/>
        <input type="search" aria-label="Search calls" placeholder="Search calls" value={search} onChange={event => { setSearch(event.target.value); setOffset(0) }} className="form-field search-input-with-icon crm-toolbar-search gochat-search-field h-9 w-full !text-[13px]"/>
      </div><button type="button" onClick={onNewCall} aria-label="New call" title="New call" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#d6dad0] bg-[#fdfdfa] text-[#15201c] hover:bg-[#f2f4ee]"><PhoneCall size={16}/></button></div>
      {navigation}
      <div className="mt-2 flex gap-1.5 overflow-x-auto" aria-label="Call filters">{filters.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => { setFilter(key); setOffset(0) }} className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs ${filter === key ? 'border-[#1d4b40] bg-[#1d4b40] text-white' : 'border-[#d6dad0] text-[#47534d]'}`}>{label}</button>)}</div>
    </div>
    <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 py-1">
      {loading && !offset ? <p className="p-5 text-sm text-[#66726c]">Loading calls…</p> : error ? <div className="p-5 text-sm text-[#66726c]">Could not load call history. <button className="underline" onClick={() => setRetry(value => value + 1)}>Retry</button></div> : !entries.length ? <p className="p-5 text-sm text-[#66726c]">No calls found.</p> : runs.map(run => { const entry = run[0]; return <button type="button" key={entry.id} onClick={() => onSelect({ ...entry, related: run })} aria-current={selected === entry.id ? 'true' : undefined} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left ${selected === entry.id ? 'bg-[var(--crm-app-bg)]' : 'hover:bg-[#f8f9f6]'}`}>
        <ChatAvatar list group={entry.kind === 'group'} person={{ name: entry.name, avatar: entry.avatar }}/>
        <span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-2"><span className="gochat-list-name truncate">{entry.name}</span><time className="gochat-list-time shrink-0" dateTime={entry.createdAt}>{historyTime(entry.createdAt)}</time></span>
          <span className="gochat-list-preview flex items-center gap-1">{entry.mediaType === 'video' ? <Video size={14}/> : <CallHistoryIcon outgoing={entry.direction === 'outgoing'} missed={entry.outcome === 'missed' || entry.outcome === 'declined'} size={14}/>}<span className={entry.outcome === 'missed' ? 'text-[#d94b4b]' : ''}>{historyLabel(entry)}{run.length > 1 ? ' (' + run.length + ')' : ''}</span></span></span>
      </button> })}
      {!error && more && <button type="button" disabled={loading} onClick={() => setOffset(value => value + 50)} className="mx-auto block px-4 py-3 text-sm text-[#1d4b40]">{loading ? 'Loading…' : 'Load more'}</button>}
    </div>
  </>
}

export function GoChatCallDetails({ entry, onBack, onCall, onMessage, onGroupInfo, onPersonAction, canCall }: {
  entry: GoChatHistoryEntry | null; onBack: () => void; onCall: (media: 'voice' | 'video') => void;
  onMessage: () => void; onGroupInfo: () => void; onPersonAction: (id: string, media: 'message' | 'voice' | 'video') => void; canCall: boolean
}) {
  const [menu, setMenu] = useState<string | null>(null)
  useEffect(() => { setMenu(null) }, [entry?.id])
  const calls = entry?.related ?? (entry ? [entry] : [])
  const participants = entry?.participants ?? []
  const actions = (id: string, media: 'message' | 'voice' | 'video') => { setMenu(null); onPersonAction(id, media) }
  const date = (value: string) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
  const time = (value: string) => new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toLowerCase()
  const duration = (seconds: number) => {
    const minutes = Math.floor(seconds / 60), rest = seconds % 60
    return [minutes ? minutes + (minutes === 1 ? ' minute' : ' minutes') : '', rest || !minutes ? rest + (rest === 1 ? ' second' : ' seconds') : ''].filter(Boolean).join(' ')
  }
  const iconButton = 'flex size-10 items-center justify-center rounded-full text-[#26332d] hover:bg-black/5 focus-visible:outline-2'
  return <section className={'min-w-0 flex-1 overflow-y-auto bg-[var(--crm-app-bg)] p-5 md:p-7 ' + (entry ? 'block' : 'hidden md:block')}>
    {entry ? <>
      <header className="mb-7 flex items-center justify-between">
        <h2 className="text-lg font-medium text-[#15201c]">Call info</h2>
        <button type="button" aria-label="Close call info" onClick={onBack} className={iconButton}><X size={20}/></button>
      </header>
      <div className="rounded-2xl border border-[#d6dad0] bg-[#fdfdfa]">
        <div className="flex flex-wrap items-center gap-3 border-b border-[#d6dad0] p-4">
          <ChatAvatar list group={entry.kind === 'group'} person={{ name: entry.name, avatar: entry.avatar }}/>
          <h3 className="min-w-0 flex-1 truncate text-base font-medium text-[#15201c]">{entry.name}</h3>
          <div className="flex items-center">
            {canCall && <>
              <button type="button" title="Messages" aria-label="Messages" className={iconButton} onClick={onMessage}><MessageSquare size={20}/></button>
              <button type="button" title="Video call" aria-label="Video call" className={iconButton} onClick={() => onCall('video')}><Video size={21}/></button>
              <button type="button" title="Voice call" aria-label="Voice call" className={iconButton} onClick={() => onCall('voice')}><Phone size={20}/></button>
            </>}
            {entry.kind === 'group' && canCall && <button type="button" title="Group info" aria-label="Group info" className={iconButton} onClick={onGroupInfo}><Info size={20}/></button>}
          </div>
        </div>
        <div className="space-y-4 p-5">
          {calls.map((item, index) => <div key={item.id}>
            {(index === 0 || date(item.createdAt) !== date(calls[index - 1].createdAt)) && <p className="mb-3 text-sm text-[#66726c]">{date(item.createdAt)}</p>}
            <div className="flex items-center gap-3">
              {item.mediaType === 'video' ? <Video size={18} className={item.outcome === 'missed' ? 'text-red-600' : 'text-[#26332d]'}/> : <CallHistoryIcon outgoing={item.direction === 'outgoing'} missed={item.outcome === 'missed' || item.outcome === 'declined'} size={18}/>}
              <div className="flex-1"><p className="text-sm text-[#15201c]">{historyLabel(item)} {item.mediaType} call</p><p className="text-sm text-[#66726c]">{time(item.createdAt)}</p></div>
              <span className="text-sm text-[#66726c]">{item.durationSeconds !== null ? duration(item.durationSeconds) : 'Unanswered'}</span>
            </div>
          </div>)}
          {entry.kind === 'group' && [true, false].map(joined => {
            const people = participants.filter(p => p.joined === joined)
            if (!people.length) return null
            return <section key={String(joined)} className="space-y-2">
              <div className="flex justify-between text-sm text-[#66726c]"><span>{joined ? 'Joined' : "Didn't join"}</span><span>{people.length} {people.length === 1 ? 'person' : 'people'}</span></div>
              {people.map(person => <div key={person.id} className="relative flex items-center gap-3 py-1">
                <ChatAvatar person={{ name: person.name, avatar: person.avatar }}/>
                <div className="flex-1 text-sm text-[#15201c]">{person.name}{person.creator && <p className="text-xs text-[#66726c]">Creator</p>}</div>
                <button type="button" aria-label={'More options for ' + person.name} aria-expanded={menu === person.id} className={iconButton} onClick={() => setMenu(menu === person.id ? null : person.id)}><MoreVertical size={19}/></button>
                {menu === person.id && <div className="absolute right-2 top-12 z-20 w-44 rounded-xl border border-[#d6dad0] bg-white p-2 shadow-lg">
                  {(['message', 'video', 'voice'] as const).map(action => <button type="button" key={action} onClick={() => actions(person.id, action)} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-black/5">
                    {action === 'message' ? <MessageSquare size={16}/> : action === 'video' ? <Video size={16}/> : <Phone size={16}/>}
                    {action === 'message' ? 'Message' : action === 'video' ? 'Video call' : 'Voice call'}
                  </button>)}
                </div>}
              </div>)}
            </section>
          })}
        </div>
      </div>
    </> : <div className="mx-auto mt-[20vh] max-w-sm rounded-2xl border border-[#d6dad0] bg-[#fdfdfa] px-8 py-7 text-center"><Phone className="mx-auto mb-3 text-[#1d4b40]" size={28}/><h2 className="text-lg font-medium text-[#15201c]">Voice and video calling</h2><p className="mt-1 text-sm text-[#66726c]">Select a call to see its details.</p></div>}
  </section>
}
