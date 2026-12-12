import type { ReactNode } from 'react'
import { TASK_STATUS_OPTIONS } from '@/lib/constants'

function Placeholder({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`dashboard-skeleton-placeholder rounded-md ${className}`} />
}

function LoadingState({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status" aria-label={`Loading ${label}`} aria-busy="true" className="space-y-5">
      <span className="sr-only">Loading {label}…</span>
      {children}
    </div>
  )
}

function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div aria-hidden="true" className={`content-card overflow-hidden ${className}`}>{children}</div>
}

function PanelHeader({ action = false }: { action?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
      <div className="space-y-2"><Placeholder className="h-4 w-32" /><Placeholder className="h-3 w-44 max-w-[55vw]" /></div>
      {action && <Placeholder className="h-4 w-14 shrink-0" />}
    </div>
  )
}

function Rows({ count = 4 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="divide-y divide-slate-100">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-3 px-5 py-3">
          <div className="min-w-0 flex-1 space-y-2"><Placeholder className="h-4 w-4/5" /><Placeholder className="h-3 w-2/5" /></div>
          <Placeholder className="h-7 w-16 shrink-0 rounded-lg" />
        </div>
      ))}
    </div>
  )
}

function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Panel>
      <div aria-hidden="true" className="hidden overflow-x-auto md:block">
        <div className="min-w-[58rem]">
          <div className="grid grid-cols-[7rem_minmax(0,1fr)_9rem_8rem_8rem_6rem] items-center gap-3 border-b border-slate-100 px-5 py-3.5">
            {['w-16', 'w-24', 'w-20', 'w-16', 'w-14', 'w-16'].map((width, index) => <Placeholder key={index} className={`h-3 ${width}`} />)}
          </div>
          <div className="divide-y divide-slate-100">
            {Array.from({ length: rows }, (_, index) => (
              <div key={index} className="grid min-h-14 grid-cols-[7rem_minmax(0,1fr)_9rem_8rem_8rem_6rem] items-center gap-3 px-5 py-3.5">
                <Placeholder className="h-3 w-14" />
                <Placeholder className="h-4 w-4/5 max-w-80" />
                <Placeholder className="h-3 w-20" />
                <Placeholder className="h-5 w-20 rounded-full" />
                <Placeholder className="h-5 w-10 rounded-full" />
                <Placeholder className="h-3 w-20" />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="divide-y divide-slate-100 md:hidden">
        {Array.from({ length: Math.min(rows, 5) }, (_, index) => (
          <div key={index} className="px-3 py-2.5 sm:px-4 sm:py-3">
            <div className="flex items-start justify-between gap-2"><Placeholder className="h-4 w-3/4" /><Placeholder className="h-5 w-10 shrink-0 rounded-full" /></div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5"><Placeholder className="h-5 w-20 rounded-full" /><Placeholder className="h-3 w-16" /><Placeholder className="ml-auto h-3 w-16" /></div>
          </div>
        ))}
      </div>
    </Panel>
  )
}

function ServiceRows() {
  return <div aria-hidden="true" className="divide-y divide-slate-100">{Array.from({ length: 3 }, (_, i) => <div key={i} className="flex items-center justify-between gap-3 px-5 py-3"><Placeholder className="h-4 w-2/3" /><Placeholder className="h-5 w-16 rounded-full" /></div>)}</div>
}

export function PortalOverviewSkeleton() {
  return (
    <LoadingState label="overview">
      <div aria-hidden="true" className="relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-[#045E80] via-[#034C68] to-[#022B3B] p-6 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2"><Placeholder className="h-3 w-32 bg-white/20" /><Placeholder className="h-8 w-64 max-w-[70vw] bg-white/25" /><Placeholder className="h-3 w-72 max-w-[75vw] bg-white/20" /></div>
          <Placeholder className="h-10 w-32 rounded-lg bg-white/20" />
        </div>
      </div>
      <div aria-hidden="true" className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => <div key={i} className="content-card flex min-h-28 items-center justify-between gap-4 p-5"><Placeholder className="h-11 w-11 shrink-0 rounded-xl" /><div className="flex-1 space-y-2"><Placeholder className="h-3 w-24" /><Placeholder className="h-6 w-12" /></div></div>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] 2xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel><PanelHeader action /><Rows count={5} /></Panel>
        <div className="space-y-4"><Panel><PanelHeader /><div className="flex flex-wrap gap-2 p-5"><Placeholder className="h-7 w-24 rounded-full" /><Placeholder className="h-7 w-28 rounded-full" /><Placeholder className="h-7 w-20 rounded-full" /></div></Panel><Panel><PanelHeader /><ServiceRows /></Panel></div>
      </div>
    </LoadingState>
  )
}

