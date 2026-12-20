'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, ChevronDown, Folder, Search, Smile, Trash2, X } from 'lucide-react'
import { MdGroupAdd } from 'react-icons/md'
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

const nameEmojis = [
  '😀 😃 😄 😁 😆 😅 😂 🤣 😊 🙂 😉 😍 🥰 😘 😋 😛 😜 🤪 🤗 🤔 😎 🥳 😐 🙄 😔 😴 😢 😭 😱 😡 😬 🥺 🥹',
  '👋 ✋ 👌 ✌️ 🤞 👍 👎 👏 🙌 🤝 🙏 💪 🫶',
  '❤️ 🩷 🧡 💛 💚 💙 💜 🖤 🤍 💔 💕 💖 💯',
  '🎉 🎊 🎈 🎁 🎂 🥂 ☕ 🍕 🍔 🍰 🍫 🍓',
  '⭐ 🌟 ✨ 🔥 🌈 ☀️ 🌙 🌸 🌹 🌻 🌱 🐶 🐱 🦋',
  '🏆 ⚽ 🏏 🎯 🎮 🎵 🎤 🚗 ✈️ 🚀 🏠 💻 📱 💡 📝 ✅ ❌ ❓ ❗'
].flatMap(row => row.split(' '))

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
  const hasDraft = props.mode === 'group' && Boolean(props.groupMembers.length || props.groupTitle.trim() || props.groupPhoto || props.groupClient)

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
    return source.filter(person => !query || person.name.toLocaleLowerCase().includes(query))
      .sort((a, b) => a.name.localeCompare(b.name))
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
          const letter = person.name.slice(0, 1).toLocaleUpperCase() || '#'
          const previous = people[index - 1]?.name.slice(0, 1).toLocaleUpperCase()
          return <div key={person.id}>
            {letter !== previous && <div className="px-5 pb-1 pt-5 text-xs font-semibold text-[#66726c]">{letter}</div>}
            <button type="button" disabled={props.busy} onClick={() => props.onStartChat(person)} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-[#f2f4ee] disabled:opacity-50"><PersonAvatar person={person}/><span className="min-w-0 truncate text-sm font-medium text-[#15201c]">{person.name}</span></button>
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
        <svg aria-hidden="true" className="gochat-member-search-icon h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="#66726c" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" />
        </svg>
        <div className="gochat-member-search-input">
          <input type="search" aria-label="Search group members" placeholder="Search people" value={search} onChange={event => setSearch(event.target.value)} />
          {selectedPeople.map(person => <button type="button" key={person.id} onClick={() => props.onMembersChange(props.groupMembers.filter(id => id !== person.id))} className="flex max-w-full items-center gap-1 rounded-full bg-[#e3ece8] px-3 py-1 text-xs text-[#1d4b40]">{person.name}<X size={13}/></button>)}
        </div>
      </div></div>
      <div className="min-h-0 flex-1 overflow-y-auto">{people.map((person, index) => {
        const selected = props.groupMembers.includes(person.id)
        const letter = person.name.slice(0, 1).toLocaleUpperCase() || '#'
        const previous = people[index - 1]?.name.slice(0, 1).toLocaleUpperCase()
        return <div key={person.id}>
          {props.groupAudience === 'staff' && letter !== previous && <div className="px-5 pb-1 pt-5 text-xs font-semibold text-[#66726c]">{letter}</div>}
          <button type="button" onClick={() => props.onMembersChange(selected ? props.groupMembers.filter(id => id !== person.id) : [...props.groupMembers, person.id])} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-[#f2f4ee]"><PersonAvatar person={person}/><span className="min-w-0 flex-1 truncate text-sm font-medium text-[#15201c]">{person.name}</span><span className={`flex h-5 w-5 items-center justify-center rounded-full border ${selected ? 'border-[#1d4b40] bg-[#1d4b40] text-white' : 'border-[#d6dad0]'}`}>{selected && <Check size={13}/>}</span></button>
        </div>
      })}{!people.length && <p className="px-5 py-8 text-center text-sm text-[#66726c]">{props.groupAudience === 'client' && !props.groupClient ? 'Select a client to see available members.' : search ? 'No people match your search.' : 'No people are available to add.'}</p>}</div>
      <div className="border-t border-[#e5e8e0] p-3"><button type="button" disabled={!props.groupMembers.length} onClick={() => setStep('details')} className="w-full rounded-lg bg-[#1d4b40] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Next</button></div>
    </> : <>
      <div className="min-h-0 flex-1 overflow-y-auto px-[14px] pb-5 pt-12">
        <div className="flex flex-col items-center gap-12">
          <div ref={photoControl} className="relative">
            <button type="button" aria-label={photoUrl ? 'Change group icon' : 'Add group icon'} aria-haspopup="menu" aria-expanded={photoMenu} onClick={() => setPhotoMenu(open => !open)} className="group/photo relative flex h-32 w-32 items-center justify-center overflow-hidden rounded-full bg-[#f8f8f8] focus-visible:outline-2 focus-visible:outline-offset-2">
              {photoUrl ? <Avatar name={props.groupTitle || 'Group'} src={photoUrl} size="lg" showTitle={false} className="h-full w-full"/> : <svg aria-hidden="true" viewBox="-8 -8 40 40" className="h-full w-full text-[#333333]" fill="currentColor">
                <path d="M1 17.2c0-.57.15-1.09.44-1.56a2.9 2.9 0 0 1 1.16-1.09 13.76 13.76 0 0 1 9.65-1.16c1.07.26 2.12.64 3.15 1.16.48.25.87.61 1.16 1.09.3.47.44 1 .44 1.56v.8c0 .55-.2 1.02-.59 1.41-.39.4-.86.59-1.41.59H3c-.55 0-1.02-.2-1.41-.59-.4-.39-.59-.86-.59-1.41v-.8ZM18.45 20a3.65 3.65 0 0 0 .55-2v-1a4 4 0 0 0-.61-2.11 5.4 5.4 0 0 0-1.74-1.74 12.61 12.61 0 0 1 4.5 1.4c.6.33 1.06.7 1.38 1.11.31.41.47.86.47 1.34v1c0 .55-.2 1.02-.59 1.41-.39.4-.86.59-1.41.59h-2.55ZM9 12a3.9 3.9 0 0 1-2.83-1.18A3.85 3.85 0 0 1 5 8c0-1.1.4-2.04 1.17-2.83A3.85 3.85 0 0 1 9 4c1.1 0 2.04.4 2.82 1.17A3.85 3.85 0 0 1 13 8c0 1.1-.4 2.04-1.18 2.82A3.85 3.85 0 0 1 9 12Zm10-4c0 1.1-.4 2.04-1.18 2.82a3.85 3.85 0 0 1-3.52 1.12 6.13 6.13 0 0 1-.7-.14A5.95 5.95 0 0 0 15 8a5.76 5.76 0 0 0-1.4-3.8c.23-.08.47-.14.7-.16.23-.03.47-.04.7-.04 1.1 0 2.04.4 2.82 1.17A3.85 3.85 0 0 1 19 8Z"/>
              </svg>}
              <span className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-full bg-black/55 text-white ${photoUrl ? 'opacity-0 transition-opacity group-hover/photo:opacity-100 group-focus-visible/photo:opacity-100' : ''}`}>
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path fillRule="evenodd" d="M4 1h16a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2Zm1 18h14l-4.5-6-3.5 4-2.5-3L5 19Z" clipRule="evenodd"/></svg>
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
        <div className="mt-3 flex flex-wrap gap-2">{selectedPeople.map(person => <span key={person.id} className="rounded-full bg-[#e3ece8] px-3 py-1 text-xs text-[#1d4b40]">{person.name}</span>)}</div>
        <div className="mt-8 flex justify-center">
          <button type="button" aria-label="Create group" disabled={props.busy || !props.groupTitle.trim() || !props.groupMembers.length || props.groupAudience === 'client' && !props.groupClient} onClick={props.onCreateGroup} className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--crm-review)] text-white shadow-sm hover:brightness-110 disabled:opacity-40"><Check size={24}/></button>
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

function PersonAvatar({ person }: { person: Person }) {
  return <Avatar name={person.name} src={person.avatar} role={person.role as AppRole} size="md" className="h-10 w-10" />
}

function ClientGroupPicker({ clients, value, onChange }: { clients: CreatableClient[]; value: string | null; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({})
  const pickerRef = useRef<HTMLDivElement>(null)
  const selected = clients.find(client => client.id === value)

  useEffect(() => {
    let active = true
    const paths = clients.flatMap(client => client.imagePath ? [client.imagePath] : [])
    void getClientProfileImageUrls(paths).then(urls => { if (active) setImageUrls(urls) })
    return () => { active = false }
  }, [clients])

  useEffect(() => {
    if (!open) return
    function closeOutside(event: PointerEvent) {
      if (!pickerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return <div ref={pickerRef} className="relative ml-auto min-w-[150px] flex-1">
    <button type="button" aria-label="Select client" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(current => !current)} className="flex h-8 w-full items-center gap-2 rounded-lg border border-[#d6dad0] bg-[#fdfdfa] px-2.5 text-left text-[13px] text-[#15201c] hover:border-[#1d4b40] focus-visible:outline-2 focus-visible:outline-[#1d4b40]">
      {selected && <CompanyAvatar name={selected.name} src={selected.imagePath ? imageUrls[selected.imagePath] : null} size="xs" className="!h-5 !w-5 !rounded-md !text-[10px]" />}
      <span className="min-w-0 flex-1 truncate">{selected?.name ?? 'Select client'}</span>
      <ChevronDown aria-hidden="true" size={15} className={`shrink-0 text-[#66726c] transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <div role="listbox" aria-label="Clients" className="absolute right-0 top-full z-30 mt-1 max-h-64 w-full min-w-[230px] overflow-y-auto rounded-xl border border-[#d6dad0] bg-[#fdfdfa] p-1 shadow-[0_12px_30px_rgb(21_32_28_/_0.16)]">
      {clients.length ? clients.map(client => <button key={client.id} type="button" role="option" aria-selected={client.id === value} onClick={() => { onChange(client.id); setOpen(false) }} className={`flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-[#f2f4ee] ${client.id === value ? 'bg-[#e3ece8] text-[#1d4b40]' : 'text-[#15201c]'}`}>
        <CompanyAvatar name={client.name} src={client.imagePath ? imageUrls[client.imagePath] : null} size="xs" className="!h-7 !w-7 !rounded-lg !text-xs" />
        <span className="min-w-0 flex-1 truncate">{client.name}</span>
        {client.id === value && <Check aria-hidden="true" size={15} className="shrink-0" />}
      </button>) : <p className="px-3 py-4 text-center text-xs text-[#66726c]">No clients available.</p>}
    </div>}
  </div>
}
