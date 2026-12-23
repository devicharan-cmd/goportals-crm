import type { ReactNode } from 'react'
import { BellOff, ChevronLeft, Info, MoreVertical, Pin, X } from 'lucide-react'
import { ChatAvatar } from '@/components/messages/ChatAvatar'

export function GoChatConversationHeader({ person, group, title, subtitle, videoAction, menuOpen, pinned, muted, disabled = false, onBack, onInfo, onMenu, onPreference }: {
  person: { name: string; avatar: string | null; role?: string }
  group: boolean
  title: string
  subtitle: ReactNode
  videoAction: ReactNode
  menuOpen: boolean
  pinned: boolean
  muted: boolean
  disabled?: boolean
  onBack: () => void
  onInfo: () => void
  onMenu: () => void
  onPreference: (action: string) => void
}) {
  const actions = [
    { action: pinned ? 'unpin' : 'pin', Icon: Pin },
    { action: muted ? 'unmute' : 'mute', Icon: BellOff },
    { action: 'clear', Icon: X },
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
      : <button className={identityClass} onClick={onInfo}>{identity}</button>}
    {videoAction}
    <button disabled={disabled} className="gochat-header-action" onClick={onInfo} aria-label="Chat info"><Info size={19}/></button>
    <div className="relative">
      <button disabled={disabled} onClick={onMenu} aria-label="Chat menu" className="gochat-header-action"><MoreVertical size={19}/></button>
      {menuOpen && !disabled && <div className="absolute right-0 top-10 z-20 w-44 rounded-xl border bg-[#fdfdfa] p-1 shadow-lg">
        {actions.map(({ action, Icon }) => <button key={action} onClick={() => onPreference(action)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-[#f2f4ee]"><Icon size={15}/>{action}</button>)}
      </div>}
    </div>
  </header>
}
