'use client'

import { useEffect, useRef, useState } from 'react'

export function GoChatClearChatDialog({ title, isGroup, onClose, onConfirm }: {
  title: string
  isGroup: boolean
  onClose: () => void
  onConfirm: (scope: 'me' | 'everyone') => Promise<string | null>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    cancel.current?.focus()
    return () => element.close()
  }, [])
  async function confirm(scope: 'me' | 'everyone') {
    if (pending) return
    setPending(true)
    try {
      const message = await onConfirm(scope)
      if (message) setError(message)
      else onClose()
    } catch { setError('Could not clear this chat. Please try again.') }
    finally { setPending(false) }
  }
  return <dialog ref={dialog} className="gochat-clear-dialog gochat-reference-font" aria-labelledby="gochat-clear-title"
    onCancel={event => { event.preventDefault(); if (!pending) onClose() }}>
    <h2 id="gochat-clear-title">{isGroup ? `Clear chat “${title}”?` : `Clear chat with “${title}”?`}</h2>
    <p>{isGroup ? 'Clear the messages for yourself or permanently for everyone in this group.' : 'This chat will be empty but will remain in your chat list.'}</p>
    {isGroup && <p>Clear for everyone permanently deletes the group’s messages and cannot be undone.</p>}
    {error && <p role="alert">{error}</p>}
    <div><button className={!isGroup ? "gochat-clear-confirm" : undefined} type="button" disabled={pending} onClick={() => void confirm('me')}>{isGroup ? 'Clear for me' : 'Clear chat'}</button>
      {isGroup && <button className="gochat-clear-everyone" type="button" disabled={pending} onClick={() => void confirm('everyone')}>Clear for everyone</button>}
      <button ref={cancel} type="button" disabled={pending} onClick={onClose}>Cancel</button></div>
  </dialog>
}
