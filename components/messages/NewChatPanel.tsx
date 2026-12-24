'use client'
import { TbSearch, TbUsers } from 'react-icons/tb'
import { MdImage } from 'react-icons/md'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, Folder, LoaderCircle, Search, Smile, Trash2, X } from 'lucide-react'
import { SearchableSelect } from '@/components/shared/SearchableSelect'
import { MdGroupAdd } from 'react-icons/md'
import { GOCHAT_PICKER_EMOJIS } from '@/lib/gochat/emojis'
import type { CreatableClient, Person } from '@/components/messages/MessagesView'
import { Avatar, CompanyAvatar } from '@/components/ui/primitives'
import { getClientProfileImageUrls } from '@/lib/client-profile-image-cache'
import type { AppRole } from '@/types/database'

type Props = {
  mode: 'chat' | 'group'
  groupStep: 'members' | 'details'
  onStepChange: (step: 'members' | 'details') => void
  directory: Person[]
  groupCandidates: Person[]
  creatableClients: CreatableClient[]
  canCreateGroup: boolean
  canCreateStaffGroup: boolean
  canCreateClientGroup: boolean
  groupAudience: 'staff' | 'client'
  groupClient: string | null
  groupTitle: string
  groupMembers: string[]
  groupPhoto: File | null
  busy: boolean
  onClose: () => void
  onOpenGroup: () => void
  onAudienceChange: (audience: 'staff' | 'client') => void
  onClientChange: (id: string | null) => void
  onTitleChange: (title: string) => void
  onMembersChange: (ids: string[]) => void
  onPhotoChange: (file: File | null) => void
  onStartChat: (person: Person) => void
  onCreateGroup: () => void
}

const fieldClass = 'form-field search-input-with-icon crm-toolbar-search gochat-search-field h-9 w-full !text-[13px] !leading-[19.5px]'

const nameEmojis = GOCHAT_PICKER_EMOJIS

