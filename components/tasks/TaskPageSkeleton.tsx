import { TASK_STATUS_OPTIONS } from '@/lib/constants'

type TaskScope = 'mine' | 'assigned' | 'all'

function Placeholder({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`block animate-pulse rounded-md bg-slate-200/80 ${className}`} />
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
    <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm animate-pulse">
      <div className="flex items-center justify-between gap-2">
        <div className="h-3 w-16 rounded bg-slate-200" />
        <div className="h-5 w-14 rounded-full bg-slate-100" />
      </div>
      <div className="mt-4 h-4 w-11/12 rounded bg-slate-200" />
      <div className="mt-2 h-4 w-3/4 rounded bg-slate-100" />
      <div className="mt-5 border-t border-slate-100 pt-3">
        <div className="h-3 w-24 rounded bg-slate-100" />
      </div>
    </div>
  )
}

export function TaskBoardSkeleton() {
  return (
    <div className="-mx-4 grid min-h-[520px] auto-cols-[minmax(240px,1fr)] grid-flow-col gap-3 overflow-hidden px-4 pb-4 animate-pulse sm:mx-0 sm:px-0">
      {TASK_STATUS_OPTIONS.map(status => (
        <section key={status.value} className="flex min-w-0 flex-1 flex-col rounded-xl border border-slate-200 bg-white p-2.5">
          <div className="flex h-8 items-center justify-between rounded-md bg-slate-200 px-3">
            <div className="h-3 w-28 rounded bg-white/70" />
            <div className="h-5 w-5 rounded-full bg-white/60" />
          </div>
          <div className="mt-2 flex flex-col gap-2 bg-[radial-gradient(rgba(148,163,184,.24)_1px,transparent_1px)] [background-size:14px_14px] p-1">
            <TaskCardSkeleton />
            <TaskCardSkeleton />
          </div>
        </section>
      ))}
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
