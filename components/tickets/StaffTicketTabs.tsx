'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { CircleCheck, Layers3, UsersRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { useSlidingTabPill } from '@/lib/use-sliding-tab-pill'

type StaffTicketStatus = 'unassigned' | 'assigned' | 'closed'
const TABS: { key: StaffTicketStatus; label: string; icon: typeof Layers3 }[] = [
  { key: 'unassigned', label: 'Unassigned', icon: Layers3 },
  { key: 'assigned', label: 'Assigned', icon: UsersRound },
  { key: 'closed', label: 'Closed', icon: CircleCheck },
]

type TicketCountEvent = {
  eventType?: 'INSERT' | 'UPDATE' | 'DELETE'
  eventKey?: string
  previousStatus?: string | null
  nextStatus?: string | null
}
type Counts = Record<StaffTicketStatus, number>

function isTicketStatus(value: string | null | undefined): value is StaffTicketStatus {
  return TABS.some(tab => tab.key === value)
}

export function StaffTicketTabs({ activeStatus, initialCounts, clientId = '', pocId = '' }: { activeStatus: StaffTicketStatus; initialCounts?: Counts; clientId?: string; pocId?: string }) {
  const [counts, setCounts] = useState<Counts | null>(initialCounts ?? null)
  const pendingDeltas = useRef<Partial<Counts>>({})
  const countsLoaded = useRef(Boolean(initialCounts))
  const pendingTabRef = useRef<StaffTicketStatus | null>(null)
  const [visualStatus, setVisualStatus] = useState(activeStatus)
  const { containerRef: tabsRef, pill } = useSlidingTabPill(visualStatus)

  useEffect(() => {
    if (pendingTabRef.current === activeStatus) pendingTabRef.current = null
    setVisualStatus(activeStatus)
  }, [activeStatus])

  useEffect(() => {
    if (initialCounts) {
      countsLoaded.current = true
      setCounts(initialCounts)
      return
    }
    let active = true
    const supabase = createClient()
    void (async () => {
      let loadedCounts: Counts
      const { data, error } = await supabase.rpc('staff_ticket_status_counts')
      if (!error && data?.[0]) {
        loadedCounts = {
          unassigned: Number(data[0].unassigned_count) || 0,
          assigned: Number(data[0].assigned_count) || 0,
          closed: Number(data[0].closed_count) || 0,
        }
      } else {
        const results = await Promise.all(TABS.map(({ key }) => supabase.from('tickets')
          .select('id', { count: 'exact', head: true })
          .eq('status', key)))
        loadedCounts = Object.fromEntries(TABS.map((tab, index) => [
          tab.key,
          results[index].count ?? 0,
        ])) as Counts
      }
      if (!active) return
      const deltas = pendingDeltas.current
      pendingDeltas.current = {}
      countsLoaded.current = true
      setCounts(previous => {
        const base = previous ?? loadedCounts
        return Object.fromEntries(TABS.map(({ key }) => [
          key,
          Math.max(0, base[key] + (deltas[key] ?? 0)),
        ])) as Counts
      })
    })().catch(() => {
      if (!active) return
      const deltas = pendingDeltas.current
      pendingDeltas.current = {}
      countsLoaded.current = true
      setCounts(previous => {
        const base = previous ?? { unassigned: 0, assigned: 0, closed: 0 }
        return Object.fromEntries(TABS.map(({ key }) => [
          key,
          Math.max(0, base[key] + (deltas[key] ?? 0)),
        ])) as Counts
      })
    })
    return () => { active = false }
  }, [initialCounts])

  useEffect(() => {
    const processedEvents = new Set<string>()
    function onTicketCountChange(event: Event) {
      const change = (event as CustomEvent<TicketCountEvent>).detail
      if (!change) return
      if (change.eventKey) {
        if (processedEvents.has(change.eventKey)) return
        processedEvents.add(change.eventKey)
        if (processedEvents.size > 128) processedEvents.delete(processedEvents.values().next().value!)
      }

      const deltas: Partial<Counts> = {}
      if (change.eventType === 'INSERT' && isTicketStatus(change.nextStatus)) {
        deltas[change.nextStatus] = 1
      } else if (change.eventType === 'DELETE' && isTicketStatus(change.previousStatus)) {
        deltas[change.previousStatus] = -1
      } else if (change.eventType === 'UPDATE' && change.previousStatus !== change.nextStatus) {
        if (isTicketStatus(change.previousStatus)) deltas[change.previousStatus] = -1
        if (isTicketStatus(change.nextStatus)) deltas[change.nextStatus] = (deltas[change.nextStatus] ?? 0) + 1
      }

      if (Object.keys(deltas).length && !countsLoaded.current) {
        for (const [status, delta] of Object.entries(deltas)) {
          const key = status as StaffTicketStatus
          pendingDeltas.current[key] = (pendingDeltas.current[key] ?? 0) + (delta ?? 0)
        }
      } else if (Object.keys(deltas).length) {
        setCounts(previous => {
          const current = previous ?? { unassigned: 0, assigned: 0, closed: 0 }
          return {
            ...current,
            ...Object.fromEntries(Object.entries(deltas).map(([status, delta]) => [
              status,
              Math.max(0, current[status as StaffTicketStatus] + (delta ?? 0)),
            ])),
          }
        })
      }
    }

    window.addEventListener('gp:ticket-count-change', onTicketCountChange)
    return () => window.removeEventListener('gp:ticket-count-change', onTicketCountChange)
  }, [])

  return (
    <div ref={tabsRef} className="task-filter-scope-toggle relative inline-flex h-9 w-fit max-w-full min-w-0 gap-px rounded-lg border border-slate-200 bg-white p-0 sm:max-lg:h-8 max-sm:h-8 max-sm:rounded-lg">
      {pill && <span aria-hidden="true" className="sliding-tab-pill sliding-tab-pill-blue" style={{ transform: `translate(${pill.x}px, ${pill.y}px)`, width: pill.width, height: pill.height }} />}
      {TABS.map(tab => (
        <Link key={tab.key} href={(() => {
          const params = new URLSearchParams()
          if (tab.key !== 'unassigned') params.set('status', tab.key)
          if (clientId) params.set('client', clientId)
          if (pocId) params.set('poc', pocId)
          return `/tickets${params.size ? `?${params}` : ''}`
        })()}
          data-pill-value={tab.key}
          prefetch={false}
          onClick={event => {
            if (activeStatus === tab.key || pendingTabRef.current === tab.key) {
              event.preventDefault()
              return
            }
            pendingTabRef.current = tab.key
            setVisualStatus(tab.key)
            window.dispatchEvent(new CustomEvent('gp:ticket-tab-loading', { detail: tab.key }))
          }}
          className={cn(
            'relative z-[1] flex h-full shrink-0 items-center gap-1 rounded-[7px] px-2 text-[11px] transition-[background-color,color,box-shadow] duration-200 ease-out motion-reduce:transition-none sm:gap-1.5 sm:px-2.5 sm:text-xs',
            visualStatus === tab.key
              ? cn('font-semibold text-white', !pill && 'bg-[#034C68]')
              : 'bg-transparent font-medium text-slate-800',
          )}>
          <tab.icon aria-hidden="true" className={cn('h-3.5 w-3.5 shrink-0', visualStatus === tab.key ? 'text-white' : 'text-slate-800')} />
          <span className="min-w-0 truncate">{tab.label}</span>
          <span className={cn(
            'ml-1 inline-flex aspect-square min-w-5 shrink-0 items-center justify-center rounded-full p-0.5 text-[9px] font-semibold leading-none tabular-nums',
            counts?.[tab.key] ? 'bg-[#C9EC5E] text-white' : 'bg-slate-200 text-[#0F172A]',
          )}>
            {counts ? (counts[tab.key] > 99 ? '99+' : counts[tab.key]) : '·'}
          </span>
        </Link>
      ))}
    </div>
  )
}
