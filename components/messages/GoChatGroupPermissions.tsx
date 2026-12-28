'use client'

import { ArrowLeft, Pencil, MessageSquare } from 'lucide-react'
import { goChatReferenceFont } from './gochat-reference-font'

export function GoChatGroupPermissions({ allowed, postingAllowed, onPostingChange, pending, error, onRetry, onBack, onChange }: {
  allowed: boolean | null
  postingAllowed: boolean | null
  onPostingChange: (allowed: boolean) => void
  pending: boolean
  error: string | null
  onRetry: () => void
  onBack: () => void
  onChange: (allowed: boolean) => void
}) {
  return <aside className={`${goChatReferenceFont.className} gochat-pin-permissions gochat-info-panel absolute inset-y-0 right-0 z-10 w-full overflow-y-auto md:relative min-[768px]:w-[302px] min-[768px]:flex-[0_0_302px]`}>
    <header className="flex items-center gap-4 px-4 py-5">
      <button type="button" onClick={onBack} aria-label="Back to group info" className="gochat-permission-back"><ArrowLeft size={22}/></button>
      <h2 className="text-base font-medium">Group permissions</h2>
    </header>
    <div className="px-4 py-5">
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
      {error && <div role="alert" className="mt-3 text-sm text-[#a33b32]">
        <p>{error}</p>
        <button type="button" onClick={onRetry} className="mt-2 font-medium text-[#1b8755]">Retry</button>
      </div>}
    </div>
  </aside>
}