export function PortalServicesSkeleton() {
  return <LoadingState label="services"><div aria-hidden="true" className="mx-auto max-w-3xl space-y-6 2xl:max-w-5xl">{[0, 1].map(group => <Panel key={group}><div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><Placeholder className="h-7 w-7 rounded-lg" /><Placeholder className="h-4 w-40" /></div><ServiceRows /></Panel>)}</div></LoadingState>
}

export function PortalProfileSkeleton() {
  return (
    <LoadingState label="company profile">
      <div aria-hidden="true" className="mx-auto grid max-w-6xl items-start gap-4 2xl:max-w-[1440px] lg:grid-cols-[260px_minmax(0,1fr)]">
        <Panel className="self-start">
          <div className="h-24 rounded-t-xl bg-gradient-to-br from-[#0A6F94] via-[#034C68] to-[#022B3B]" />
          <div className="-mt-14 flex flex-col items-center px-5 pb-6">
            <Placeholder className="h-28 w-28 rounded-xl bg-slate-300" />
            <Placeholder className="mt-4 h-6 w-40" /><Placeholder className="mt-2 h-4 w-28" />
            <div className="mt-5 w-full space-y-2 border-t border-slate-100 pt-4"><Placeholder className="mx-auto h-3 w-32" /><Placeholder className="mx-auto h-3 w-36" /></div>
          </div>
        </Panel>
        <div aria-hidden="true" className="content-card min-w-0 space-y-6 p-5 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2"><Placeholder className="h-3 w-36" /><Placeholder className="h-10 w-full rounded-lg" /></div>
            {['w-24', 'w-24', 'w-28', 'w-16'].map((width, i) => <div key={i} className="space-y-2"><Placeholder className={`h-3 ${width}`} /><Placeholder className="h-10 w-full rounded-lg" /></div>)}
            <div className="space-y-2 sm:col-span-2"><Placeholder className="h-3 w-32" /><Placeholder className="h-10 w-full rounded-lg" /></div>
          </div>
          <div className="space-y-3 border-t border-slate-100 pt-5"><Placeholder className="h-4 w-32" /><Placeholder className="h-32 w-full rounded-xl" /></div>
          <div className="flex justify-end border-t border-slate-100 pt-5"><Placeholder className="h-9 w-32 rounded-lg" /></div>
        </div>
      </div>
    </LoadingState>
  )
}

export function PortalNotificationsSkeleton() {
  return <LoadingState label="notifications"><div aria-hidden="true" className="mx-auto max-w-3xl 2xl:max-w-5xl"><Panel><div className="flex items-center justify-between border-b border-slate-100 px-5 py-3"><Placeholder className="h-3 w-20" /><Placeholder className="h-8 w-28 rounded-lg" /></div><div className="divide-y divide-slate-100">{Array.from({ length: 7 }, (_, i) => <div key={i} className="flex items-start gap-3 px-5 py-4"><Placeholder className="mt-0.5 h-8 w-8 shrink-0 rounded-full" /><div className="min-w-0 flex-1 space-y-2"><Placeholder className="h-4 w-4/5" /><Placeholder className="h-4 w-3/5" /><Placeholder className="h-3 w-20" /></div></div>)}</div></Panel></div></LoadingState>
}

const PORTAL_BOARD_HEADERS: Record<string, string> = {
  todo: 'bg-slate-500',
  in_manual_process: 'bg-[#0A6F94]',
  in_system_process: 'bg-sky-500',
  ready_for_review: 'bg-[#1D4B40]',
  client_review: 'bg-amber-500',
  changes_requested: 'bg-orange-500',
  completed: 'bg-[#95C12C]',
  cancelled: 'bg-red-500',
}

