'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { TaskFilterToolbar } from '@/components/tasks/TaskFilterToolbar'
import { TaskFiltersSkeleton, TaskTabsSkeleton } from '@/components/tasks/TaskPageSkeleton'
import { useTaskSearch } from '@/components/tasks/TaskSearch'
import { getClientProfileImageUrls } from '@/lib/client-profile-image-cache'
import type { AppRole } from '@/types/database'

type Option = { value: string; label: string; avatarUrl?: string | null; imagePath?: string | null; role?: AppRole }

export function TaskFilters({
  clients, people, departments, showScope, showAssigneeFilter, defaultScope = 'mine', assigners, action,
}: {
  clients: Option[]
  people: Option[]
  departments: Option[]
  showScope: boolean
  showAssigneeFilter: boolean
  defaultScope?: 'mine' | 'all'
  assigners: Option[]
  action?: React.ReactNode
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const taskSearch = useTaskSearch()
  const { changeScope, changeFilters, prefetchScope, changeView, prefetchView, scope: activeScope, filters } = taskSearch
  const [searchInput, setSearchInput] = useState('')
  const [clientImageUrls, setClientImageUrls] = useState<Record<string, string>>({})
  const clientOptions = clients.map(client => ({
    ...client,
    avatarUrl: client.imagePath ? clientImageUrls[client.imagePath] ?? null : null,
  }))

  function loadClientImages() {
    const imagePaths = Array.from(new Set(clients.flatMap(client => client.imagePath ? [client.imagePath] : [])))
    if (!imagePaths.length) return
    // The client filter is optional; fetch signed images only when it opens.
    void getClientProfileImageUrls(imagePaths)
      .then(signedUrlByPath => {
        setClientImageUrls(current => ({ ...current, ...signedUrlByPath }))
      })
      .catch(() => {})
  }

  useEffect(() => {
    if (!params.has('q')) return
    const next = new URLSearchParams(params.toString())
    next.delete('q')
    const query = next.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [params, pathname, router])

  function set(key: string, value: string) {
    const next = new URLSearchParams(window.location.search)
    next.delete('q')
    if (value) next.set(key, value)
    else next.delete(key)
    const nextFilters = {
      ...filters,
      status: key === 'status' ? value || 'all' : filters.status,
      client: key === 'client' ? value : filters.client,
      assignee: key === 'assignee' ? value : filters.assignee,
      assignedBy: key === 'assigned_by' ? value : filters.assignedBy,
      department: key === 'dept' ? value : filters.department,
      due: key === 'due' ? value : filters.due,
      dateBy: key === 'date_by' ? value as 'due' | 'assigned' | 'completed' : filters.dateBy,
    }
    changeFilters(nextFilters)
    const url = next.toString()
    window.history.replaceState(null, '', url ? `${pathname}?${url}` : pathname)
  }

  const view = taskSearch.board ? 'board' : 'list'
  const { status, client, assignee, assignedBy, department, due, dateBy } = filters
  const filtered = Boolean(due)
    || status !== 'all' || Boolean(client || assignee || assignedBy || department)

  function setScope(value: 'mine' | 'assigned' | 'all') {
    if (value === activeScope) return
    const next = new URLSearchParams(window.location.search)
    next.delete('q')
    if (value !== 'all') next.delete('assignee')
    if (value !== 'all') next.delete('assigned_by')
    if (value === defaultScope) next.delete('scope')
    else next.set('scope', value)
    const search = next.toString()
    // A scope is a filter on this list, not a separate page in browser history.
    // Next's patched replaceState keeps its router state and URL synchronized.
    window.history.replaceState(window.history.state, '', search ? `${pathname}?${search}` : pathname)
    changeScope(value, {
      status,
      client,
      assignee: value === 'all' ? assignee : '',
      assignedBy: value === 'all' ? assignedBy : '',
      department,
      due,
      dateBy,
      board: view === 'board',
    })
  }

  function setView(value: 'board' | 'list') {
    const nextBoard = value === 'board'
    if (nextBoard === taskSearch.board) return
    const next = new URLSearchParams(window.location.search)
    next.delete('q')
    if (nextBoard) next.delete('view')
    else next.set('view', 'list')
    const search = next.toString()
    window.history.replaceState(window.history.state, '', search ? `${pathname}?${search}` : pathname)
    changeView(nextBoard, {
      status,
      client,
      assignee: activeScope === 'all' ? assignee : '',
      assignedBy: activeScope === 'all' ? assignedBy : '',
      department,
      due,
      dateBy,
      board: nextBoard,
    })
  }

  function clearFilters() {
    const next = new URLSearchParams()
    const currentParams = new URLSearchParams(window.location.search)
    if (currentParams.get('scope')) next.set('scope', currentParams.get('scope')!)
    if (currentParams.get('view')) next.set('view', currentParams.get('view')!)
    taskSearch.setQuery('')
    setSearchInput('')
    const url = next.toString()
    window.history.replaceState(null, '', url ? `${pathname}?${url}` : pathname)
    changeFilters({ status: 'all', client: '', assignee: '', assignedBy: '', department: '', due: '', dateBy: 'due' })
  }

  if (taskSearch.scopeChanging) {
    return (
      <div role="status" aria-label="Loading task controls" className="task-filters-toolbar sticky top-0 z-50 mb-4 space-y-3 rounded-xl border border-slate-200 bg-[var(--crm-sidebar-bg)] p-3 max-sm:mb-2 max-sm:space-y-2 max-sm:rounded-lg max-sm:p-2">
        <TaskTabsSkeleton />
        <TaskFiltersSkeleton board={view === 'board'} scope={activeScope} filtered={filtered} />
      </div>
    )
  }

  return (
    <TaskFilterToolbar
      scope={activeScope}
      onScopeChange={setScope}
      onScopePrefetch={value => prefetchScope(value, {
        status, client, assignee, assignedBy, department, due, dateBy, board: view === 'board',
      })}
      scopeCounts={taskSearch.scopeCounts}
      scopeLoading={taskSearch.scopeChanging}
      showScope={showScope}
      showAssignedScope
      view={view}
      onViewChange={setView}
      onViewPrefetch={value => prefetchView(value === 'board', {
        status, client, assignee: activeScope === 'all' ? assignee : '',
        assignedBy: activeScope === 'all' ? assignedBy : '', department, due, dateBy, board: value === 'board',
      })}
      status={status}
      onStatusChange={value => set('status', value === 'all' ? '' : value)}
      clients={clientOptions.map(({ imagePath: _imagePath, ...client }) => client)}
      client={client}
      onClientChange={value => set('client', value)}
      onClientFilterOpen={loadClientImages}
      showClientFilter
      people={people}
      assignee={assignee}
      onAssigneeChange={value => set('assignee', value)}
      showAssigneeFilter={showAssigneeFilter}
      assigners={assigners}
      assignedBy={assignedBy}
      onAssignedByChange={value => set('assigned_by', value)}
      showAssignedByFilter
      departments={departments}
      department={department}
      onDepartmentChange={value => set('dept', value)}
      due={due}
      dateBy={dateBy}
      onDateByChange={value => set('date_by', value === 'due' ? '' : value)}
      onDateFilterApply={(nextDateBy, nextDue) => {
        const next = new URLSearchParams(window.location.search)
        next.delete('q')
        next.set('due', nextDue)
        if (nextDateBy !== 'due') next.set('date_by', nextDateBy)
        else next.delete('date_by')
        const url = next.toString()
        window.history.replaceState(null, '', url ? `${pathname}?${url}` : pathname)
        changeFilters({ ...filters, due: nextDue, dateBy: nextDateBy })
      }}
      onDateFilterClear={() => {
        const next = new URLSearchParams(window.location.search)
        next.delete('q')
        next.delete('due')
        next.delete('date_by')
        const url = next.toString()
        window.history.replaceState(null, '', url ? `${pathname}?${url}` : pathname)
        changeFilters({ ...filters, due: '', dateBy: 'due' })
      }}
      onDueChange={value => {
        const next = new URLSearchParams(window.location.search)
        next.delete('q')
        if (value) next.set('due', value)
        else {
          next.delete('due')
          next.delete('date_by')
        }
        const url = next.toString()
        window.history.replaceState(null, '', url ? `${pathname}?${url}` : pathname)
        changeFilters({ ...filters, due: value, dateBy: value ? filters.dateBy : 'due' })
      }}
      searchInput={searchInput}
      onSearchInput={setSearchInput}
      onSearch={taskSearch.setQuery}
      filtered={!!filtered}
      onClearFilters={clearFilters}
      action={action}
    />
  )
}
