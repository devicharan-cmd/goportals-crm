'use client'

import type { ComponentProps, ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

type Props = Omit<ComponentProps<typeof Link>, 'href' | 'prefetch' | 'onClick' | 'children'> & {
  href: string
  children: ReactNode
}

/** Prefetch only the task the user is about to open, not every visible card. */
export function TaskPrefetchLink({ href, children, ...props }: Props) {
  const router = useRouter()
  const taskHrefForCurrentView = () => {
    const target = new URL(href, window.location.origin)
    const current = new URLSearchParams(window.location.search)
    for (const key of ['scope', 'view']) {
      const value = current.get(key)
      if (value) target.searchParams.set(key, value)
      else target.searchParams.delete(key)
    }
    return `${target.pathname}${target.search}${target.hash}`
  }
  const prefetchTask = () => router.prefetch(taskHrefForCurrentView())

  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onMouseEnter={prefetchTask}
      onFocus={prefetchTask}
      onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        const targetHref = taskHrefForCurrentView()
        if (targetHref === href) return
        event.preventDefault()
        router.push(targetHref)
      }}
    >
      {children}
    </Link>
  )
}