export function NewChatPanel(props: Props) {
  const router = useRouter()
  const pendingAction = useRef<(() => void) | null>(null)
  const [search, setSearch] = useState('')
  const step = props.groupStep
  const setStep = props.onStepChange
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [photoMenu, setPhotoMenu] = useState(false)
  const [photoEmojiOpen, setPhotoEmojiOpen] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [confirmPhotoRemoval, setConfirmPhotoRemoval] = useState(false)
  const [nameEmojiOpen, setNameEmojiOpen] = useState(false)
  const nameInput = useRef<HTMLInputElement>(null)
  const nameEmojiControl = useRef<HTMLDivElement>(null)
  const nameEmojiButton = useRef<HTMLButtonElement>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const photoControl = useRef<HTMLDivElement>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const hasDraft = props.mode === 'group' && Boolean(props.groupMembers.length || props.groupTitle.trim() || props.groupPhoto)

  function requestDiscard(action: () => void) {
    if (!hasDraft) { action(); return }
    pendingAction.current = action
    setConfirmDiscard(true)
  }

  useEffect(() => {
    if (!hasDraft) return
    function interceptLink(event: MouseEvent) {
      const link = (event.target as Element | null)?.closest('a[href]') as HTMLAnchorElement | null
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target === '_blank') return
      const url = new URL(link.href, window.location.href)
      if (url.origin !== window.location.origin || url.href === window.location.href) return
      event.preventDefault()
      event.stopPropagation()
      pendingAction.current = () => router.push(url.pathname + url.search + url.hash)
      setConfirmDiscard(true)
    }
    function warnOnUnload(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = '' }
    function interceptSignOut(event: Event) {
      const { proceed } = (event as CustomEvent<{ proceed: () => void }>).detail
      event.preventDefault()
      pendingAction.current = proceed
      setConfirmDiscard(true)
    }
    document.addEventListener('click', interceptLink, true)
    window.addEventListener('beforeunload', warnOnUnload)
    window.addEventListener('gochat-before-signout', interceptSignOut)
    return () => { document.removeEventListener('click', interceptLink, true); window.removeEventListener('beforeunload', warnOnUnload); window.removeEventListener('gochat-before-signout', interceptSignOut) }
  }, [hasDraft, router])

  useEffect(() => { setSearch('') }, [props.mode])
  useEffect(() => {
    if (!nameEmojiOpen) return
    function closeOutside(event: PointerEvent) {
      const target = event.target as Node
      if (!nameEmojiControl.current?.contains(target) && !nameEmojiButton.current?.contains(target)) setNameEmojiOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setNameEmojiOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [nameEmojiOpen])
  useEffect(() => {
    if (!photoMenu) return
    function closeOutside(event: PointerEvent) {
      if (!photoControl.current?.contains(event.target as Node)) setPhotoMenu(false)
    }
    function closeOnEscape(event: KeyboardEvent) { if (event.key === 'Escape') setPhotoMenu(false) }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [photoMenu])
  useEffect(() => {
    if (!props.groupPhoto) { setPhotoUrl(null); return }
    const url = URL.createObjectURL(props.groupPhoto)
    setPhotoUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [props.groupPhoto])

  function selectPhotoEmoji(emoji: string) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const context = canvas.getContext('2d')
    if (!context) { setPhotoError('Could not create the group icon.'); return }
    context.fillStyle = '#e3ece8'
    context.fillRect(0, 0, 512, 512)
    context.font = '320px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(emoji, 256, 268)
    canvas.toBlob(blob => {
      if (!blob) { setPhotoError('Could not create the group icon.'); return }
      props.onPhotoChange(new File([blob], 'group-emoji.png', { type: 'image/png' }))
      setPhotoEmojiOpen(false)
      setPhotoError('')
    }, 'image/png')
  }

  const people = useMemo(() => {
    const source = props.mode === 'chat' ? props.directory : props.groupCandidates
    const query = search.trim().toLocaleLowerCase()
    return source.filter(person => !query || directoryName(person).toLocaleLowerCase().includes(query))
      .sort((a, b) => directoryName(a).localeCompare(directoryName(b)))
  }, [props.mode, props.directory, props.groupCandidates, search])
  const selectedPeople = props.groupCandidates.filter(person => props.groupMembers.includes(person.id))

  function back() {
    if (props.mode === 'group' && step === 'details') { setStep('members'); return }
    requestDiscard(props.onClose)
  }

  return <div className="gochat-scroll flex min-h-0 flex-1 flex-col bg-[#fdfdfa]">
    <div className={`${props.mode === 'chat' ? 'gochat-new-top-section' : ''} shrink-0`}>
    <div className="relative top-[2px] flex h-8 items-center gap-[10px] px-[14px]">
      <button type="button" onClick={back} aria-label="Back" title="Back" className="-ml-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#15201c] hover:bg-[#f2f4ee]"><ArrowLeft size={20}/></button>
      <h2 className="text-sm font-medium text-[#15201c]">{props.mode === 'chat' ? 'New chat' : step === 'members' ? 'Add group members' : 'New group'}</h2>
    </div>

    {props.mode === 'chat' ? <>
      <div className="border-b border-[#e5e8e0] px-[14px] py-3">
        <div className="relative"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#66726c]"/><input type="search" aria-label="Search by name" placeholder="Search by name" value={search} onChange={event => setSearch(event.target.value)} className={fieldClass}/></div>
      </div>
    </> : null}
    </div>
    {props.mode === 'chat' ? <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {props.canCreateGroup && !search && <button type="button" onClick={props.onOpenGroup} className="flex w-full items-center gap-4 px-4 py-3 text-left text-sm font-medium text-[#15201c] hover:bg-[#f2f4ee]"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--crm-review)] p-2 text-white">
          <MdGroupAdd aria-hidden="true" size={24} className="shrink-0"/>
        </span>New group</button>}
        {people.map((person, index) => {
          const letter = directoryName(person).slice(0, 1).toLocaleUpperCase() || '#'
          const previous = people[index - 1] ? directoryName(people[index - 1]).slice(0, 1).toLocaleUpperCase() : undefined
          return <div key={person.id}>
            {letter !== previous && <div className="px-5 pb-1 pt-5 text-xs font-semibold text-[#66726c]">{letter}</div>}
            <button type="button" disabled={props.busy} onClick={() => props.onStartChat(person)} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-[#f2f4ee] disabled:opacity-50"><PersonAvatar person={person}/><span className="min-w-0 truncate text-sm font-medium text-[#15201c]">{directoryName(person)}</span></button>
          </div>
        })}
        {!people.length && <p className="px-5 py-8 text-center text-sm text-[#66726c]">{search ? 'No people match your search.' : 'No people are available to chat with yet.'}</p>}
      </div>
    </> : step === 'members' ? <>
      {((props.canCreateStaffGroup && props.canCreateClientGroup) || props.groupAudience === 'client') && <div className="flex flex-wrap items-center gap-2 border-b border-[#e5e8e0] px-[14px] py-3">
        {props.canCreateStaffGroup && props.canCreateClientGroup && (['staff', 'client'] as const).map(audience => <button key={audience} type="button" onClick={() => { if (audience !== props.groupAudience) requestDiscard(() => { props.onAudienceChange(audience); setSearch(''); setStep('members') }) }} className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium ${props.groupAudience === audience ? 'border-[#1d4b40] bg-[#1d4b40] text-white' : 'border-[#d6dad0] text-[#47534d]'}`}>{audience === 'staff' ? 'Team group' : 'Client group'}</button>)}
        {props.groupAudience === 'client' && <ClientGroupPicker clients={props.creatableClients} value={props.groupClient} onChange={id => { if (id !== props.groupClient) requestDiscard(() => { props.onClientChange(id); setSearch(''); setStep('members') }) }} />}
      </div>}
      <div className="px-[14px] py-3"><div className="gochat-member-search">
        <TbSearch aria-hidden="true" className="gochat-member-search-icon h-4 w-4" color="#66726c" strokeWidth={1.8}/>
        <div className="gochat-member-search-input">
          <input type="search" aria-label="Search group members" placeholder="Search people" value={search} onChange={event => setSearch(event.target.value)} />
          {selectedPeople.map(person => <button type="button" key={person.id} onClick={() => props.onMembersChange(props.groupMembers.filter(id => id !== person.id))} className="flex max-w-full items-center gap-1 rounded-full bg-[#e3ece8] px-3 py-1 text-xs text-[#1d4b40]">{directoryName(person)}<X size={13}/></button>)}
        </div>
      </div></div>
      <div className="min-h-0 flex-1 overflow-y-auto">{people.map((person, index) => {
        const selected = props.groupMembers.includes(person.id)
        const letter = directoryName(person).slice(0, 1).toLocaleUpperCase() || '#'
        const previous = people[index - 1] ? directoryName(people[index - 1]).slice(0, 1).toLocaleUpperCase() : undefined
        return <div key={person.id}>
          {props.groupAudience === 'staff' && letter !== previous && <div className="px-5 pb-1 pt-5 text-xs font-semibold text-[#66726c]">{letter}</div>}
          <button type="button" onClick={() => props.onMembersChange(selected ? props.groupMembers.filter(id => id !== person.id) : [...props.groupMembers, person.id])} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-[#f2f4ee]"><PersonAvatar person={person}/><span className="min-w-0 flex-1 truncate text-sm font-medium text-[#15201c]">{directoryName(person)}</span><span className={`flex h-5 w-5 items-center justify-center rounded-full border ${selected ? 'border-[#1d4b40] bg-[#1d4b40] text-white' : 'border-[#d6dad0]'}`}>{selected && <Check size={13}/>}</span></button>
        </div>
      })}{!people.length && <p className="px-5 py-8 text-center text-sm text-[#66726c]">{props.groupAudience === 'client' && !props.groupClient ? 'Select a client to see available members.' : search ? 'No people match your search.' : 'No people are available to add.'}</p>}</div>
      <div className="border-t border-[#e5e8e0] p-3"><button type="button" disabled={!props.groupMembers.length} onClick={() => setStep('details')} className="w-full rounded-lg bg-[#1d4b40] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Next</button></div>
    </> : <>
      <div className="min-h-0 flex-1 overflow-y-auto px-[14px] pb-5 pt-12">
        <div className="flex flex-col items-center gap-12">
          <div ref={photoControl} className="relative">
            <button type="button" aria-label={photoUrl ? 'Change group icon' : 'Add group icon'} aria-haspopup="menu" aria-expanded={photoMenu} onClick={() => setPhotoMenu(open => !open)} className="group/photo relative flex h-32 w-32 items-center justify-center overflow-hidden rounded-full bg-[#f8f8f8] focus-visible:outline-2 focus-visible:outline-offset-2">
              {photoUrl ? <Avatar name={props.groupTitle || 'Group'} src={photoUrl} size="lg" showTitle={false} className="h-full w-full"/> : <TbUsers aria-hidden="true" className="h-full w-full text-[#333333]" style={{ padding: '20%' }}/>}
              <span className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-full bg-black/55 text-white ${photoUrl ? 'opacity-0 transition-opacity group-hover/photo:opacity-100 group-focus-visible/photo:opacity-100' : ''}`}>
                <MdImage aria-hidden="true" size={22}/>
                <span className="max-w-[72px] text-center text-[14px] leading-[17px]">{photoUrl ? 'Change group icon' : 'Add group icon'}</span>
              </span>
            </button>
            <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={event => {props.onPhotoChange(event.target.files?.[0] ?? null); event.target.value = ''}}/>
            <div role="menu" className="gochat-photo-menu" data-open={photoMenu} aria-hidden={!photoMenu}>
              <button role="menuitem" tabIndex={photoMenu ? 0 : -1} type="button" onClick={() => { setPhotoMenu(false); photoInput.current?.click() }} className="gochat-photo-menu-item"><Folder size={14}/>Upload photo</button>
              <button role="menuitem" tabIndex={photoMenu ? 0 : -1} type="button" onClick={() => { setPhotoMenu(false); setPhotoEmojiOpen(true) }} className="gochat-photo-menu-item"><Smile size={14}/>Emoji</button>
              {photoUrl && <button role="menuitem" tabIndex={photoMenu ? 0 : -1} type="button" onClick={() => { setPhotoMenu(false); setConfirmPhotoRemoval(true) }} className="gochat-photo-menu-item gochat-photo-menu-remove"><Trash2 size={14}/>Remove photo</button>}
            </div>
            {photoError && <p role="alert" className="mt-2 max-w-64 text-center text-xs text-[#b42336]">{photoError}</p>}
          </div>
          <div className="relative w-full px-[18px]">
            <div className="relative pt-4">
              <label htmlFor="group-title" className={`pointer-events-none absolute left-0 origin-left font-normal text-[#66726c] transition-[top,font-size,line-height] duration-150 ${props.groupTitle ? 'top-0 text-[12px] leading-4' : 'top-5 text-[14px] leading-6'}`}>Group name</label>
              <div className="flex items-center border-b border-[#858b86] focus-within:border-[var(--crm-review)]">
              <input ref={nameInput} id="group-title" value={props.groupTitle} onChange={event => props.onTitleChange(event.target.value)} maxLength={100} className="h-9 min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] leading-6 text-[#15201c] outline-none"/>
              <button ref={nameEmojiButton} type="button" title="Open emojis panel" aria-label="Open emojis panel" aria-expanded={nameEmojiOpen} onClick={() => setNameEmojiOpen(open => !open)} className="gochat-emoji-trigger flex h-8 w-8 items-center justify-center bg-transparent text-[#15201c]"><Smile size={22}/></button>
              </div>
            </div>
            {nameEmojiOpen && <div ref={nameEmojiControl} aria-label="Choose an emoji" className="gochat-emoji-picker absolute right-[18px] top-full z-20 mt-1 w-[320px] max-w-[90%] overflow-hidden rounded-xl border border-[#d6dad0] bg-[#fdfdfa] shadow-lg">
              <div className="gochat-emoji-scroll grid max-h-56 grid-cols-8 gap-1 overflow-y-auto p-2">
              {nameEmojis.map(emoji => <button key={emoji} type="button" aria-label={emoji} className="rounded p-1 text-lg hover:bg-[#f2f4ee] focus-visible:bg-[#f2f4ee]" onClick={() => {
                const input = nameInput.current
                const start = input?.selectionStart ?? props.groupTitle.length
                const end = input?.selectionEnd ?? start
                const title = props.groupTitle.slice(0, start) + emoji + props.groupTitle.slice(end)
                if (title.length > 100) return
                props.onTitleChange(title); setNameEmojiOpen(false)
                requestAnimationFrame(() => { input?.focus(); input?.setSelectionRange(start + emoji.length, start + emoji.length) })
              }}>{emoji}</button>)}
              </div>
            </div>}
          </div>
        </div>
        <p className="mt-5 text-xs text-[#66726c]">{props.groupMembers.length} {props.groupMembers.length === 1 ? 'member' : 'members'} selected</p>
        <div className="mt-3 flex flex-wrap gap-2">{selectedPeople.map(person => <span key={person.id} className="rounded-full bg-[#e3ece8] px-3 py-1 text-xs text-[#1d4b40]">{directoryName(person)}</span>)}</div>
        <div className="mt-8 flex justify-center">
          <button type="button" aria-label={props.busy ? 'Creating group' : 'Create group'} aria-busy={props.busy} disabled={props.busy || !props.groupTitle.trim() || !props.groupMembers.length || props.groupAudience === 'client' && !props.groupClient} onClick={props.onCreateGroup} className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--crm-review)] text-white shadow-sm hover:brightness-110 disabled:opacity-40 aria-busy:opacity-100">{props.busy ? <LoaderCircle aria-hidden="true" className="h-6 w-6 animate-spin motion-reduce:animate-none"/> : <Check size={24}/>}</button>
        </div>
      </div>
    </>}
    {photoEmojiOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4" onClick={() => setPhotoEmojiOpen(false)} onKeyDown={event => { if (event.key === 'Escape') setPhotoEmojiOpen(false) }}>
      <div role="dialog" aria-modal="true" aria-label="Choose group icon emoji" className="w-full max-w-[320px] rounded-xl bg-[#fdfdfa] p-3 shadow-lg" onClick={event => event.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between"><span className="text-sm">Choose emoji</span><button type="button" aria-label="Close" onClick={() => setPhotoEmojiOpen(false)}><X size={18}/></button></div>
        <div className="grid max-h-56 grid-cols-8 gap-1 overflow-y-auto">{nameEmojis.map(emoji => <button key={emoji} type="button" aria-label={emoji} onClick={() => selectPhotoEmoji(emoji)} className="rounded p-1 text-lg hover:bg-[#f2f4ee]">{emoji}</button>)}</div>
      </div>
    </div>}
    {confirmPhotoRemoval && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4" onKeyDown={event => { if (event.key === 'Escape') setConfirmPhotoRemoval(false) }}>
      <div role="dialog" aria-modal="true" aria-labelledby="remove-group-icon-title" className="w-full max-w-[300px] rounded-[24px] border border-[#d6dad0] bg-[#fdfdfa] p-5 text-[#15201c] shadow-lg">
        <h2 id="remove-group-icon-title" className="text-center text-lg font-semibold">Remove this group’s icon?</h2>
        <button type="button" autoFocus onClick={() => { props.onPhotoChange(null); setConfirmPhotoRemoval(false) }} className="mt-5 w-full rounded-full border border-[#d6dad0] py-2 text-sm font-semibold text-[#b42336] hover:bg-[#fbe9e8]">Remove</button>
        <button type="button" onClick={() => setConfirmPhotoRemoval(false)} className="mt-2 w-full rounded-full py-2 text-sm font-semibold text-[#1d4b40] hover:bg-[#f2f4ee]">Cancel</button>
      </div>
    </div>}
    {confirmDiscard && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4" onKeyDown={event => { if (event.key === 'Escape') setConfirmDiscard(false) }}>
      <div role="dialog" aria-modal="true" aria-labelledby="discard-group-title" className="w-full max-w-[300px] rounded-[24px] border border-[#d6dad0] bg-[#fdfdfa] p-5 text-[#15201c] shadow-lg">
        <h2 id="discard-group-title" className="text-center text-lg font-semibold">Discard group?</h2>
        <p className="mt-3 text-sm leading-5 text-[#66726c]">Your changes won’t be saved if you leave before creating the group.</p>
        <button type="button" autoFocus onClick={() => { const action = pendingAction.current; pendingAction.current = null; props.onMembersChange([]); props.onTitleChange(''); props.onPhotoChange(null); setConfirmDiscard(false); action?.() }} className="mt-5 w-full rounded-full border border-[#d6dad0] py-2 text-sm font-semibold text-[#b42336] hover:bg-[#fbe9e8] focus-visible:bg-[#fbe9e8]">Discard</button>
        <button type="button" onClick={() => { pendingAction.current = null; setConfirmDiscard(false) }} className="mt-2 w-full rounded-full py-2 text-sm font-semibold text-[#1d4b40] hover:bg-[#f2f4ee] focus-visible:bg-[#f2f4ee]">Cancel</button>
      </div>
    </div>}
  </div>
}

function directoryName(person: Person) {
  return person.role === 'client' && person.companyName ? person.companyName : person.name
}

function PersonAvatar({ person }: { person: Person }) {
  if (person.role === 'client') {
    return <CompanyAvatar name={directoryName(person)} src={person.companyImageUrl} size="sm" className="h-10 w-10 !rounded-full" />
  }
  return <Avatar name={person.name} src={person.avatar} role={person.role as AppRole} size="md" className="h-10 w-10" />
}

function ClientGroupPicker({ clients, value, onChange }: { clients: CreatableClient[]; value: string | null; onChange: (id: string | null) => void }) {
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({})

  useEffect(() => {
    let active = true
    const paths = clients.flatMap(client => client.imagePath ? [client.imagePath] : [])
    void getClientProfileImageUrls(paths).then(urls => { if (active) setImageUrls(urls) })
    return () => { active = false }
  }, [clients])

  const options = [
    ...clients.map(client => ({
      value: client.id,
      text: client.name,
      label: <span className="relative -left-1.5 flex min-w-0 items-center gap-1.5">
        <CompanyAvatar name={client.name} src={client.imagePath ? imageUrls[client.imagePath] : null} size="sm" className="h-6 w-6 text-xs" />
        <span className="truncate text-xs leading-4">{client.name}</span>
      </span>,
      selectedLabel: <span className="flex min-w-0 items-center gap-2">
        <CompanyAvatar name={client.name} src={client.imagePath ? imageUrls[client.imagePath] : null} size="xs" className="!h-5 !w-5 !rounded-md !text-[10px]" />
        <span className="truncate">{client.name}</span>
      </span>,
    })),
  ]

  return <div className="ml-auto min-w-[150px] flex-1">
    <SearchableSelect
      filterDropdown
      searchable
      compactOptions
      optionTextClassName="!text-xs"
      optionListClassName="space-y-1"
      searchInputClassName="!h-8 !text-xs"
      className="!h-8 !w-full !justify-between !gap-2 !rounded-lg !border-[#d6dad0] !bg-[#fdfdfa] !px-2.5 !text-[13px] !text-[#15201c]"
      placeholder="Select client"
      aria-label="Select client"
      searchPlaceholder="Search clients..."
      dropdownMinWidth={260}
      dropdownMaxHeight={240}
      dropdownAlign="right"
      value={value ?? ''}
      selectedOptionClassName="bg-[var(--crm-panel)] text-[var(--crm-ink)]"
      selectedCheckClassName="text-[var(--crm-review)]"
      options={options}
      onChange={event => onChange(event.target.value || null)}
    />
  </div>
}
