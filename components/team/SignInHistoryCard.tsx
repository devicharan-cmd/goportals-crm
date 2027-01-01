'use client'

import { useRef, useState } from 'react'
import { Card, CardHeader } from '@/components/ui/primitives'
import type { SignInPage, SignInPeriod } from '@/lib/team-sign-in-history'

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata',
})
const timeFormat = new Intl.DateTimeFormat('en-IN', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
})

export function SignInHistoryCard({ userId, initialPage, initialError }: {
  userId: string
  initialPage: SignInPage
  initialError: boolean
}) {
  const [period, setPeriod] = useState<SignInPeriod>('week')
  const [page, setPage] = useState(initialPage)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(initialError)
  const request = useRef(0)
  const busy = useRef(false)
  const list = useRef<HTMLDivElement>(null)

  async function load(nextPeriod: SignInPeriod, append: boolean) {
    if (append && busy.current) return
    const currentRequest = ++request.current
    busy.current = true
    setLoading(true)
    setError(false)
    const query = new URLSearchParams({ period: nextPeriod })
    const last = append ? page.entries[page.entries.length - 1] : undefined
    if (last) {
      query.set('before', last.sort_at)
      query.set('beforeId', last.id)
    }
    try {
      const response = await fetch(`/api/team/${userId}/sign-ins?${query}`, { cache: 'no-store' })
      if (!response.ok) throw new Error('Unable to load')
      const result = await response.json() as SignInPage
      if (currentRequest !== request.current) return
      setPage(previous => append ? { entries: [...previous.entries, ...result.entries], hasMore: result.hasMore } : result)
    } catch {
      if (currentRequest === request.current) setError(true)
    } finally {
      if (currentRequest === request.current) {
        busy.current = false
        setLoading(false)
      }
    }
  }

  function changePeriod(nextPeriod: SignInPeriod) {
    setPeriod(nextPeriod)
    setPage({ entries: [], hasMore: false })
    if (list.current) list.current.scrollTop = 0
    void load(nextPeriod, false)
  }

  return (
    <Card className="h-fit overflow-hidden">
      <CardHeader title="Sign-in history" description="Date and time · IST" />
      <div className="px-5 pb-4 pt-3">
        <label className="sr-only" htmlFor="sign-in-period">Sign-in period</label>
        <select id="sign-in-period" value={period}
          onChange={event => changePeriod(event.target.value as SignInPeriod)}
          className="form-field w-full">
          <option value="week">Current week</option>
          <option value="month">Current month</option>
          <option value="all">All</option>
        </select>
      </div>
      <div className="grid grid-cols-[0.85fr_1.2fr_1fr] gap-2 border-y border-slate-200 px-5 py-2 text-xs font-semibold uppercase text-slate-500">
        <span>Status</span><span>Date</span><span>Time</span>
      </div>
      <div ref={list} className="max-h-[336px] overflow-y-auto"
        onScroll={event => {
          const el = event.currentTarget
          if (page.hasMore && !error && el.scrollHeight - el.scrollTop - el.clientHeight < 48) void load(period, true)
        }}>
        {page.entries.map(entry => (
          <div key={entry.id} className="grid min-h-12 grid-cols-[0.85fr_1.2fr_1fr] items-center gap-2 border-b border-slate-100 px-5 text-xs text-slate-700">
            <span className={entry.signed_in_at ? 'font-medium text-[#5B771A]' : 'font-medium text-slate-500'}>
              {entry.signed_in_at ? 'Signed in' : 'Not signed in'}
            </span>
            <span>{dateFormat.format(new Date(entry.sort_at))}</span>
            <span className="whitespace-nowrap">{entry.signed_in_at ? timeFormat.format(new Date(entry.signed_in_at)) : '—'}</span>
          </div>
        ))}
        {!page.entries.length && !loading && !error && <p className="px-5 py-6 text-sm text-slate-500">No sign-ins in this period.</p>}
      </div>
      {(loading || error || page.hasMore) && (
        <div className="px-5 py-3 text-center text-sm">
          {loading ? <span className="text-slate-500">Loading…</span> : error
            ? <button type="button" className="text-[#045E80] underline" onClick={() => void load(period, page.entries.length > 0)}>Couldn’t load history. Retry</button>
            : <button type="button" className="text-[#045E80] underline" onClick={() => void load(period, true)}>Load more</button>}
        </div>
      )}
    </Card>
  )
}
