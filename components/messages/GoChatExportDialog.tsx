'use client'

import { useEffect, useRef, useState } from 'react'

export function GoChatExportDialog({ onClose, onExport }: {
  onClose: () => void
  onExport: (from: string, to: string) => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [custom, setCustom] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return <dialog ref={dialog} className="gochat-export-dialog" aria-labelledby="gochat-export-title"
    style={{ position: 'fixed', top: '50%', left: '50%', right: 'auto', bottom: 'auto', margin: 0, transform: 'translate(-50%, -50%)' }}
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <form onSubmit={async event => {
      event.preventDefault()
      if (busy || (custom && (!from || !to || from > to))) return
      setBusy(true); setError('')
      try { await onExport(custom ? from : '', custom ? to : ''); onClose() }
      catch { setError('Could not export this chat. Please try again.') }
      finally { setBusy(false) }
    }}>
      <h2 id="gochat-export-title">Export chat</h2>
      <p>Date range</p>
      <label><input type="radio" name="range" checked={!custom} onChange={() => setCustom(false)}/>All messages</label>
      <label><input type="radio" name="range" checked={custom} onChange={() => setCustom(true)}/>Custom date range</label>
      {custom && <div className="gochat-export-dates">
        <label>From <input type="date" required value={from} max={to || undefined} onChange={event => setFrom(event.target.value)}/></label>
        <label>To <input type="date" required value={to} min={from || undefined} onChange={event => setTo(event.target.value)}/></label>
      </div>}
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" disabled={busy}>{busy ? 'Exporting…' : 'Export'}</button></footer>
    </form>
  </dialog>
}