function PortalTaskToolbarSkeleton() {
  return (
    <div aria-hidden="true" className="task-filters-toolbar sticky top-0 z-50 mb-4 space-y-3 rounded-xl border border-slate-200 bg-[var(--crm-sidebar-bg)] p-3 max-sm:mb-2 max-sm:space-y-2 max-sm:rounded-lg max-sm:p-2">
      <div className="flex flex-wrap items-center gap-2 max-sm:gap-1.5">
        <div className="flex h-9 min-w-0 items-center gap-px overflow-hidden rounded-lg border border-slate-200 bg-white p-0 sm:max-lg:h-8 max-sm:h-8">
          {[28, 32, 28].map((width, index) => <div key={index} className={`flex h-full shrink-0 items-center gap-1.5 rounded-lg px-2.5 ${index === 0 ? 'bg-slate-100' : 'bg-white'}`} style={{ width: `${width * 4}px` }}><Placeholder className="h-3.5 w-3.5 shrink-0 rounded-full" /><Placeholder className="h-3 w-16" /><Placeholder className="ml-auto h-5 w-5 shrink-0 rounded-full" /></div>)}
        </div>
        <div className="flex h-9 items-center gap-0.5 rounded-[12px] border border-[#e5e8e0] bg-[var(--crm-panel)] p-[3px] sm:max-lg:h-8 max-sm:h-8">
          <div className="flex h-7 items-center gap-[7px] rounded-[9px] bg-[#fdfdfa] px-3 shadow-[0_1px_2px_#15201c1a,0_0_0_1px_#d6dad0] max-sm:h-6"><Placeholder className="h-4 w-4 rounded-sm" /><Placeholder className="h-3 w-12" /></div>
          <div className="flex h-7 items-center gap-[7px] rounded-[9px] px-3 max-sm:h-6"><Placeholder className="h-4 w-4 rounded-sm" /><Placeholder className="h-3 w-6" /></div>
        </div>
      </div>
      <div className="task-filters-panel relative z-30 flex flex-nowrap items-center gap-2 overflow-x-auto sm:flex-wrap lg:flex-nowrap max-sm:overflow-visible max-sm:gap-1 max-sm:pb-1">
        <div className="flex h-9 w-full shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 sm:w-60 sm:max-lg:w-44 max-sm:h-8"><Placeholder className="h-4 w-4 rounded-full" /><Placeholder className="h-3 w-32" /></div>
        <Placeholder className="ml-auto h-9 w-24 shrink-0 rounded-xl max-sm:h-8" />
      </div>
    </div>
  )
}

function PortalTaskBoardSkeleton() {
  return (
    <div aria-hidden="true" className="task-board-entrance -mx-4 overflow-x-auto overflow-y-hidden px-4 pb-2 sm:mx-0 sm:px-0">
      <div className="grid min-h-[520px] auto-cols-[minmax(240px,1fr)] grid-flow-col gap-3 max-sm:auto-cols-[minmax(12rem,calc((100vw_-_3rem)_/_2))] max-sm:gap-2 sm:max-lg:auto-cols-[minmax(220px,1fr)] sm:max-lg:gap-2">
        {TASK_STATUS_OPTIONS.map(status => (
          <div key={status.value} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white px-2.5 pt-2.5 max-sm:rounded-lg max-sm:px-2 max-sm:pt-2 sm:max-lg:px-2 sm:max-lg:pt-2" style={{ backgroundImage: 'radial-gradient(rgba(148,163,184,.24) 1px, transparent 1px)', backgroundSize: '14px 14px' }}>
            <div className={`flex h-8 items-center gap-2 rounded-md px-2.5 max-sm:h-7 max-sm:gap-1.5 max-sm:px-2 ${PORTAL_BOARD_HEADERS[status.value]}`}><Placeholder className="h-3 w-3/5 rounded" /><Placeholder className="ml-auto h-5 w-5 shrink-0 rounded-full" /><Placeholder className="h-4 w-1 rounded" /></div>
            <div className="space-y-2 pt-2 max-sm:space-y-1.5 max-sm:pt-1.5">{[0, 1, 2].map(index => <div key={index} className="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm"><div className="flex justify-between gap-2"><Placeholder className="h-3 w-16" /><Placeholder className="h-5 w-14 rounded-full" /></div><Placeholder className="h-4 w-11/12" /><Placeholder className="h-4 w-3/4" /><div className="flex justify-between gap-2 border-t border-slate-100 pt-2"><Placeholder className="h-3 w-2/5" /><Placeholder className="h-3 w-16" /></div><div className="flex items-center gap-1.5 border-t border-slate-100 pt-2"><Placeholder className="h-5 w-5 rounded-full" /><Placeholder className="h-3 w-24" /></div></div>)}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function PortalTasksSkeleton() {
  return (
    <LoadingState label="tasks">
      <div className="task-search-page task-page-entrance">
        <PortalTaskToolbarSkeleton />
        <PortalTaskBoardSkeleton />
      </div>
    </LoadingState>
  )
}

function DetailRows({ count = 5 }: { count?: number }) {
  return <div aria-hidden="true" className="divide-y divide-slate-100">{Array.from({ length: count }, (_, i) => <div key={i} className="flex items-center justify-between gap-3 px-5 py-3"><Placeholder className="h-3 w-20" /><Placeholder className="h-3 w-28" /></div>)}</div>
}

export function PortalTaskDetailSkeleton() {
  return (
    <LoadingState label="task">
      <Placeholder className="mb-4 h-8 w-24 rounded-lg" />
      <div aria-hidden="true" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] 2xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6"><Panel className="p-6"><div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-4"><Placeholder className="h-5 w-16" /><Placeholder className="h-5 w-24 rounded-full" /><Placeholder className="h-5 w-12 rounded-full" /><Placeholder className="ml-auto h-5 w-24 rounded-full" /><Placeholder className="h-6 w-3/4" /></div><div className="mt-5 space-y-3"><Placeholder className="h-5 w-28" /><Placeholder className="h-20 w-full rounded-xl" /></div></Panel><Panel><PanelHeader /><div className="space-y-3 p-5"><Placeholder className="h-10 w-full rounded-lg" /><Placeholder className="h-24 w-full rounded-lg" /></div></Panel><Panel><PanelHeader /><Rows count={3} /></Panel></div>
        <div className="space-y-6"><Panel className="p-5"><Placeholder className="mb-3 h-4 w-28" /><Placeholder className="h-10 w-full rounded-lg" /></Panel><Panel><PanelHeader /><DetailRows count={6} /></Panel></div>
      </div>
    </LoadingState>
  )
}

export function PortalTicketsSkeleton() {
  return (
    <LoadingState label="tickets">
      <div aria-hidden="true" className="ticket-filters-toolbar mb-3 flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-[var(--crm-sidebar-bg)] p-3 sm:mb-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><Placeholder className="h-9 w-56 rounded-xl" /><Placeholder className="h-9 w-28 rounded-lg" /></div>
        <div className="flex min-w-0 items-center gap-2"><Placeholder className="h-9 w-full max-w-60 rounded-lg" /></div>
      </div>
      <TableSkeleton />
    </LoadingState>
  )
}

function FieldSkeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`space-y-2 ${className}`}><Placeholder className="h-3 w-24" /><Placeholder className="h-10 w-full rounded-lg" /></div>
}

export function PortalTicketFormSkeleton({ editing = false }: { editing?: boolean }) {
  return (
    <LoadingState label={editing ? 'ticket editor' : 'new ticket'}>
      <div aria-hidden="true" className="mx-auto max-w-3xl 2xl:max-w-5xl">
        <div className="mb-6 space-y-3"><Placeholder className="h-8 w-24 rounded-lg" />{editing && <Placeholder className="h-7 w-40" />}</div>
        <div className="content-card space-y-6 p-6">
          <FieldSkeleton className="max-w-sm" />
          {editing ? <FieldSkeleton className="max-w-sm" /> : <div className="space-y-2"><Placeholder className="h-3 w-40" /><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="space-y-2 rounded-lg border border-slate-200 p-3"><Placeholder className="h-4 w-4/5" /><Placeholder className="h-3 w-full" /></div>)}</div></div>}
          <FieldSkeleton /><FieldSkeleton className="max-w-lg" />
          <div className="grid gap-4 sm:grid-cols-2"><FieldSkeleton /><FieldSkeleton /><FieldSkeleton /><FieldSkeleton /></div>
          <FieldSkeleton /><FieldSkeleton />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[0, 1, 2, 3].map(i => <Placeholder key={i} className="h-14 rounded-lg" />)}</div>
          <div className="rounded-lg border border-slate-200 p-4"><Placeholder className="h-4 w-36" /><Placeholder className="mt-2 h-3 w-2/3" /></div>
          <div className="flex justify-end border-t border-slate-100 pt-5"><Placeholder className="h-9 w-28 rounded-lg" /></div>
        </div>
      </div>
    </LoadingState>
  )
}

