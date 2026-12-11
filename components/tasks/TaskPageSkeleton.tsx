import { TASK_STATUS_OPTIONS } from '@/lib/constants'

type TaskScope = 'mine' | 'assigned' | 'all'

function Placeholder({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`dashboard-skeleton-placeholder block rounded-md ${className}`} />
}

function ScopeTabSkeleton({ width, labelWidth = 'w-16', selected = false }: { width: string; labelWidth?: string; selected?: boolean }) {
  return (
    <div className={`flex h-full shrink-0 items-center gap-1.5 rounded-lg px-2.5 ${selected ? 'bg-slate-200/80' : ''} ${width}`}>
      <Placeholder className="h-3.5 w-3.5 shrink-0 rounded-full" />
      <Placeholder className={`h-3 max-w-full ${labelWidth}`} />
      <Placeholder className="ml-auto h-5 w-5 shrink-0 rounded-full" />
    </div>
  )
}

export function TaskTabsSkeleton() {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div aria-hidden="true" className="flex h-9 min-w-0 items-center gap-px overflow-hidden rounded-lg border border-slate-200 bg-white p-px">
        <ScopeTabSkeleton width="w-[126px]" selected />
        <ScopeTabSkeleton width="w-[150px]" labelWidth="w-20" />
        <ScopeTabSkeleton width="w-[126px]" />
      </div>
      <div aria-hidden="true" className="flex h-9 items-center gap-1 rounded-lg bg-[var(--crm-app-bg)] p-1">
        <Placeholder className="h-7 w-8 rounded-md bg-slate-300/80" />
        <Placeholder className="h-7 w-8 rounded-md bg-slate-100" />
      </div>
      <Placeholder className="ml-auto h-9 w-28 rounded-lg bg-slate-300/80" />
    </div>
  )
}

function TaskSearchSkeleton() {
  return (
    <div aria-hidden="true" className="flex h-9 w-full shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 sm:w-60 sm:max-lg:w-44">
      <Placeholder className="h-4 w-4 shrink-0 rounded-full" />
      <Placeholder className="h-3 w-32 max-w-[70%]" />
    </div>
  )
}

function TaskFilterControlSkeleton({ width, className = '' }: { width: string; className?: string }) {
  return (
    <div aria-hidden="true" className={`flex h-9 shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 max-sm:h-8 ${width} ${className}`}>
      <Placeholder className="h-3 w-16 max-w-[calc(100%-1.5rem)]" />
      <Placeholder className="ml-auto h-3 w-3 shrink-0 rounded-sm" />
    </div>
  )
}

export function TaskFiltersSkeleton({
  board = true,
  scope = 'mine',
  filtered = false,
}: {
  board?: boolean
  scope?: TaskScope
  filtered?: boolean
}) {
  return (
    <div aria-hidden="true" className="task-filters-panel relative z-30 flex flex-nowrap items-center gap-2 overflow-x-auto sm:flex-wrap lg:flex-nowrap max-sm:overflow-visible max-sm:gap-1 max-sm:pb-1">
      <TaskSearchSkeleton />
      <div className="contents sm:flex sm:min-w-0 sm:flex-1 sm:flex-wrap sm:items-center sm:justify-end sm:gap-2 lg:flex-nowrap">
        {filtered && (
          <div className="flex h-9 shrink-0 items-center gap-1 px-2 max-sm:h-8">
            <Placeholder className="h-3 w-3 rounded-full" />
            <Placeholder className="h-3 w-16" />
          </div>
        )}
        {!board && <TaskFilterControlSkeleton width="w-28" />}
        <TaskFilterControlSkeleton width="w-28" />
        {scope !== 'mine' && <TaskFilterControlSkeleton className="task-assignee-filter-skeleton" width="w-32" />}
        {scope === 'all' && <TaskFilterControlSkeleton width="w-32" />}
        <TaskFilterControlSkeleton width="w-32" />
        <TaskFilterControlSkeleton width="w-24" />
      </div>
    </div>
  )
}

function TaskCardSkeleton() {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-2.5 pb-0 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="dashboard-skeleton-placeholder h-3 w-16 rounded" />
        <div className="dashboard-skeleton-placeholder h-5 w-14 rounded-full" />
      </div>
      <div className="dashboard-skeleton-placeholder mt-3 h-4 w-11/12 rounded" />
      <div className="dashboard-skeleton-placeholder mt-2 h-4 w-3/4 rounded" />
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="dashboard-skeleton-placeholder h-3 w-2/5 rounded" />
        <div className="dashboard-skeleton-placeholder h-3 w-16 rounded" />
      </div>
      <div className="mt-2 flex items-center gap-1.5 border-t border-slate-100 px-0 py-1.5">
        <div className="dashboard-skeleton-placeholder h-5 w-5 rounded-full" />
        <div className="dashboard-skeleton-placeholder h-3 w-24 rounded" />
      </div>
    </div>
  )
}

const BOARD_SKELETON_HEADER: Record<string, string> = {
  todo: 'bg-slate-500',
  in_manual_process: 'bg-[#0A6F94]',
  in_system_process: 'bg-sky-500',
  ready_for_review: 'bg-[#1D4B40]',
  client_review: 'bg-amber-500',
  changes_requested: 'bg-orange-500',
  completed: 'bg-[#95C12C]',
  cancelled: 'bg-red-500',
}

