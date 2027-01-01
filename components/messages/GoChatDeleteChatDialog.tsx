'use client'

import { useEffect, useRef, useState } from 'react'

export function GoChatDeleteChatDialog({ title, onClose, onConfirm }: {
  title: string
  onClose: () => void
  onConfirm: () => Promise<string | null>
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
  async function confirm() {
    if (pending) return
    setPending(true)
    try {
      const message = await onConfirm()
      if (message) setError(message)
      else onClose()
    } catch { setError('Could not delete this chat. Please try again.') }
    finally { setPending(false) }
  }
  return <dialog ref={dialog} className="gochat-clear-dialog gochat-delete-chat-dialog" aria-labelledby="gochat-delete-chat-title"
    onCancel={event => { event.preventDefault(); if (!pending) onClose() }}>
    <h2 id="gochat-delete-chat-title">Delete chat with {title}?</h2>
    <p>Messages will be removed from all devices.</p>
    {error && <p role="alert">{error}</p>}
    <div><button type="button" className="gochat-clear-everyone" disabled={pending} onClick={() => void confirm()}>Delete</button>
      <button ref={cancel} type="button" disabled={pending} onClick={onClose}>Cancel</button></div>
  </dialog>
}
