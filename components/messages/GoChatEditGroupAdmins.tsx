'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Search, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { ChatAvatar } from './ChatAvatar'
import { goChatReferenceFont } from './gochat-reference-font'
import type { Person } from './MessagesView'

export function GoChatEditGroupAdmins({ conversationId, members, meId, onClose, onChanged }: {
  conversationId: string
  members: Person[]
  meId: string
  onClose: () => void
  onChanged: () => Promise<void>
}) {
  const client = useMemo(() => createClient(), [])
  const dialog = useRef<HTMLDialogElement>(null)
  const [baseline, setBaseline] = useState(() => new Set(members.filter(member => member.admin).map(member => member.id)))
  const [selected, setSelected] = useState(() => new Set(baseline))
  const [query, setQuery] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  const name = (member: Person) => member.id === meId ? 'You' : member.name
  const visible = members.filter(member => name(member).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  function toggle(id: string) {
    if (id === meId || pending) return
    setSelected(current => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  async function confirm() {
    if (pending || !members.some(member => member.id === meId && member.admin)) return
    setPending(true)
    setError('')
    const applied = new Set(baseline)
    let changed = false
    try {
      for (const member of members) {
        if (member.id === meId || baseline.has(member.id) === selected.has(member.id)) continue
        const action = selected.has(member.id) ? 'promote' : 'demote'
        const result = await client.rpc('chat_manage_member', {
          p_conversation_id: conversationId, p_member_id: member.id, p_action: action,
        })
        if (result.error) throw new Error(result.error.message)
        if (action === 'promote') applied.add(member.id)
        else applied.delete(member.id)
        changed = true
      }
      if (changed) await onChanged()
      onClose()
    } catch (failure) {
      setBaseline(applied)
      if (changed) {
        try { await onChanged() } catch { /* The saved changes remain reflected in the editor. */ }
      }
      setError(failure instanceof Error ? failure.message : 'Unable to update group admins.')
    } finally { setPending(false) }
  }
  return createPortal(<dialog ref={dialog} className={`gochat-edit-admins-dialog ${goChatReferenceFont.className}`}
    aria-labelledby="gochat-edit-admins-title" onCancel={event => { event.preventDefault(); if (!pending) onClose() }}>
    <header><button type="button" aria-label="Close" disabled={pending} onClick={onClose}><X size={24}/></button>
      <h2 id="gochat-edit-admins-title">Edit group admins</h2></header>
    <label className="gochat-edit-admins-search"><Search size={20}/><input value={query}
      onChange={event => setQuery(event.target.value)} placeholder="Search name" aria-label="Search name"/></label>
    <div className="gochat-edit-admins-selected">
      {[...members].filter(member => selected.has(member.id)).map(member => <button key={member.id} type="button"
        disabled={member.id === meId || pending} onClick={() => toggle(member.id)} aria-label={`Deselect ${name(member)}`}>
        {name(member)} {member.id !== meId && <X size={14}/>}</button>)}
    </div>
    <h3 className="gochat-edit-admins-list-heading">Contacts</h3>
    <div className="gochat-edit-admins-list">
      {visible.map(member => <label key={member.id}>
        <input type="checkbox" checked={selected.has(member.id)} disabled={member.id === meId || pending}
          onChange={() => toggle(member.id)}/>
        <ChatAvatar person={member}/><span>{name(member)}</span>
      </label>)}
      {!visible.length && <p>No matching members</p>}
    </div>
    {error && <p role="alert" className="gochat-edit-admins-error">{error}</p>}
    <footer><button type="button" aria-label="Confirm" disabled={pending} onClick={() => void confirm()}><Check size={24}/></button></footer>
  </dialog>, document.body)
}
