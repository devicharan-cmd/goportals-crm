'use client'

import { useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { buttonClass } from '@/components/ui/button'

export function NewTaskLink() {
  const router = useRouter()
  const prefetchTaskCreation = useCallback(() => router.prefetch('/tasks/new'), [router])

  return (
    <Link
      href="/tasks/new"
      prefetch={false}
      onPointerEnter={prefetchTaskCreation}
      onFocus={prefetchTaskCreation}
      className={buttonClass(undefined, 'sm', 'max-sm:h-8 max-sm:w-8 max-sm:justify-center max-sm:gap-0 max-sm:p-0')}
    >
      <Plus className="h-3.5 w-3.5" />
      <span className="max-sm:sr-only">New task</span>
    </Link>
  )
}
