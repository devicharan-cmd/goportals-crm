'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { TaskFilterToolbar } from '@/components/tasks/TaskFilterToolbar'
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
  const { changeScope, prefetchScope, changeView, prefetchView, scope: activeScope } = taskSearch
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
    // Filter changes are replacements, not navigations. This avoids growing
    // browser history and lets Next keep the current shell while the filtered
    // RSC payload is fetched.
    router.replace(`${pathname}?${next.toString()}`, { scroll: false })
  }

  const view = taskSearch.board ? 'board' : 'list'
  const status = params.get('status') ?? 'all'
  const client = params.get('client') ?? ''
  const assignee = params.get('assignee') ?? ''
  const assignedBy = params.get('assigned_by') ?? ''
  const department = params.get('dept') ?? ''
  const due = params.get('due') ?? ''
  const dateBy = params.get('date_by') === 'assigned' ? 'assigned' : params.get('date_by') === 'completed' ? 'completed' : 'due'
  const filtered = Boolean(searchInput || taskSearch.query)
    || Boolean(due)
    || ['status', 'client', 'assignee', 'assigned_by', 'dept'].some(key => params.get(key))

  useEffect(() => {
    const restoreScopeFromHistory = () => {
      const historyParams = new URLSearchParams(window.location.search)
      const historyScope = historyParams.get('scope')
      const nextScope = historyScope === 'assigned' ? 'assigned' : historyScope === 'all' ? 'all' : 'mine'
      const nextBoard = historyParams.get('view') !== 'list'
      const historyFilters = {
        status: historyParams.get('status') ?? 'all',
        client: historyParams.get('client') ?? '',
        assignee: nextScope === 'all' ? historyParams.get('assignee') ?? '' : '',
        assignedBy: nextScope === 'all' ? historyParams.get('assigned_by') ?? '' : '',
        department: historyParams.get('dept') ?? '',
        due: historyParams.get('due') ?? '',
        dateBy: historyParams.get('date_by') === 'assigned' ? 'assigned' : historyParams.get('date_by') === 'completed' ? 'completed' : 'due',
        board: nextBoard,
      } as const
      if (nextScope !== activeScope) changeScope(nextScope, historyFilters)
      if (nextBoard !== taskSearch.board) changeView(nextBoard, historyFilters)
    }
    window.addEventListener('popstate', restoreScopeFromHistory)
    return () => window.removeEventListener('popstate', restoreScopeFromHistory)
  }, [activeScope, changeScope, changeView, taskSearch.board])

  function setScope(value: 'mine' | 'assigned' | 'all') {
    if (value === activeScope) return
    const next = new URLSearchParams(window.location.search)
    next.delete('q')
    if (value !== 'all') next.delete('assignee')
    if (value !== 'all') next.delete('assigned_by')
    if (value === defaultScope) next.delete('scope')
    else next.set('scope', value)
    const search = next.toString()
    // Next patches history.pushState to start an RSC navigation. Scope data is
    // already loaded by TaskSearchProvider, so use the native history method to
    // keep a shareable/back-button URL without fetching the whole page again.
    History.prototype.pushState.call(window.history, window.history.state, '', search ? `${pathname}?${search}` : pathname)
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
    History.prototype.pushState.call(window.history, window.history.state, '', search ? `${pathname}?${search}` : pathname)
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
    router.replace(`${pathname}?${next.toString()}`, { scroll: false })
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
        router.replace(`${pathname}?${next.toString()}`, { scroll: false })
      }}
      onDateFilterClear={() => {
        const next = new URLSearchParams(window.location.search)
        next.delete('q')
        next.delete('due')
        next.delete('date_by')
        router.replace(`${pathname}?${next.toString()}`, { scroll: false })
      }}
      onDueChange={value => {
        const next = new URLSearchParams(window.location.search)
        next.delete('q')
        if (value) next.set('due', value)
        else {
          next.delete('due')
          next.delete('date_by')
        }
        router.replace(`${pathname}?${next.toString()}`, { scroll: false })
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
