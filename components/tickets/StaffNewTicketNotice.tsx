'use client'

import { useEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { buttonClass } from '@/components/ui/button'

const NOTICE = 'Sahil sir said new ticket button will be removed in upcoming update for all staff'

export function StaffNewTicketNotice() {
  const [showNotice, setShowNotice] = useState(false)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
  }, [])

  function showTemporaryNotice() {
    setShowNotice(true)
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(() => {
      setShowNotice(false)
      timeoutRef.current = null
    }, 4000)
  }

  return (
    <div className="relative shrink-0">
      {showNotice && (
        <span
          role="status"
          className="absolute right-full top-1/2 z-20 mr-2 w-max max-w-[min(22rem,calc(100vw-2rem))] -translate-y-1/2 rounded-lg border border-[var(--crm-border)] bg-[var(--crm-surface)] px-3 py-2 text-xs font-normal leading-5 text-[var(--crm-ink)] shadow-lg"
        >
          {NOTICE}
        </span>
      )}
      <button
        type="button"
        aria-disabled="true"
        onClick={showTemporaryNotice}
        className={buttonClass('primary', 'sm', 'shrink-0 whitespace-nowrap')}
      >
        <Plus className="h-3.5 w-3.5" /> New ticket
      </button>
    </div>
  )
}
