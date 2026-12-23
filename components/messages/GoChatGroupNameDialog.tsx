'use client'

import { useEffect, useRef, useState } from 'react'
import { goChatReferenceFont } from './gochat-reference-font'

export function GoChatGroupNameDialog({ name, onClose, onSave }: {
  name: string
  onClose: () => void
  onSave: (name: string) => Promise<string | null>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(name)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    input.current?.select()
    return () => element.close()
  }, [])

  return <dialog ref={dialog} className={`${goChatReferenceFont.className} gochat-group-name-dialog`}
    aria-labelledby="gochat-group-name-title"
    onCancel={event => { event.preventDefault(); if (!pending) onClose() }}
    onClick={event => { if (event.target === event.currentTarget && !pending) onClose() }}>
    <form onSubmit={async event => {
      event.preventDefault()
      const title = value.trim()
      if (!title || title === name.trim() || pending) return
      setPending(true)
      setError(null)
      try {
        const message = await onSave(title)
        if (message) setError(message)
        else onClose()
      } catch {
        setError('Unable to save the group name. Please try again.')
      } finally {
        setPending(false)
      }
    }}>
      <h2 id="gochat-group-name-title">Edit group name</h2>
      <label htmlFor="gochat-group-name">Group name</label>
      <input ref={input} id="gochat-group-name" value={value} maxLength={100}
        onChange={event => setValue(event.target.value)} disabled={pending}/>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="gochat-group-name-actions">
        <button type="button" className="gochat-pin-cancel" disabled={pending} onClick={onClose}>Cancel</button>
        <button type="submit" className="gochat-pin-confirm" disabled={pending || !value.trim() || value.trim() === name.trim()}>
          {pending ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  </dialog>
}
