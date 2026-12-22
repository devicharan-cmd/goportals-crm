'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CircleCheck, TicketCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

type PortalTicketStatus = 'open' | 'done'
type Counts = Record<PortalTicketStatus, number>

const TABS = [
  { key: 'open', label: 'Open', icon: TicketCheck },
  { key: 'done', label: 'Closed', icon: CircleCheck },
] as const

/** Badge totals are non-critical: load them after the ticket list is visible. */
export function PortalTicketTabs({ activeStatus }: { activeStatus: PortalTicketStatus }) {
  const [counts, setCounts] = useState<Counts | null>(null)

  useEffect(() => {
    let active = true
    const supabase = createClient()
    void (async () => {
      const { data, error } = await supabase.rpc('client_ticket_status_counts')
      if (!error && data?.[0]) {
        return {
          open: Number(data[0].open_count) || 0,
          done: Number(data[0].closed_count) || 0,
        } satisfies Counts
      }
      const [open, done] = await Promise.all([
        supabase.from('tickets').select('id', { count: 'exact', head: true }).neq('status', 'closed'),
        supabase.from('tickets').select('id', { count: 'exact', head: true }).eq('status', 'closed'),
      ])
      return { open: open.count ?? 0, done: done.count ?? 0 } satisfies Counts
    })().then(next => {
      if (active) setCounts(next)
    }).catch(() => {
      if (active) setCounts({ open: 0, done: 0 })
    })
    return () => { active = false }
  }, [])

  return (
    <div className="inline-flex h-9 gap-px rounded-lg border border-slate-200 bg-white p-0">
      {TABS.map(item => (
        <Link key={item.key} href={item.key === 'open' ? '/portal/tickets' : `/portal/tickets?status=${item.key}`}
          aria-current={activeStatus === item.key ? 'page' : undefined}
          className={cn(
            'relative z-[1] flex h-full min-w-max shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs transition-[background-color,color,box-shadow] duration-200 ease-out motion-reduce:transition-none',
            activeStatus === item.key
              ? 'bg-[#034C68] font-semibold text-white'
              : 'bg-white font-medium text-slate-800 hover:bg-slate-50',
          )}>
          <item.icon aria-hidden="true" className={cn('h-3.5 w-3.5 shrink-0', activeStatus === item.key ? 'text-white' : 'text-slate-800')} />
          <span className="shrink-0">{item.label}</span>
          <span className={cn(
            'ml-1 inline-flex aspect-square min-w-5 shrink-0 items-center justify-center rounded-full p-0.5 text-[9px] font-semibold leading-none tabular-nums',
            counts?.[item.key] ? 'bg-[#95C12C] text-white' : 'bg-slate-200 text-[#0F172A]',
          )}>
            {counts ? (counts[item.key] > 99 ? '99+' : counts[item.key]) : '·'}
          </span>
        </Link>
      ))}
    </div>
  )
}
