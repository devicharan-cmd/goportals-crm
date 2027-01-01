import { Fragment, useEffect, useRef, type ReactNode } from 'react'
import { BellOff, ChevronLeft, CircleMinus, CircleX, Download, Info, LogOut, MoreVertical, Palette, Pin, Trash2, UserPlus } from 'lucide-react'
import { ChatAvatar } from '@/components/messages/ChatAvatar'

export function GoChatConversationHeader({ person, group, title, subtitle, videoAction, menuOpen, pinned, canAddMember, canClearChat, muted, disabled = false, onBack, onInfo, onMenu, onPreference }: {
  person: { name: string; avatar: string | null; role?: string }
  group: boolean
  title: string
  subtitle: ReactNode
  videoAction: ReactNode
  menuOpen: boolean
  pinned: boolean
  canAddMember: boolean
  canClearChat: boolean
  muted: boolean
  disabled?: boolean
  onBack: () => void
  onInfo: () => void
  onMenu: () => void
  onPreference: (action: string) => void
}) {
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menuOpen) return
    const close = (event: Event) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) onMenu()
    }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onMenu() }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape) }
  }, [menuOpen, onMenu])
  const actions = [
    ...(group && canAddMember ? [{ action: 'add-member', label: 'Add member', Icon: UserPlus }] : []),
    { action: 'info', label: group ? 'Group info' : 'Contact info', Icon: Info },
    { action: muted ? 'unmute' : 'mute', label: muted ? 'Unmute notifications' : 'Mute notifications', Icon: BellOff, disabled: true },
    { action: 'theme', label: 'Chat theme', Icon: Palette },
    { action: pinned ? 'unpin' : 'pin', label: pinned ? 'Unpin chat' : 'Pin chat', Icon: Pin },
    { action: 'export', label: 'Export chat', Icon: Download },
    { action: 'close', label: 'Close chat', Icon: CircleX },
    ...(canClearChat ? [{ action: 'clear', label: 'Clear chat', Icon: CircleMinus }] : []),
    ...(!group ? [{ action: 'delete-chat', label: 'Delete chat', Icon: Trash2 }] : []),
    ...(group ? [{ action: 'leave', label: 'Exit group', Icon: LogOut }] : []),
  ]
  const identity = <>
    <ChatAvatar group={group} person={person}/>
    <span className="flex min-w-0 flex-col">
      <strong className="block truncate font-semibold leading-[21px] text-[#15201c]">{title}</strong>
      <small className="block leading-[20px] text-[#66726c]">{subtitle}</small>
    </span>
  </>
  const identityClass = 'grid min-w-0 flex-1 grid-cols-[40px_minmax(0,1fr)] items-center gap-3 text-left'
  return <header className="gochat-conversation-header flex h-[66px] shrink-0 items-center gap-3 border-b border-[#e5e8e0] bg-[#fdfdfa] px-4">
    <button disabled={disabled} className="md:hidden disabled:cursor-not-allowed" onClick={onBack} aria-label="Back"><ChevronLeft/></button>
    {disabled
      ? <div className={`${identityClass} cursor-pointer`}>{identity}</div>
      : <div className={`${identityClass} relative self-stretch`}>
          {identity}
          <button type="button" className="absolute inset-y-0 -left-4 w-[calc(100%_+_1rem)] cursor-pointer" aria-label={group ? 'Group info' : 'Contact info'} onClick={onInfo}/>
        </div>}
    {videoAction}
    <div className="relative ml-1" ref={menuRef}>
      <button disabled={disabled} onClick={onMenu} aria-label="Chat menu" className="gochat-header-action"><MoreVertical size={19}/></button>
      {menuOpen && !disabled && <div role="menu" style={{ fontFamily: '"Roboto Variable", Roboto, "Helvetica Neue", Helvetica, sans-serif' }} className="absolute right-0 top-full z-30 mt-1 max-h-[min(70vh,520px)] w-[212px] overflow-y-auto rounded-xl border border-[#e5e8e0] bg-[#fdfdfa] p-1 shadow-[0_3px_12px_rgba(0,0,0,0.14)]">
        {actions.map(({ action, label, Icon }) => <Fragment key={action}>
          {action === 'clear' && <div role="separator" className="mx-2 my-1 border-t border-black/10"/>}
          <button type="button" role="menuitem" onClick={() => onPreference(action)} className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[14px] font-normal leading-5 tracking-[0.16px] ${action === 'clear' || action === 'delete-chat' ? 'text-[#a33434] hover:bg-[#FEF3F2] focus-visible:bg-[#FEF3F2]' : `hover:bg-[#f2f4ee] focus-visible:bg-[#f2f4ee] ${action === 'leave' ? 'text-[#a33434]' : 'text-[#0a0a0a]'}`}`}><span className="flex w-6 shrink-0 justify-center"><Icon size={18} strokeWidth={2}/></span>{label}</button>
        </Fragment>)}
      </div>}
    </div>
  </header>
}