export function TaskBoardSkeleton() {
  return (
    <div aria-hidden="true" className="-mx-4 overflow-x-auto overflow-y-hidden px-4 pb-0 sm:mx-0 sm:px-0">
      <div className="grid auto-cols-[minmax(240px,1fr)] grid-flow-col gap-3 max-sm:auto-cols-[minmax(12rem,calc((100vw_-_3rem)_/_2))] max-sm:gap-2 sm:max-lg:auto-cols-[minmax(220px,1fr)] sm:max-lg:gap-2">
        {TASK_STATUS_OPTIONS.map(status => (
          <div key={status.value} className="min-w-0 overflow-hidden rounded-t-xl border border-b-0 border-slate-200 bg-white px-2.5 pt-2.5 max-sm:rounded-t-lg max-sm:px-2 max-sm:pt-2 sm:max-lg:px-2 sm:max-lg:pt-2">
            <div className={`flex h-8 items-center gap-2 rounded-md px-2.5 max-sm:h-7 max-sm:gap-1.5 max-sm:px-2 ${BOARD_SKELETON_HEADER[status.value]}`}>
              <div className="dashboard-skeleton-placeholder h-3 w-3/5 rounded" />
              <div className="dashboard-skeleton-placeholder ml-auto h-5 w-5 shrink-0 rounded-full" />
              <div className="dashboard-skeleton-placeholder h-4 w-1 rounded" />
            </div>
          </div>
        ))}
      </div>
      <div className="grid min-h-[520px] auto-cols-[minmax(240px,1fr)] grid-flow-col gap-3 border-t-0 max-sm:auto-cols-[minmax(12rem,calc((100vw_-_3rem)_/_2))] max-sm:gap-2 sm:max-lg:auto-cols-[minmax(220px,1fr)] sm:max-lg:gap-2">
        {TASK_STATUS_OPTIONS.map(status => (
          <div
            key={status.value}
            className="min-w-0 rounded-b-xl border border-t-0 border-slate-200 bg-white max-sm:rounded-b-lg"
            style={{ backgroundImage: 'radial-gradient(rgba(148,163,184,.24) 1px, transparent 1px)', backgroundSize: '14px 14px' }}
          >
            <div className="flex flex-col gap-2 px-[11px] pb-2.5 pt-2 max-sm:gap-1.5 max-sm:px-[9px] max-sm:pb-2 max-sm:pt-1.5 sm:max-lg:gap-1.5 sm:max-lg:px-[9px] sm:max-lg:pb-2">
              <TaskCardSkeleton />
              <TaskCardSkeleton />
              <TaskCardSkeleton />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function TaskListSkeleton() {
  const columnWidths = [8, 22, 12, 9, 7, 12, 13, 8]

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <table aria-hidden="true" className="hidden w-full table-fixed text-sm md:table">
        <colgroup>
          {columnWidths.map((width, index) => <col key={index} style={{ width: `${width / 91 * 100}%` }} />)}
        </colgroup>
        <thead>
          <tr className="border-b border-slate-100 text-left">
            {columnWidths.map((_, index) => <th key={index} className="px-3 py-3"><Placeholder className="h-3 w-4/5" /></th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {Array.from({ length: 8 }, (_, row) => (
            <tr key={row}>
              <td className="px-3 py-3"><Placeholder className="mx-auto h-3 w-12" /></td>
              <td className="px-3 py-3"><Placeholder className="h-3.5 w-4/5" /></td>
              <td className="px-3 py-3"><Placeholder className="mx-auto h-3 w-4/5" /></td>
              <td className="px-3 py-3"><Placeholder className="mx-auto h-5 w-16 rounded-full" /></td>
              <td className="px-3 py-3"><Placeholder className="mx-auto h-5 w-10 rounded-full" /></td>
              <td className="px-3 py-3"><Placeholder className="mx-auto h-3 w-4/5" /></td>
              <td className="px-3 py-3"><Placeholder className="mx-auto h-7 w-20 rounded-full" /></td>
              <td className="px-3 py-3"><Placeholder className="mx-auto h-3 w-4/5" /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul aria-hidden="true" className="divide-y divide-slate-100 md:hidden">
        {Array.from({ length: 5 }, (_, row) => (
          <li key={row} className="px-4 py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-2">
                <Placeholder className="h-3 w-4/5" />
                <Placeholder className="h-3 w-2/5" />
              </div>
              <Placeholder className="h-5 w-10 shrink-0 rounded-full" />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <Placeholder className="h-5 w-16 rounded-full" />
              <Placeholder className="h-3 w-20" />
              <Placeholder className="ml-auto h-3 w-16" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function TaskPageSkeleton({
  board = true,
  scope = 'mine',
  filtered = false,
}: {
  board?: boolean
  scope?: TaskScope
  filtered?: boolean
}) {
  return (
    <div className="flex flex-col">
      <div className="task-filters-toolbar sticky top-0 z-50 mb-4 space-y-3 rounded-xl border border-slate-200 bg-[var(--crm-sidebar-bg)] p-3 max-sm:mb-2 max-sm:space-y-2 max-sm:rounded-lg max-sm:p-2">
        <TaskTabsSkeleton />
        <TaskFiltersSkeleton board={board} scope={scope} filtered={filtered} />
      </div>
      <TaskResultsSkeleton board={board} />
    </div>
  )
}

export function TaskResultsSkeleton({ board = true }: { board?: boolean }) {
  return board ? <TaskBoardSkeleton /> : <TaskListSkeleton />
}
