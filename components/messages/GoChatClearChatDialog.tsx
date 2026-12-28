'use client'

import { useEffect, useRef, useState } from 'react'

export function GoChatClearChatDialog({ title, onClose, onConfirm }: {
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
    } catch { setError('Could not clear this chat. Please try again.') }
    finally { setPending(false) }
  }
  return <dialog ref={dialog} className="gochat-clear-dialog gochat-reference-font" aria-labelledby="gochat-clear-title"
    onCancel={event => { event.preventDefault(); if (!pending) onClose() }}>
    <h2 id="gochat-clear-title">Clear chat “{title}”?</h2>
    <p>This clears the messages for you. Other members will still have their messages.</p>
    {error && <p role="alert">{error}</p>}
    <div><button type="button" disabled={pending} onClick={() => void confirm()}>Clear chat</button>
      <button ref={cancel} type="button" disabled={pending} onClick={onClose}>Cancel</button></div>
  </dialog>
}