export function PortalTicketDetailSkeleton() {
  return (
    <LoadingState label="ticket">
      <div aria-hidden="true" className="mb-4 flex items-center justify-between"><Placeholder className="h-8 w-28 rounded-lg" /><div className="flex gap-2"><Placeholder className="h-8 w-16 rounded-lg" /><Placeholder className="h-8 w-8 rounded-lg" /></div></div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px] 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5"><Panel><div className="space-y-4 p-5"><div className="flex flex-wrap items-center gap-2"><Placeholder className="h-5 w-20" /><Placeholder className="h-5 w-20 rounded-full" /><Placeholder className="h-5 w-12 rounded-full" /></div><Placeholder className="h-7 w-3/4" /><div className="space-y-3 border-t border-slate-100 pt-5"><Placeholder className="h-4 w-28" /><Placeholder className="h-20 w-full rounded-xl" /></div></div></Panel><Panel><PanelHeader /><div aria-hidden="true" className="divide-y divide-slate-100">{Array.from({ length: 3 }, (_, i) => <div key={i} className="flex items-center gap-3 px-5 py-3"><Placeholder className="h-4 w-16" /><Placeholder className="h-4 w-2/3" /><Placeholder className="ml-auto h-5 w-12 rounded-full" /></div>)}</div></Panel><Panel><PanelHeader /><Rows count={4} /></Panel></div>
        <div className="space-y-5"><Panel><PanelHeader /><DetailRows count={4} /></Panel><Panel><PanelHeader /><Rows count={2} /></Panel><Panel><PanelHeader /><Rows count={2} /></Panel></div>
      </div>
    </LoadingState>
  )
}
