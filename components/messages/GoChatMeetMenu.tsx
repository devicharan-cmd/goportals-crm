'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { TbVideo } from 'react-icons/tb'
import { CalendarDays, Link, Video, X } from 'lucide-react'

export async function meetRequest(body: Record<string, unknown>) {
  const response = await fetch('/api/gochat/meet', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const data = await response.json() as { url?: string; callId?: string; error?: string }
  if (!response.ok) throw new Error(data.error || 'Google Meet is unavailable.')
  return data
}

export function GoChatMeetMenu({ onStart, disabled, conversationId, members }: {
  onStart: () => void; disabled?: boolean; conversationId: string; members: { id: string; name: string }[]
}) {
  const [open, setOpen] = useState(false)
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const root = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ top: 0, right: 0 })
  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node) && !menu.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', escape) }
  }, [open])
  return <div ref={root} className="relative">
    <button type="button" disabled={disabled} aria-label="Video call options" aria-expanded={open}
      onClick={() => { const rect = root.current?.getBoundingClientRect(); if (rect) setPosition({ top: rect.bottom + 8, right: Math.max(8, window.innerWidth - rect.right) }); setOpen(value => !value); setError('') }} className="gochat-header-action flex items-center justify-center text-[#34443e] focus-visible:outline-2">
      <TbVideo aria-hidden="true" size={24} strokeWidth={1.5}/>
    </button>
    {open && createPortal(<div ref={menu} style={position} className="fixed z-[150] w-64 rounded-xl border border-[#d6dad0] bg-[#fdfdfa] p-1 text-[#15201c] shadow-xl">
      <button disabled={busy} className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm hover:bg-black/5" onClick={() => {
        setOpen(false); setChoosing(true); setError(''); setSelected(members.slice(0, 31).map(member => member.id))
      }}><Link size={19}/>Create a link for later</button>
      <button className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm hover:bg-black/5" onClick={() => { setOpen(false); onStart() }}><Video size={19}/>Start an instant meeting</button>
      <a className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:bg-black/5" href="https://calendar.google.com/calendar/u/0/r/eventedit?vcon=meet" target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}><CalendarDays size={19}/>Schedule in Google Calendar</a>
      {error && <p role="alert" className="px-3 py-2 text-sm text-red-700">{error}</p>}
    </div>, document.body)}
    {choosing && createPortal(<div role="dialog" aria-label="Meeting members" className="fixed inset-0 z-[160] flex items-center justify-center bg-black/35 p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#fdfdfa] p-6 text-[#15201c] shadow-xl">
        <div className="flex justify-between"><h2 className="text-lg font-medium">Choose meeting members</h2><button aria-label="Close" onClick={() => setChoosing(false)}><X size={20}/></button></div>
        <div className="mt-3 max-h-60 overflow-y-auto">{members.map(member => <label key={member.id} className="flex items-center gap-3 py-2">
          <input type="checkbox" checked={selected.includes(member.id)} onChange={event => setSelected(current => event.target.checked ? [...current, member.id].slice(0, 31) : current.filter(id => id !== member.id))}/>{member.name}
        </label>)}</div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button disabled={busy} className="mt-4 rounded-full bg-[#1d4b40] px-4 py-2 text-white" onClick={async () => {
          setBusy(true); setError('')
          try { const result = await meetRequest({ action: 'link', conversationId, invitees: selected }); setLink(result.url ?? ''); setChoosing(false) }
          catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not create link.') }
          finally { setBusy(false) }
        }}>Create link</button>
      </div>
    </div>, document.body)}
    {link && createPortal(<div role="dialog" aria-label="Meeting link" className="fixed inset-0 z-[160] flex items-center justify-center bg-black/35 p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#fdfdfa] p-6 text-[#15201c] shadow-xl">
        <div className="flex items-center justify-between"><h2 className="text-lg font-medium">Your meeting link</h2><button aria-label="Close" onClick={() => setLink('')}><X size={20}/></button></div>
        <a href={link} target="_blank" rel="noopener noreferrer" className="mt-4 block break-all text-[#006b80] underline">{link}</a>
        <button className="mt-4 rounded-full bg-[#1d4b40] px-4 py-2 text-white" onClick={() => void navigator.clipboard.writeText(link).catch(() => setError('Could not copy the link.'))}>Copy link</button>
      </div>
    </div>, document.body)}
  </div>
}
