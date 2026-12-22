import type { ReactNode } from 'react'
import { BellOff, ChevronLeft, Info, MoreVertical, Pin, X } from 'lucide-react'
import { ChatAvatar } from '@/components/messages/ChatAvatar'

export function GoChatConversationHeader({ person, group, title, subtitle, videoAction, menuOpen, pinned, muted, onBack, onInfo, onMenu, onPreference }: {
  person: { name: string; avatar: string | null; role?: string }
  group: boolean
  title: string
  subtitle: ReactNode
  videoAction: ReactNode
  menuOpen: boolean
  pinned: boolean
  muted: boolean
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
  return <header className="flex h-[66px] shrink-0 items-center gap-3 border-b border-[#e5e8e0] bg-[#fdfdfa] px-4">
    <button className="md:hidden" onClick={onBack} aria-label="Back"><ChevronLeft/></button>
    <button className="grid min-w-0 flex-1 grid-cols-[40px_minmax(0,1fr)] items-center gap-3 text-left" onClick={onInfo}>
      <ChatAvatar group={group} person={person}/>
      <span className="flex min-w-0 flex-col">
        <strong className="block truncate font-semibold leading-[21px] text-[#15201c]">{title}</strong>
        <small className="block leading-[20px] text-[#66726c]">{subtitle}</small>
      </span>
    </button>
    {videoAction}
    <button onClick={onInfo} aria-label="Chat info"><Info size={19}/></button>
    <div className="relative">
      <button onClick={onMenu} aria-label="Chat menu" className="p-2 pr-[calc(97px/12)]"><MoreVertical size={19}/></button>
      {menuOpen && <div className="absolute right-0 top-10 z-20 w-44 rounded-xl border bg-[#fdfdfa] p-1 shadow-lg">
        {actions.map(({ action, Icon }) => <button key={action} onClick={() => onPreference(action)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-[#f2f4ee]"><Icon size={15}/>{action}</button>)}
      </div>}
    </div>
  </header>
}
