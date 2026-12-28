'use client'

import { ArrowLeft, Pencil, MessageSquare } from 'lucide-react'
import { useState } from 'react'
import { goChatReferenceFont } from './gochat-reference-font'
import { GoChatEditGroupAdmins } from './GoChatEditGroupAdmins'
import type { Person } from './MessagesView'

export function GoChatGroupPermissions({ allowed, postingAllowed, onPostingChange, pending, error, onRetry, onBack, onChange, conversationId, members, meId, onAdminsChanged }: {
  allowed: boolean | null
  postingAllowed: boolean | null
  onPostingChange: (allowed: boolean) => void
  pending: boolean
  error: string | null
  onRetry: () => void
  onBack: () => void
  onChange: (allowed: boolean) => void
  conversationId: string
  members: Person[]
  meId: string
  onAdminsChanged: () => Promise<void>
}) {
  const [editingAdmins, setEditingAdmins] = useState(false)
  const admins = members.filter(member => member.admin)
  return <aside className={`${goChatReferenceFont.className} gochat-pin-permissions gochat-info-panel absolute inset-y-0 right-0 z-10 w-full overflow-y-auto md:relative min-[768px]:w-[302px] min-[768px]:flex-[0_0_302px]`}>
    <header className="flex items-center gap-4 px-4 py-5">
      <button type="button" onClick={onBack} aria-label="Back to group info" className="gochat-permission-back"><ArrowLeft size={22}/></button>
      <h2 className="text-base font-medium">Group permissions</h2>
    </header>
    <div className="gochat-permission-content">
      <h3 className="mb-4 text-base text-black/60">Members can:</h3>
      <div className="gochat-permission-row flex items-center gap-4">
        <Pencil size={22} className="shrink-0 text-black/60"/>
        <div className="min-w-0 flex-1">
          <span id="gochat-edit-group-label" className="text-base">Edit group settings</span>
          <p className="mt-1 text-sm leading-5 text-black/60">This includes the group name, icon, and the ability to pin and unpin messages.</p>
        </div>
        <button type="button" role="switch" aria-labelledby="gochat-edit-group-label" aria-checked={allowed === true}
          disabled={pending || allowed === null} onClick={() => allowed !== null && onChange(!allowed)}
          className="gochat-permission-switch"><span/></button>
      </div>
      <div className="gochat-permission-row mt-4 flex items-center gap-4">
        <MessageSquare size={22} className="shrink-0 text-black/60"/>
        <div className="min-w-0 flex-1">
          <span id="gochat-send-group-label" className="text-base">Send messages</span>
          <p className="mt-1 text-sm leading-5 text-black/60">When off, only group admins can send messages.</p>
        </div>
        <button type="button" role="switch" aria-labelledby="gochat-send-group-label" aria-checked={postingAllowed === true}
          disabled={pending || postingAllowed === null} onClick={() => postingAllowed !== null && onPostingChange(!postingAllowed)}
          className="gochat-permission-switch"><span/></button>
      </div>
      <section className="gochat-permission-admins">
        <h3>Group admins</h3>
        <button type="button" className="gochat-permission-edit-admins" onClick={() => setEditingAdmins(true)}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 12a3.9 3.9 0 0 1-2.83-1.18A3.85 3.85 0 0 1 6 8c0-1.1.4-2.04 1.17-2.83A3.85 3.85 0 0 1 10 4c1.1 0 2.04.4 2.82 1.17A3.85 3.85 0 0 1 14 8c0 1.1-.4 2.04-1.18 2.82A3.85 3.85 0 0 1 10 12Zm-8 6v-.8c0-.55.14-1.07.42-1.55.29-.48.68-.85 1.18-1.1.85-.43 1.8-.8 2.87-1.1A13 13 0 0 1 10 13h.35c.1 0 .2.02.3.05A6.96 6.96 0 0 0 10.1 15H10c-1.18 0-2.25.15-3.19.45-.94.3-1.71.6-2.31.9a.97.97 0 0 0-.5.85v.8h6.3a8.27 8.27 0 0 0 .95 2H4c-.55 0-1.02-.2-1.41-.59-.4-.39-.59-.86-.59-1.41Zm13.85 2.2-.15-.7a7.06 7.06 0 0 1-1.1-.6l-.72.23a1 1 0 0 1-1.13-.43l-.2-.35a.98.98 0 0 1-.13-.65.88.88 0 0 1 .33-.57l.55-.48a4.62 4.62 0 0 0 0-1.3l-.55-.47a.87.87 0 0 1-.32-.57.95.95 0 0 1 .12-.63l.22-.38c.12-.18.28-.32.48-.4.2-.08.4-.1.63-.03l.72.23a4.36 4.36 0 0 1 1.1-.6l.15-.72a.96.96 0 0 1 .95-.78h.4a.9.9 0 0 1 .61.22c.18.15.29.35.34.58l.15.7a5.03 5.03 0 0 1 1.1.65l.68-.22a.96.96 0 0 1 1.18.42l.19.35c.12.2.16.42.13.65a.88.88 0 0 1-.33.58l-.55.47a3.8 3.8 0 0 0 0 1.25l.55.48c.18.14.28.33.32.56.04.22 0 .43-.12.63l-.22.38c-.12.18-.28.32-.48.4a.9.9 0 0 1-.63.02l-.72-.22a4.36 4.36 0 0 1-1.1.6l-.15.73a.96.96 0 0 1-.95.77h-.4a.91.91 0 0 1-.61-.23 1.02 1.02 0 0 1-.34-.57ZM17 18c.55 0 1.02-.2 1.41-.59.4-.39.59-.86.59-1.41 0-.55-.2-1.02-.59-1.41-.39-.4-.86-.59-1.41-.59-.55 0-1.02.2-1.41.59-.4.39-.59.86-.59 1.41 0 .55.2 1.02.59 1.41.39.4.86.59 1.41.59Zm-7-8c.55 0 1.02-.2 1.41-.59.4-.39.59-.86.59-1.41 0-.55-.2-1.02-.59-1.41-.39-.4-.86-.59-1.41-.59-.55 0-1.02.2-1.41.59C8.19 6.98 8 7.45 8 8c0 .55.2 1.02.59 1.41.39.4.86.59 1.41.59Z"/></svg>
          <span>Edit group admins<small>{admins.map(member => member.id === meId ? 'You' : member.name).join(', ')}</small></span>
        </button>
      </section>
      {error && <div role="alert" className="mt-3 text-sm text-[#a33b32]">
        <p>{error}</p>
        <button type="button" onClick={onRetry} className="mt-2 font-medium text-[#1b8755]">Retry</button>
      </div>}
    </div>
    {editingAdmins && <GoChatEditGroupAdmins conversationId={conversationId} members={members} meId={meId}
      onClose={() => setEditingAdmins(false)} onChanged={onAdminsChanged}/>}
  </aside>
}
