'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Check, MessageSquareText, UsersRound, X } from 'lucide-react'
import { GoChatMemberIcon } from './GoChatMemberIcon'
import { createClient } from '@/lib/supabase/client'
import { ChatAvatar } from './ChatAvatar'
import { GoChatProfilePhoto } from './GoChatProfilePhoto'
import type { Person } from './MessagesView'
import { GoChatShareHistoryDialog } from './GoChatAddMembersDialog'
import { GoChatSharedContent } from './GoChatSharedContent'

export type GoChatManagedMember = Person & {
  joinedAt: string
  addedBy: string | null
  addedByName: string | null
  commonGroups: { id: string; title: string }[]
  historyNoticeId: string | null
  historyAvailable: number | null
}
type Member = GoChatManagedMember
type Change = { id: string; body: string; created_at: string; actor_name: string | null }
type Action = 'promote' | 'demote' | 'remove'
type Confirmation = { action: Action; members: Member[] }
type SortColumn = 'name' | 'role' | 'groups' | 'joined' | 'adder'

const actionLabels: Record<Action, string> = {
  promote: 'Make admin', demote: 'Dismiss as admin', remove: 'Remove from group'
}
function SortArrow({ ascending = false }: { ascending?: boolean }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"
    style={ascending ? { transform: 'rotate(180deg)' } : undefined}>
    <path d="m11.47 14.47-3.62-3.62a.47.47 0 0 1-.15-.35.5.5 0 0 1 .14-.35c.09-.1.21-.15.36-.15h7.6c.15 0 .27.05.36.15.1.1.14.22.14.35 0 .03-.05.15-.15.35l-3.62 3.63a.76.76 0 0 1-.25.17.73.73 0 0 1-.28.05c-.1 0-.2-.02-.28-.05a.76.76 0 0 1-.25-.18Z"/>
  </svg>
}
function dateLabel(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function GoChatManageMembers({ conversationId, title, creatorId, meId, membershipKey, startChanges = false, onClose, onAdd, onChanged, onHistoryShared, onMessage, onContact, onOpenGroup }: {
  conversationId: string
  title: string
  creatorId: string
  meId: string
  membershipKey: string
  startChanges?: boolean
  onClose: () => void
  onAdd: () => void
  onChanged: () => Promise<void>
  onHistoryShared: (noticeId: string) => void
  onMessage: (person: Person) => void
  onContact: (person: GoChatManagedMember) => void
  onOpenGroup: (id: string) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const dialog = useRef<HTMLDialogElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [filter, setFilter] = useState<'all' | 'admins'>('all')
  const [filterOpen, setFilterOpen] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [menu, setMenu] = useState<string | null>(null)
  const [screen, setScreen] = useState<'members' | 'changes'>(startChanges ? 'changes' : 'members')
  const [commonMember, setCommonMember] = useState<string | null>(null)
  const [sort, setSort] = useState<{ column: SortColumn; ascending: boolean } | null>(null)
  const [historyMember, setHistoryMember] = useState<Member | null>(null)
  const [notice, setNotice] = useState('')
  const [menuPosition, setMenuPosition] = useState<{ top: number; right: number } | null>(null)
  const [commonPosition, setCommonPosition] = useState<{ top: number; left: number } | null>(null)
  const [changes, setChanges] = useState<Change[]>([])
  const [moreChanges, setMoreChanges] = useState(false)
  const [changesLoading, setChangesLoading] = useState(false)
  const [confirm, setConfirm] = useState<Confirmation | null>(null)
  const [pending, setPending] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    return () => element.close()
  }, [])
  useEffect(() => { if (searchOpen) searchInput.current?.focus() }, [searchOpen])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3500)
    return () => window.clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (!(event.target instanceof Element)) return
      if (!event.target.closest('.gochat-manage-menu-wrap')) { setMenu(null); setFilterOpen(false) }
      if (!event.target.closest('.gochat-manage-common-wrap')) setCommonMember(null)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [])
  useEffect(() => {
    let live = true
    setLoading(true)
    setError('')
    void supabase.rpc('chat_manage_members_view', { p_conversation_id: conversationId }).then(({ data, error: failure }) => {
      if (!live) return
      if (failure || !Array.isArray(data)) setError(failure?.message || 'Unable to load group members.')
      else setMembers(data as Member[])
      setLoading(false)
    }, () => { if (live) { setError('Unable to load group members.'); setLoading(false) } })
    return () => { live = false }
  }, [supabase, conversationId, membershipKey, revision])

  const isAdmin = !!members.find(member => member.id === meId)?.admin
  function commonGroups(member: Member) {
    if (member.id === meId) return []
    return member.commonGroups.filter(group => group.id !== conversationId)
  }
  function allowed(member: Member, action: Action) {
    if (!isAdmin || member.id === meId) return false
    if (action === 'remove') return true
    return action === 'promote' ? !member.admin : !!member.admin
  }
  const visible = members.filter(member => (filter === 'all' || member.admin)
    && member.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  if (sort) {
    const value = (member: Member): string | number => {
      switch (sort.column) {
        case 'name': return member.name
        case 'role': return member.admin ? 1 : 0
        case 'groups': return commonGroups(member).length
        case 'joined': return Date.parse(member.joinedAt) || 0
        case 'adder': return member.addedByName ?? ''
      }
    }
    visible.sort((a, b) => {
      const av = value(a), bv = value(b)
      const comparison = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv))
      return comparison * (sort.ascending ? 1 : -1) || a.name.localeCompare(b.name)
    })
  }
  // Keep the creator first while they remain a member, including when sorting.
  const creatorIndex = visible.findIndex(member => member.id === creatorId)
  if (creatorIndex > 0) visible.unshift(...visible.splice(creatorIndex, 1))
  function changeSort(column: SortColumn) {
    setSort(current => ({ column, ascending: current?.column === column ? !current.ascending : true }))
    setMenu(null); setCommonMember(null)
  }
  function openHistory(member: Member) {
    setMenu(null)
    setHistoryMember(member)
  }
  function openMenu(id: string, element: HTMLButtonElement) {
    const rect = element.getBoundingClientRect()
    const bounds = dialog.current?.getBoundingClientRect()
    const target = members.find(member => member.id === id)
    const actionCount = target ? (["promote", "demote", "remove"] as Action[]).filter(action => allowed(target, action)).length : 0
    const height = 20 + 40 * (2 + actionCount + (isAdmin && target?.admin ? 1 : 0) + (isAdmin ? 1 : 0))
    setMenuPosition({ right: Math.max(8, window.innerWidth - rect.right),
      top: rect.bottom + height <= (bounds?.bottom ?? window.innerHeight) ? rect.bottom : Math.max(bounds?.top ?? 0, rect.top - height) })
    setMenu(current => current === id ? null : id)
    setCommonMember(null); setFilterOpen(false)
  }
  const selectable = visible.filter(member => (['promote', 'demote', 'remove'] as Action[]).some(action => allowed(member, action)))
  const selectedMembers = members.filter(member => selected.includes(member.id))
  const allSelected = selectable.length > 0 && selectable.every(member => selected.includes(member.id))
  function toggle(id: string) {
    setMenu(null)
    setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
  }
  function toggleAll() {
    setMenu(null)
    setSelected(current => allSelected ? current.filter(id => !selectable.some(member => member.id === id))
      : [...new Set([...current, ...selectable.map(member => member.id)])])
  }
  function requestAction(action: Action, targets: Member[]) {
    setMenu(null)
    if (targets.length && targets.every(member => allowed(member, action))) setConfirm({ action, members: targets })
  }
  async function applyAction() {
    if (!confirm || pending) return
    setPending(true)
    setError('')
    const completed: string[] = []
    try {
      for (const member of confirm.members) {
        const result = await supabase.rpc('chat_manage_member', {
          p_conversation_id: conversationId, p_member_id: member.id, p_action: confirm.action
        })
        if (result.error) throw new Error(result.error.message)
        completed.push(member.id)
      }
      setConfirm(null)
      setSelected([])
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to update members.')
      setConfirm(current => current && { ...current, members: current.members.filter(member => !completed.includes(member.id)) })
      setSelected(current => current.filter(id => !completed.includes(id)))
      if (completed.length === confirm.members.length) setConfirm(null)
    } finally {
      if (completed.length) {
        setRevision(value => value + 1)
        try { await onChanged() } catch { setError('Members updated. Refresh the group to see the latest changes.') }
      }
      setPending(false)
    }
  }
  const loadChanges = useCallback(async (offset: number) => {
    setChangesLoading(true)
    try {
      const result = await supabase.rpc('chat_member_changes', { p_conversation_id: conversationId, p_offset: offset })
      if (result.error) setError(result.error.message)
      else {
        const rows = (result.data ?? []) as Change[]
        setChanges(current => offset ? [...current, ...rows] : rows)
        setMoreChanges(rows.length === 50)
      }
    } catch { setError('Unable to load member changes.') }
    finally { setChangesLoading(false) }
  }, [supabase, conversationId])
  useEffect(() => {
    if (startChanges) void loadChanges(0)
  }, [startChanges, loadChanges])
  function showChanges() {
    setError(''); setScreen('changes'); setMenu(null); setSelected([])
    void loadChanges(0)
  }
  function back() {
    if (startChanges) { onClose(); return }
    setScreen('members'); setError('')
  }
  function close() {
    if (pending) return
    if (screen !== 'members') back()
    else if (commonMember) setCommonMember(null)
    else if (filterOpen) setFilterOpen(false)
    else if (menu) setMenu(null)
    else if (selected.length) setSelected([])
    else if (searchOpen) { setSearchOpen(false); setQuery('') }
    else onClose()
  }
  const adminCount = members.filter(member => member.admin).length
  const bulkActions = (['promote', 'demote', 'remove'] as Action[])
    .map(action => ({ action, targets: selectedMembers.filter(member => allowed(member, action)) }))
    .filter(({ targets }) => targets.length > 0)
  return createPortal(<dialog ref={dialog} className={`gochat-manage-dialog gochat-reference-font ${screen === 'members' ? '' : 'gochat-manage-detail'}`} aria-labelledby="gochat-manage-title"
    onCancel={event => { if (event.target !== event.currentTarget) return; event.preventDefault(); event.stopPropagation(); close() }}
    onClick={event => {
      if (event.target !== event.currentTarget) return
      const rect = event.currentTarget.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close()
    }}>
    <header className="gochat-manage-header">
      {screen !== 'members' && <button type="button" aria-label="Back" onClick={back}><ArrowLeft size={20}/></button>}
      <div className="gochat-manage-heading"><h2 id="gochat-manage-title">
        {screen === 'members' ? 'Manage members' : screen === 'changes' ? 'Member changes' : 'Groups in common'}
      </h2>{screen === 'members' && <p>{`${title} · ${members.length} members · ${adminCount} admin${adminCount === 1 ? '' : 's'}`}</p>}</div>
      {screen === 'members' && <>
        {searchOpen ? <div className="gochat-manage-search">
          <GoChatMemberIcon name="search" size={20}/><input ref={searchInput} value={query} placeholder="Search members" aria-label="Search members"
            onChange={event => { setQuery(event.target.value); setSelected([]) }}/>
          {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); searchInput.current?.focus() }}><X size={18}/></button>}
        </div> : <>
          <button type="button" aria-label="Search members" data-tooltip="Search" onClick={() => { setSearchOpen(true); setFilterOpen(false) }}><GoChatMemberIcon name="search"/></button>
          {isAdmin && <button type="button" aria-label="Add member" data-tooltip="Add member" onClick={onAdd}><GoChatMemberIcon name="add"/></button>}
        </>}
        <div className="gochat-manage-menu-wrap">
          <button type="button" aria-label="Filter members" data-tooltip="Filter members" aria-expanded={filterOpen}
            className={filter === 'admins' ? 'is-active' : ''} onClick={() => { setFilterOpen(value => !value); setMenu(null) }}>
            <GoChatMemberIcon name="filter"/>
          </button>
          {filterOpen && <div className="gochat-manage-popover">
            {(['all', 'admins'] as const).map(value => <button key={value} type="button" onClick={() => {
              setFilter(value); setFilterOpen(false); setSelected([])
            }}><span className="gochat-manage-filter-check">{filter === value && <Check size={18}/>}</span>
              {value === 'all' ? 'All' : 'Admins'}</button>)}
          </div>}
        </div>
      </>}
      {screen === 'members' && (selected.length > 0
        ? <button type="button" className="gochat-manage-cancel" onClick={() => {
          setSearchOpen(false); setQuery(''); setSelected([]); setFilterOpen(false); setMenu(null)
        }}>Cancel</button>
        : <button type="button" aria-label={searchOpen ? 'Close search' : 'Close manage members'} data-tooltip="Close"
          onClick={() => { if (searchOpen) { setSearchOpen(false); setQuery('') } else onClose() }}>
          <GoChatMemberIcon name="close"/></button>)}
    </header>
    {error && <p role="alert" className="gochat-manage-error">{error} <button type="button" onClick={() => {
      setError(''); if (screen === 'changes') void loadChanges(0); else setRevision(value => value + 1)
    }}>Retry</button></p>}
    {screen === 'members' ? <div className="gochat-manage-body" onScroll={() => { setMenu(null); setCommonMember(null) }}>
      {loading ? <p className="gochat-manage-empty">Loading members…</p> : <>
        <div className="gochat-manage-table" role="table" aria-label="Group members">
          <div className="gochat-manage-columns" role="row">
            {(['name', 'role', 'groups', 'joined', 'adder'] as SortColumn[]).map((column, index) => <span key={column}
              role="columnheader" aria-sort={sort?.column === column ? sort.ascending ? 'ascending' : 'descending' : 'none'}>
              {column === 'name' && <input type="checkbox" aria-label="Select all available members" checked={allSelected}
                ref={element => { if (element) element.indeterminate = !allSelected && selectable.some(member => selected.includes(member.id)) }}
                disabled={!selectable.length} onChange={toggleAll}/>}
              <button type="button" onClick={() => changeSort(column)}>
                <span>{['Member', 'Role', 'Groups in common', 'Joined', 'Added by'][index]}</span>
                <span className={sort?.column === column ? undefined : 'gochat-manage-sort-hint'}><SortArrow ascending={sort?.column === column && sort.ascending}/></span>
              </button>
            </span>)}<span/>
          </div>
          {visible.map(member => {
            const actions = (['promote', 'demote', 'remove'] as Action[]).filter(action => allowed(member, action))
            const canSelect = actions.length > 0
            return <div key={member.id} role="row" className={`gochat-manage-row ${selected.includes(member.id) ? 'is-selected' : ''}`}>
              <div className="gochat-manage-person">
                <span className="gochat-manage-check">{canSelect && <input type="checkbox" aria-label={`Select ${member.name}`}
                  checked={selected.includes(member.id)} onChange={() => toggle(member.id)}/>}</span>
                <ChatAvatar person={member}/><span className="gochat-manage-name">{member.id === meId ? 'You' : member.name}</span>
              </div>
              <span>{member.admin ? 'Admin' : 'Member'}</span>
              <span className="gochat-manage-common-wrap">{commonGroups(member).length ? <>
                  <button type="button" className="gochat-manage-common" data-tooltip="Groups in common" aria-label={`${commonGroups(member).length} groups in common`}
                  aria-expanded={commonMember === member.id} onClick={event => {
                    const rect = event.currentTarget.getBoundingClientRect()
                    const bottom = dialog.current?.getBoundingClientRect().bottom ?? window.innerHeight
                    const height = Math.min(240, 44 + commonGroups(member).length * 36)
                    setCommonPosition({ top: rect.bottom + height + 6 <= bottom ? rect.bottom + 6 : Math.max(0, rect.top - height - 6),
                      left: Math.max(0, Math.min(rect.left, window.innerWidth - 270)) })
                    setCommonMember(current => current === member.id ? null : member.id); setMenu(null)
                  }}><GoChatMemberIcon name="group" size={24}/></button>
                {commonMember === member.id && commonPosition && <span className="gochat-manage-common-popover" style={commonPosition}>
                  <span>{commonGroups(member).length} group{commonGroups(member).length === 1 ? '' : 's'} in common</span>
                  {commonGroups(member).map(group => <button key={group.id} type="button" onClick={() => onOpenGroup(group.id)}>
                    <GoChatMemberIcon name="group" size={24}/>{group.title}</button>)}
                </span>}
              </> : '—'}</span>
              <span>{member.id === creatorId ? 'Created group' : dateLabel(member.joinedAt)}</span>
              <span>{member.id === creatorId ? '—' : member.addedByName ?? '—'}</span>
              <div className="gochat-manage-row-actions">
                {member.id !== meId && <button type="button" aria-label={`Message ${member.name}`} data-tooltip="Message" onClick={() => onMessage(member)}><GoChatMemberIcon name="message" size={20}/></button>}
                {actions.includes('promote') && <button type="button" aria-label={`Make ${member.name} admin`} data-tooltip="Make admin"
                  onClick={() => requestAction('promote', [member])}><GoChatMemberIcon name="promote" size={20}/></button>}
                {actions.includes('remove') && <button type="button" aria-label={`Remove ${member.name}`} data-tooltip="Remove"
                  onClick={() => requestAction('remove', [member])}><GoChatMemberIcon name="remove" size={20}/></button>}
                {actions.includes('demote') && <button type="button" aria-label={`Dismiss ${member.name} as admin`} data-tooltip="Dismiss as admin"
                  onClick={() => requestAction('demote', [member])}><GoChatMemberIcon name="dismiss" size={20}/></button>}
                {member.id !== meId && <div className="gochat-manage-menu-wrap">
                  <button type="button" aria-label={`Actions for ${member.name}`} data-tooltip="More options" aria-expanded={menu === member.id}
                    onClick={event => openMenu(member.id, event.currentTarget)}><GoChatMemberIcon name="more" size={20}/></button>
                  {menu === member.id && menuPosition && <div className="gochat-manage-popover gochat-manage-action-menu" style={menuPosition}>
                    <button type="button" onClick={() => { setMenu(null); onMessage(member) }}><GoChatMemberIcon name="message"/>Message</button>
                    {actions.map(action => <button key={action} type="button"
                      onClick={() => requestAction(action, [member])}>
                      {action === 'remove' ? <GoChatMemberIcon name="remove"/> : action === 'promote' ? <GoChatMemberIcon name="promote"/> : <GoChatMemberIcon name="adminMenu"/>}
                      {action === 'promote' ? 'Make group admin' : action === 'remove' ? 'Remove' : actionLabels[action]}</button>)}
                    <button type="button" onClick={() => { setMenu(null); onContact(member) }}><GoChatMemberIcon name="contact"/>Contact info</button>
                    {isAdmin && <button type="button" onClick={() => openHistory(member)}><GoChatMemberIcon name="history"/>Send message history</button>}
                  </div>}
                </div>}
              </div>
            </div>
          })}
        </div>
        {!visible.length && <p className="gochat-manage-empty">No matching members</p>}
        <button type="button" className="gochat-manage-link gochat-manage-changes" onClick={showChanges}>See member changes</button>
      </>}
    </div> : <div className="gochat-manage-body">
      {changesLoading && !changes.length ? <p className="gochat-manage-empty">Loading changes…</p>
        : !changes.length ? <div className="gochat-manage-no-changes"><UsersRound size={64} strokeWidth={1.3}/>
          <h3>No member changes</h3><p>See updates from the last 60 days like who has left or been removed.</p></div>
        : changes.map(change => <div className="gochat-manage-change-row" key={change.id}>
          <span>{change.actor_name ? `${change.actor_name} ` : ''}{change.body}</span><small>{dateLabel(change.created_at)}</small>
        </div>)}
      {moreChanges && <button type="button" className="gochat-manage-link" disabled={changesLoading} onClick={() => void loadChanges(changes.length)}>Load more</button>}
    </div>}
    {screen === 'members' && !loading && <footer className="gochat-manage-footer">
      {selected.length ? <><span>{selectedMembers.length} selected</span><div className="gochat-manage-bulk">
        {bulkActions.map(({ action, targets }) => <button key={action} type="button" className={action === 'remove' ? 'is-danger' : ''}
          onClick={() => requestAction(action, targets)}>{action === 'remove' ? `Remove ${targets.length} from group`
            : action === 'promote' ? `Make admin (${targets.length})` : `Dismiss as admin (${targets.length})`}</button>)}
      </div></> : filter !== 'all' || query ? <span>Showing {visible.length} of {members.length} members</span> : null}
    </footer>}
    {confirm && <MemberPrompt title={confirm.action === 'remove'
      ? `Remove ${confirm.members.map(member => member.name).join(', ')} from “${title}” group?`
      : confirm.action === 'demote'
        ? `Dismiss ${confirm.members.map(member => member.name).join(', ')} as admin?`
        : `Make ${confirm.members.map(member => member.name).join(', ')} a group admin?`}
      pending={pending} onClose={() => { if (!pending) { setConfirm(null); setError('') } }}
      onConfirm={() => void applyAction()} confirmLabel={confirm.action === 'remove' ? 'Remove' : confirm.action === 'promote' ? 'Make admin' : 'Dismiss as admin'}
      danger={confirm.action === 'remove'}>
      {confirm.action !== 'remove' && <p>{confirm.action === 'demote'
        ? 'Only admins can manage group members and settings.'
        : 'This will allow them to manage group members and settings.'}</p>}
      {error && <p role="alert" className="gochat-manage-error">{error}</p>}
    </MemberPrompt>}
    {historyMember && <GoChatShareHistoryDialog available={historyMember.historyAvailable ?? 0} confirmLabel="Share"
      onClose={() => setHistoryMember(null)} onShare={async count => {
        const result = historyMember.historyNoticeId
          ? await supabase.rpc('chat_share_member_history', { p_notice_id: historyMember.historyNoticeId, p_count: count })
          : await supabase.rpc('chat_share_existing_member_history', {
            p_conversation_id: conversationId, p_member_id: historyMember.id, p_count: count
          })
        if (result.error) return result.error.message
        if (historyMember.historyNoticeId) onHistoryShared(historyMember.historyNoticeId)
        setHistoryMember(null); setRevision(value => value + 1)
        try { await onChanged() } catch { setNotice('History sent. Refresh the group to see the latest changes.') }
        return null
      }}/>}
    {notice && <div role="status" className="gochat-manage-toast">{notice}</div>}
  </dialog>, document.body)
}

