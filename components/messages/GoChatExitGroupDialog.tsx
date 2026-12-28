'use client'

import { useEffect, useRef, useState } from 'react'

export function GoChatExitGroupDialog({ title, onClose, onConfirm }: {
  title: string
  onClose: () => void
  onConfirm: (deleteForMe: boolean) => Promise<string | null>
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
  async function confirm(deleteForMe: boolean) {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const message = await onConfirm(deleteForMe)
      if (message) setError(message)
      else onClose()
    } catch { setError('Could not exit the group. Please try again.') }
    finally { setPending(false) }
  }
  return <dialog ref={dialog} className="gochat-exit-dialog" aria-labelledby="gochat-exit-title"
    aria-describedby="gochat-exit-description"
    onCancel={event => { event.preventDefault(); if (!pending) onClose() }}
    onClick={event => {
      if (event.target !== event.currentTarget || pending) return
      const rect = event.currentTarget.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose()
    }}>
    <h2 id="gochat-exit-title">Exit group: “{title}”?</h2>
    <p id="gochat-exit-description">You will leave this group and lose access to its messages.</p>
    {error && <p role="alert" className="gochat-exit-error">{error}</p>}
    <div className="gochat-exit-actions">
      <button type="button" disabled={pending} onClick={() => void confirm(false)}>Exit group</button>
      <button type="button" disabled={pending} onClick={() => void confirm(true)}>Exit and delete for me</button>
      <button ref={cancel} type="button" disabled={pending} onClick={onClose}>Cancel</button>
    </div>
  </dialog>
}
