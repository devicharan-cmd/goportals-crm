'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { TaskPageSkeleton } from '@/components/tasks/TaskPageSkeleton'

function Placeholder({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`motion-safe:animate-pulse rounded-md bg-slate-200/80 ${className}`} />
}

function TaskRows({ count }: { count: number }) {
  return (
    <div aria-hidden="true" className="divide-y divide-slate-100">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-3 px-5 py-3">
          <Placeholder className="h-4 w-12 shrink-0" />
          <div className="min-w-0 flex-1 space-y-2">
            <Placeholder className="h-4 w-3/4" />
            <Placeholder className="h-3 w-2/5" />
          </div>
          <Placeholder className="h-8 w-8 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  )
}

function DashboardLoading() {
  return (
    <div role="status" aria-label="Loading dashboard" aria-busy="true" className="space-y-4">
      <span className="sr-only">Loading dashboard…</span>

      <div aria-hidden="true" className="mb-6">
        <div className="space-y-2">
          <Placeholder className="h-3 w-32" />
          <Placeholder className="h-7 w-56 max-w-[60vw]" />
        </div>
      </div>

      <div aria-hidden="true" className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="content-card flex min-h-28 items-center justify-between gap-4 p-5">
            <div className="space-y-3">
              <Placeholder className="h-3 w-28" />
              <Placeholder className="h-7 w-12" />
            </div>
            <Placeholder className="h-10 w-10 rounded-xl" />
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
        <div aria-hidden="true" className="content-card overflow-hidden">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
            <div className="w-full space-y-2">
              <Placeholder className="h-4 w-28" />
              <Placeholder className="h-3 w-40 max-w-full" />
            </div>
            <Placeholder className="h-4 w-14 shrink-0" />
          </div>
          <TaskRows count={7} />
        </div>
        <div aria-hidden="true" className="content-card overflow-hidden">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
            <Placeholder className="h-4 w-28" />
            <Placeholder className="h-4 w-14 shrink-0" />
          </div>
          <TaskRows count={4} />
        </div>
      </div>
    </div>
  )
}

function StaffLoading() {
  return (
    <div role="status" aria-label="Loading page" aria-busy="true" className="animate-pulse space-y-5 p-5 sm:p-6">
      <span className="sr-only">Loading page…</span>
      <div className="h-7 w-36 rounded-md bg-slate-200" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-40 rounded-2xl border border-slate-200 bg-white" />
        <div className="h-40 rounded-2xl border border-slate-200 bg-white" />
      </div>
      <div className="h-72 rounded-2xl border border-slate-200 bg-white" />
    </div>
  )
}

function TicketLoading() {
  return (
    <div role="status" aria-label="Loading tickets" aria-busy="true" className="ticket-route-loading ticket-search-page flex min-h-full flex-col gap-4">
      <span className="sr-only">Loading tickets…</span>

      <div aria-hidden="true" className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-[var(--crm-sidebar-bg)] p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex h-9 items-center gap-2">
          <Placeholder className="h-8 w-32 rounded-lg" />
          <Placeholder className="h-8 w-28 rounded-lg" />
          <Placeholder className="h-8 w-28 rounded-lg" />
        </div>
        <div className="flex min-w-0 items-center gap-2 sm:ml-auto sm:w-auto">
          <Placeholder className="h-10 min-w-0 flex-1 rounded-lg sm:w-64 sm:flex-none" />
          <Placeholder className="h-10 w-32 shrink-0 rounded-lg" />
        </div>
      </div>

      <div aria-hidden="true" className="ticket-route-loading-table content-card min-h-[28rem] flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="hidden items-center gap-4 border-b border-slate-100 px-5 py-3.5 md:flex">
          {["w-20", "flex-1", "w-24", "w-24", "w-24", "w-16", "w-24"].map((width, index) => (
            <Placeholder key={index} className={`h-3 ${width}`} />
          ))}
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 7 }, (_, index) => (
            <div key={index} className="flex min-h-[4.5rem] items-center gap-3 px-4 py-3 md:px-5">
              <Placeholder className="hidden h-3 w-20 shrink-0 md:block" />
              <div className="min-w-0 flex-1 space-y-2">
                <Placeholder className="h-4 w-3/4 max-w-80" />
                <Placeholder className="h-3 w-2/5 max-w-48" />
              </div>
              <Placeholder className="hidden h-6 w-24 shrink-0 rounded-full md:block" />
              <Placeholder className="hidden h-6 w-20 shrink-0 rounded-full md:block" />
              <Placeholder className="hidden h-6 w-12 shrink-0 rounded-full md:block" />
              <Placeholder className="hidden h-3 w-20 shrink-0 md:block" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function TaskLoading() {
  const searchParams = useSearchParams()
  const board = searchParams.get('view') !== 'list'
  const scope = searchParams.get('scope') === 'all' || searchParams.get('scope') === 'assigned'
    ? searchParams.get('scope') as 'all' | 'assigned'
    : 'mine'
  const filtered = Boolean(
    (searchParams.get('status') && searchParams.get('status') !== 'all')
    || searchParams.get('client')
    || searchParams.get('assignee')
    || searchParams.get('assigned_by')
    || searchParams.get('dept')
    || searchParams.get('due'),
  )

  return (
    <div role="status" aria-label="Loading tasks" aria-busy="true" className="task-route-loading task-search-page flex min-h-full flex-col">
      <span className="sr-only">Loading tasks…</span>
      <div className="task-route-skeleton-content">
        <TaskPageSkeleton board={board} scope={scope} filtered={filtered} />
      </div>
    </div>
  )
}

function TaskDetailLoading() {
  return (
    <div role="status" aria-label="Loading task" aria-busy="true">
      <span className="sr-only">Loading task…</span>
      <div aria-hidden="true" className="mb-4 flex items-center justify-between gap-3">
        <Placeholder className="h-9 w-36" />
        <div className="flex gap-2">
          <Placeholder className="h-9 w-24" />
          <Placeholder className="h-9 w-20" />
        </div>
      </div>

      <div aria-hidden="true" className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] 2xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          <div className="content-card p-5">
            <div className="border-b border-[#E2E8F0] pb-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Placeholder className="h-6 w-20" />
                <span className="h-4 w-px bg-[#DCE5EF]" />
                <Placeholder className="h-6 w-24 rounded-full" />
                <Placeholder className="h-6 w-10 rounded-full" />
                <Placeholder className="h-6 w-16 rounded-full" />
                <Placeholder className="ml-auto h-6 w-24 rounded-full" />
              </div>
              <Placeholder className="h-7 w-3/4 max-w-xl" />
            </div>
            <section className="mt-5">
              <h2 className="task-overview-section-heading mb-3 flex items-center gap-3">
                <span className="task-overview-section-marker" />Description
              </h2>
              <div className="task-overview-description space-y-2 px-4 py-3.5">
                <Placeholder className="h-4 w-full" />
                <Placeholder className="h-4 w-2/3" />
              </div>
            </section>
          </div>

          <div className="content-card">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-semibold">Discussion</h2>
              <Placeholder className="mt-2 h-3 w-2/3 max-w-80" />
            </div>
            <div className="space-y-3 p-5">
              <Placeholder className="h-10 w-full" />
              <Placeholder className="h-20 w-full" />
            </div>
          </div>

          <div className="content-card">
            <div className="border-b border-slate-100 px-5 py-4 font-semibold">Activity</div>
            <div className="space-y-3 p-5">
              <Placeholder className="h-4 w-4/5" />
              <Placeholder className="h-4 w-3/5" />
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="content-card space-y-4 p-5">
            {['Status', 'Priority', 'Visibility', 'Ticket', 'Assignee', 'Due date', 'Urgent'].map(label => (
              <div key={label} className="grid grid-cols-[100px_1fr] items-center gap-3">
                <span className="text-xs font-medium text-slate-500">{label}</span>
                <Placeholder className="h-6 w-3/4 max-w-36" />
              </div>
            ))}
          </div>
          <div className="content-card">
            <div className="border-b border-slate-100 px-5 py-4 font-semibold">Task details</div>
            <div className="divide-y divide-slate-100">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={index} className="flex justify-between gap-3 px-5 py-2">
                  <Placeholder className="h-4 w-24" />
                  <Placeholder className="h-4 w-28" />
                </div>
              ))}
            </div>
          </div>
          <div className="content-card">
            <div className="border-b border-slate-100 px-5 py-4 font-semibold">Time logged</div>
            <div className="p-5"><Placeholder className="h-4 w-2/3" /></div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function StaffRouteLoading({ dashboard = false }: { dashboard?: boolean }) {
  const pathname = usePathname()
  if (dashboard || pathname === '/dashboard') return <DashboardLoading />
  if (pathname === '/tasks') return <TaskLoading />
  if (pathname !== '/tasks/new' && /^\/tasks\/[^/]+$/.test(pathname)) return <TaskDetailLoading />
  if (pathname === '/tickets') return <TicketLoading />
  return <StaffLoading />
}
