'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { CalendarClock, CheckCircle2, ClipboardCheck, RefreshCcw, UserRoundCheck, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

type AssignmentAlertItem = {
  id: string
  title: string
  body: string | null
  task_id: string
  type: string
  created_at: string
}
type SuccessParam = 'scheduled' | 'created' | 'reassigned'

const RECENT_ASSIGNMENT_WINDOW_MS = 5 * 60 * 1000
const inFlightRefreshes = new Map<string, Promise<void>>()

const NOTICE_TONES = {
  assigned: {
    Icon: UserRoundCheck,
    card: 'border-[#B9DAE7] bg-[#F1F8FB] text-[#034C68]',
    icon: 'bg-[#D9EDF4] text-[#045E80]',
    action: 'bg-[#045E80] text-white hover:bg-[#034C68]',
    close: 'text-[#437486] hover:bg-[#D9EDF4] hover:text-[#034C68]',
  },
  scheduled_assignment: {
    Icon: CalendarClock,
    card: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    icon: 'bg-indigo-100 text-indigo-700',
    action: 'bg-indigo-600 text-white hover:bg-indigo-700',
    close: 'text-indigo-500 hover:bg-indigo-100 hover:text-indigo-700',
  },
  client_task_approved: {
    Icon: ClipboardCheck,
    card: 'border-[#CFE39A] bg-[#F7FBEF] text-[#4D6519]',
    icon: 'bg-[#EAF4D1] text-[#5F7D1A]',
    action: 'bg-[#789C20] text-white hover:bg-[#617F1A]',
    close: 'text-[#6A812F] hover:bg-[#EAF4D1] hover:text-[#405612]',
  },
  client_task_changes_requested: {
    Icon: RefreshCcw,
    card: 'border-amber-200 bg-amber-50 text-amber-900',
    icon: 'bg-amber-100 text-amber-700',
    action: 'bg-amber-600 text-white hover:bg-amber-700',
    close: 'text-amber-600 hover:bg-amber-100 hover:text-amber-800',
  },
} as const

