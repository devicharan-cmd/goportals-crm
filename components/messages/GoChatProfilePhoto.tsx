'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Image from 'next/image'
import { X } from 'lucide-react'

export function GoChatProfilePhoto({ src, name, children }: {
  src: string | null
  name: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!open) return
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [open])
  if (!src) return <>{children}</>
  return <>
    <button type="button" className="gochat-profile-photo-trigger" aria-label={`View ${name}'s profile photo`}
      onClick={() => setOpen(true)}>{children}</button>
    {open && <dialog ref={dialog} className="gochat-profile-photo-dialog" aria-label={`${name}'s profile photo`}
      onCancel={event => { event.preventDefault(); setOpen(false) }}
      onClick={event => { if (event.target === event.currentTarget) setOpen(false) }}>
      <button type="button" aria-label="Close profile photo" onClick={() => setOpen(false)}><X size={24}/></button>
      <Image src={src} alt={`${name}'s profile photo`} width={800} height={800} unoptimized/>
    </dialog>}
  </>
}