export function GoChatMemberContactInfo({ member, isSelf, viewerId, directConversationId, directUpdatedAt, onBack, onMessage, onOpenGroup, onForward }: {
  member: GoChatManagedMember
  isSelf: boolean
  viewerId: string
  directConversationId: string | null
  directUpdatedAt?: string
  onBack: () => void
  onMessage: () => void
  onOpenGroup: (id: string) => void
  onForward: (ids: string[]) => void
}) {
  return <aside className="gochat-info-panel gochat-info-sidebar gochat-reference-font gochat-member-contact absolute inset-y-0 right-0 z-10 w-full overflow-y-auto md:relative min-[768px]:w-[302px] min-[768px]:flex-[0_0_302px]">
    <header>
      <button type="button" className="gochat-info-close" aria-label="Back to manage members" onClick={onBack}><ArrowLeft size={20}/></button>
      <h2>Contact info</h2>
    </header>
    <div className="gochat-info-profile">
      <div className="gochat-info-avatar"><GoChatProfilePhoto src={member.avatar} name={member.name}><ChatAvatar person={member} large/></GoChatProfilePhoto></div>
      <div className="gochat-info-title"><h3>{member.name}</h3></div>
      {!isSelf && <button type="button" className="gochat-member-contact-message" onClick={onMessage}>
        <span><MessageSquareText size={22}/></span>Message
      </button>}
    </div>
    <GoChatSharedContent conversationId={directConversationId} viewerId={viewerId} refreshKey={directUpdatedAt} onForward={onForward}/>
    {!!member.commonGroups.length && <section className="gochat-member-contact-groups">
      <h3>{member.commonGroups.length} group{member.commonGroups.length === 1 ? '' : 's'} in common</h3>
      {member.commonGroups.map(group => <button type="button" key={group.id} onClick={() => onOpenGroup(group.id)}>
        <ChatAvatar person={{ name: group.title, avatar: null }} group/>{group.title}
      </button>)}
    </section>}
  </aside>
}

function MemberPrompt({ title, children, pending, onClose, onConfirm, confirmLabel, danger }: {
  title: string; children: React.ReactNode; pending: boolean; onClose: () => void
  onConfirm: () => void; confirmLabel: string; danger?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return <dialog ref={dialog} className="gochat-exit-dialog gochat-manage-prompt" aria-label={title}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose() }}>
    <h2>{title}</h2>{children}
    <div className="gochat-exit-actions">
      <button type="button" disabled={pending} className={danger ? 'is-danger' : ''} onClick={onConfirm}>{pending ? 'Working…' : confirmLabel}</button>
      <button type="button" disabled={pending} onClick={onClose}>Cancel</button>
    </div>
  </dialog>
}