export function TaskAssignmentAlert({ userId, taskHref = '/tasks' }: { userId: string; taskHref?: string }) {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const queryString = searchParams.toString()
  const successParam = searchParams.get('scheduled') === '1'
    ? 'scheduled'
    : searchParams.get('created') === '1' ? 'created' : null
  const [successToast, setSuccessToast] = useState<{ param: SuccessParam; title: string; body: string } | null>(null)
  const [notices, setNotices] = useState<AssignmentAlertItem[]>([])
  const dismissedNoticeIds = useRef(new Set<string>())
  const taskNoticeIds = useRef(new Map<string, string[]>())
  const dismissedStorageKey = `gp:dismissed-task-alerts:${userId}`

  const refresh = useCallback(() => {
    const existingRefresh = inFlightRefreshes.get(userId)
    if (existingRefresh) return existingRefresh

    const nextRefresh = (async () => {
    try {
      const storedIds: unknown = JSON.parse(window.sessionStorage.getItem(dismissedStorageKey) ?? '[]')
      if (Array.isArray(storedIds)) storedIds.forEach(id => typeof id === 'string' && dismissedNoticeIds.current.add(id))
    } catch { /* Ignore unavailable or malformed session storage. */ }
    const supabase = createClient()
    const { data } = await supabase
      .from('notifications')
      .select('id, title, body, task_id, type, created_at')
      .eq('recipient_id', userId)
      .eq('is_read', false)
      .in('type', ['assigned', 'scheduled_assignment', 'client_task_approved', 'client_task_changes_requested'])
      .not('task_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(50)

    const latestByTask = new Map<string, AssignmentAlertItem>()
    const idsByTask = new Map<string, string[]>()
    for (const item of (data ?? []).filter((item): item is AssignmentAlertItem => Boolean(item.task_id)
      && (!['assigned', 'scheduled_assignment'].includes(item.type)
        || Date.now() - new Date(item.created_at).getTime() <= RECENT_ASSIGNMENT_WINDOW_MS))) {
      if (!dismissedNoticeIds.current.has(item.id)) {
        const ids = idsByTask.get(item.task_id) ?? []
        ids.push(item.id)
        idsByTask.set(item.task_id, ids)
      }
      const previous = latestByTask.get(item.task_id)
      if (!dismissedNoticeIds.current.has(item.id)
        && (!previous || (item.type === 'scheduled_assignment' && previous.type !== 'scheduled_assignment'))) {
        latestByTask.set(item.task_id, item)
      }
    }
    taskNoticeIds.current = idsByTask
    setNotices(Array.from(latestByTask.values()))
    })()
    inFlightRefreshes.set(userId, nextRefresh)
    void nextRefresh.then(() => {
      if (inFlightRefreshes.get(userId) === nextRefresh) inFlightRefreshes.delete(userId)
    }, () => {
      if (inFlightRefreshes.get(userId) === nextRefresh) inFlightRefreshes.delete(userId)
    })
    return nextRefresh
  }, [dismissedStorageKey, userId])

  useEffect(() => {
    void refresh()
    const supabase = createClient()
    const channel = supabase
      .channel(`task-assignment-alert-${userId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}`,
      }, () => { void refresh() })
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [refresh, userId])

  useEffect(() => {
    let timer: number | undefined
    function showReassigned(event: Event) {
      const detail = (event as CustomEvent<{ assigneeName?: string }>).detail
      setSuccessToast({
        param: 'reassigned',
        title: 'Task reassigned',
        body: detail?.assigneeName === 'Unassigned'
          ? 'The task is now unassigned.'
          : `The task is now assigned to ${detail?.assigneeName ?? 'the selected person'}.`,
      })
      if (timer !== undefined) window.clearTimeout(timer)
      timer = window.setTimeout(() => setSuccessToast(current => current?.param === 'reassigned' ? null : current), 5000)
    }
    window.addEventListener('gp:task-reassigned', showReassigned)
    return () => {
      window.removeEventListener('gp:task-reassigned', showReassigned)
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [])

  const clearSuccessParam = useCallback((param: 'scheduled' | 'created') => {
    const nextParams = new URLSearchParams(queryString)
    nextParams.delete(param)
    const query = nextParams.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [pathname, queryString, router])

  useEffect(() => {
    if (!successParam) {
      setSuccessToast(null)
      return
    }
    setSuccessToast(successParam === 'scheduled'
      ? {
          param: 'scheduled',
          title: 'Schedule saved',
          body: 'The task will appear when its first assignment runs.',
        }
      : {
          param: 'created',
          title: 'Task assigned',
          body: pathname.startsWith('/tickets/')
            ? 'Tasks for this ticket have been created and assigned.'
            : 'The task has been created and assigned.',
        })
    const timer = window.setTimeout(() => {
      setSuccessToast(null)
      clearSuccessParam(successParam)
    }, 5000)
    return () => window.clearTimeout(timer)
  }, [clearSuccessParam, pathname, successParam])

  const dismiss = useCallback(async (notice: AssignmentAlertItem) => {
    const ids = taskNoticeIds.current.get(notice.task_id) ?? [notice.id]
    for (const id of ids) {
      dismissedNoticeIds.current.add(id)
    }
    try {
      window.sessionStorage.setItem(dismissedStorageKey, JSON.stringify(Array.from(dismissedNoticeIds.current)))
    } catch { /* The alert can still be dismissed for this page session. */ }
    setNotices(current => current.filter(item => item.task_id !== notice.task_id))
    await createClient().from('notifications').update({ is_read: true })
      .eq('recipient_id', userId)
      .in('id', ids)
  }, [dismissedStorageKey, userId])

  useEffect(() => {
    const taskPath = pathname.startsWith(`${taskHref}/`) ? pathname.slice(taskHref.length + 1) : ''
    if (!taskPath || taskPath.includes('/')) return

    const viewedNotices = notices.filter(notice => {
      const taskCode = notice.title.match(/\bGP-\d+\b/)?.[0]
      return taskPath === notice.task_id || taskPath === taskCode
    })
    if (viewedNotices.length === 0) return

    const timers = viewedNotices
      .filter(notice => ['assigned', 'scheduled_assignment'].includes(notice.type))
      .map(notice => window.setTimeout(() => { void dismiss(notice) }, 5000))
    return () => timers.forEach(timer => window.clearTimeout(timer))
  }, [dismiss, notices, pathname, taskHref])

  if (notices.length === 0 && !successToast) return null

  return (
    <div aria-label="Task alerts" className="pointer-events-none fixed right-3 top-[4.75rem] z-40 flex max-h-[calc(100dvh-5.5rem)] w-[min(27rem,calc(100vw-1.5rem))] flex-col gap-2 overflow-y-auto sm:right-4">
      {successToast && (
        <div key={successToast.param} role="status" className={successToast.param === 'scheduled'
          ? 'pointer-events-auto flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-3 text-indigo-800 shadow-[0_12px_32px_rgba(15,23,42,0.14),0_2px_8px_rgba(15,23,42,0.06)]'
          : 'pointer-events-auto flex items-start gap-3 rounded-xl border border-[#CFE39A] bg-[#F7FBEF] px-3.5 py-3 text-[#4D6519] shadow-[0_12px_32px_rgba(15,23,42,0.14),0_2px_8px_rgba(15,23,42,0.06)]'}>
          <span className={successToast.param === 'scheduled' ? 'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700' : 'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EAF4D1] text-[#5F7D1A]'}>
            {successToast.param === 'scheduled' ? <CalendarClock aria-hidden="true" className="h-4 w-4" /> : <CheckCircle2 aria-hidden="true" className="h-4 w-4" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold leading-5">{successToast.title}</span>
            <span className="block text-xs leading-4 opacity-80">{successToast.body}</span>
          </span>
          <button type="button" onClick={() => { setSuccessToast(null); if (successToast.param !== 'reassigned') clearSuccessParam(successToast.param) }} aria-label="Dismiss task confirmation" className={successToast.param === 'scheduled' ? 'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-indigo-500 transition hover:bg-indigo-100 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400' : 'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#6A812F] transition hover:bg-[#EAF4D1] hover:text-[#405612] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#95C12C]'}>
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      )}
      {notices.map(notice => {
        const tone = NOTICE_TONES[notice.type as keyof typeof NOTICE_TONES] ?? NOTICE_TONES.assigned
        const Icon = tone.Icon
        return (
          <div key={notice.id} role="status" className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-3.5 py-3 shadow-[0_12px_32px_rgba(15,23,42,0.14),0_2px_8px_rgba(15,23,42,0.06)] ${tone.card}`}>
            <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${tone.icon}`}><Icon aria-hidden="true" className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold leading-5">{notice.title.replace(/\b(?:GP|TK)-\d+\s*:?\s*/gi, '').trim() || 'Task update'}</span>
              {notice.body && <span className="block text-xs leading-4 opacity-80">{notice.body.replace(/\b(?:GP|TK)-\d+\s*:?\s*/gi, '').trim()}</span>}
              <Link href={`${taskHref}/${notice.task_id}`} prefetch={false} className={`mt-2 inline-flex rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${tone.action}`}>View task</Link>
            </span>
            <button type="button" onClick={() => dismiss(notice)} aria-label="Dismiss task assignment alert" className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current ${tone.close}`}>
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
