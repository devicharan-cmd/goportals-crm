'use client'

import dynamic from 'next/dynamic'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { searchTaskBoard, searchTasks, type TaskBoardCursors, type TaskBoardStatusCounts } from '@/app/actions/search'
import { searchTaskBoardClient, searchTasksClient } from '@/lib/task-search-client'
import { createClient } from '@/lib/supabase/client'
import { DebouncedSearchInput } from '@/components/shared/DebouncedSearchInput'
import { Button, ButtonLink } from '@/components/ui/button'
import { Alert, Card } from '@/components/ui/primitives'
import { TASK_STATUS_OPTIONS } from '@/lib/constants'
import { cn, errorMessage } from '@/lib/utils'
import { TaskResultsSkeleton } from '@/components/tasks/TaskPageSkeleton'
import { EmptyTaskColumnHint } from '@/components/tasks/EmptyTaskColumnHint'
import { TaskTable } from '@/components/tasks/TaskTable'
import type { AssigneeOption, TaskAssignerInfo, TaskPageCursor } from '@/lib/queries'
import type { AppRole, TaskStatus, TaskSummary } from '@/types/database'

// Keep the board code-split, but let Next render its initial board markup on
// the server. The route-level loading boundary already covers the request;
// disabling SSR here caused the same Kanban skeleton to appear again after
// that boundary finished.
const TaskBoard = dynamic(() => import('@/components/tasks/TaskBoard').then(module => module.TaskBoard), {
  loading: () => <TaskBoardLoadingFallback />,
})

type TaskSearchContextValue = {
  tasks: TaskSummary[]
  names: Record<string, string>
  taskAssigners: Record<string, TaskAssignerInfo>
  scopeCounts: { mine: number | null; assigned: number | null; all: number | null }
  scopeCountError: string
  assignOptions?: AssigneeOption[]
  editableTaskActorId?: string
  editableTaskRole?: AppRole
  query: string
  scope: 'mine' | 'assigned' | 'all'
  scopeChanging: boolean
  status: string
  filters: Omit<TaskSearchFilters, 'board'>
  board: boolean
  searching: boolean
  error: string
  setQuery: (query: string) => void
  changeFilters: (filters: Omit<TaskSearchFilters, 'scope' | 'board'>) => void
  changeScope: (
    scope: 'mine' | 'assigned' | 'all',
    filters: Omit<TaskSearchFilters, 'scope'>,
  ) => void
  prefetchScope: (scope: 'mine' | 'assigned' | 'all', filters: Omit<TaskSearchFilters, 'scope'>) => void
  changeView: (board: boolean, filters: Omit<TaskSearchFilters, 'scope'>) => void
  prefetchView: (board: boolean, filters: Omit<TaskSearchFilters, 'scope'>) => void
  adjustMyTaskCount: (delta: number) => void
  loadMoreTasks: () => void
  hasMoreTasks: boolean
  loadingMoreTasks: boolean
  boardStatusCounts: TaskBoardStatusCounts
  routeEntryKey: number
}

type TaskSearchFilters = {
  status: string
  client: string
  assignee: string
  assignedBy: string
  department: string
  due: string
  dateBy: 'due' | 'assigned' | 'completed'
  board: boolean
}

type TaskSearchSnapshot = {
  tasks: TaskSummary[]
  names: Record<string, string>
  taskAssigners: Record<string, TaskAssignerInfo>
  hasMoreTasks: boolean
  nextTaskCursor: TaskPageCursor | null
  boardHasMoreByStatus: Record<TaskStatus, boolean>
  boardCursorsByStatus: TaskBoardCursors
  boardStatusCounts: TaskBoardStatusCounts
  listTotalCount: number | null
}

type TaskSearchResult = Awaited<ReturnType<typeof searchTaskBoard>> | Awaited<ReturnType<typeof searchTasks>>

function taskSearchCacheKey(
  query: string,
  scope: 'mine' | 'assigned' | 'all',
  filters: Omit<TaskSearchFilters, 'scope'>,
) {
  return JSON.stringify([query, scope, filters.status, filters.client, filters.assignee, filters.assignedBy, filters.department, filters.due, filters.dateBy, filters.board])
}

function isMissingTaskRpc(error: unknown, functionName: string) {
  const rpcError = error as { code?: string; message?: string }
  return rpcError.code === 'PGRST202'
    || rpcError.code === '42883'
    || Boolean(rpcError.message?.includes(functionName) && rpcError.message.includes('schema cache'))
}

const TaskSearchContext = createContext<TaskSearchContextValue | null>(null)

const emptyBoardHasMore = Object.fromEntries(TASK_STATUS_OPTIONS.map(option => [option.value, false])) as Record<TaskStatus, boolean>
const emptyBoardStatusCounts = Object.fromEntries(TASK_STATUS_OPTIONS.map(option => [option.value, 0])) as TaskBoardStatusCounts

export function TaskSearchProvider({
  initialTasks,
  initialNames,
  initialTaskAssigners,
  initialHasMoreTasks,
  initialTaskCursor,
  initialBoardState,
  initialScopeCounts,
  initialScopeCountError,
  assignOptions,
  editableTaskActorId,
  editableTaskRole,
  scope,
  status,
  client,
  assignee,
  assignedBy,
  department,
  due,
  dateBy,
  board,
  children,
}: {
  initialTasks: TaskSummary[]
  initialNames: Record<string, string>
  initialTaskAssigners: Record<string, TaskAssignerInfo>
  initialHasMoreTasks: boolean
  initialTaskCursor: TaskPageCursor | null
  initialBoardState?: {
    hasMoreByStatus: Record<TaskStatus, boolean>
    cursorsByStatus: TaskBoardCursors
    statusCounts: TaskBoardStatusCounts
  }
  initialScopeCounts: { mine: number | null; assigned: number | null; all: number | null }
  initialScopeCountError: string
  assignOptions?: AssigneeOption[]
  editableTaskActorId?: string
  editableTaskRole?: AppRole
  scope: 'mine' | 'assigned' | 'all'
  status: string
  client: string
  assignee: string
  assignedBy: string
  department: string
  due: string
  dateBy: 'due' | 'assigned' | 'completed'
  board: boolean
  children: React.ReactNode
}) {
  const router = useRouter()
  const pathname = usePathname()
  const previousPathname = useRef(pathname)
  const [routeEntryKey, setRouteEntryKey] = useState(0)
  const urlParams = useSearchParams()
  const urlQuery = urlParams.toString()
  const [query, setQuery] = useState('')
  const [currentFilters, setCurrentFilters] = useState<Omit<TaskSearchFilters, 'board'>>({ status, client, assignee, assignedBy, department, due, dateBy })
  const [tasks, setTasks] = useState(initialTasks)
  const [names, setNames] = useState(initialNames)
  const [taskAssigners, setTaskAssigners] = useState(initialTaskAssigners)
  const [activeScope, setActiveScope] = useState(scope)
  const [activeBoard, setActiveBoard] = useState(board)
  const [scopeFilterOverrides, setScopeFilterOverrides] = useState<Omit<TaskSearchFilters, 'scope'> | null>(null)
  const [hasMoreTasks, setHasMoreTasks] = useState(initialHasMoreTasks)
  const [nextTaskCursor, setNextTaskCursor] = useState(initialTaskCursor)
  const [boardHasMoreByStatus, setBoardHasMoreByStatus] = useState<Record<TaskStatus, boolean>>(initialBoardState?.hasMoreByStatus ?? emptyBoardHasMore)
  const [boardCursorsByStatus, setBoardCursorsByStatus] = useState<TaskBoardCursors>(initialBoardState?.cursorsByStatus ?? {})
  const [boardStatusCounts, setBoardStatusCounts] = useState<TaskBoardStatusCounts>(initialBoardState?.statusCounts ?? emptyBoardStatusCounts)
  const [listTotalCount, setListTotalCount] = useState<number | null>(null)
  const [loadingMoreTasks, setLoadingMoreTasks] = useState(false)
  const [serverScopeCounts, setServerScopeCounts] = useState(initialScopeCounts)
  const [pendingMyTaskCountDelta, setPendingMyTaskCountDelta] = useState(0)
  const [scopeCountError, setScopeCountError] = useState(initialScopeCountError)
  const [searching, setSearching] = useState(false)
  const [scopeChanging, setScopeChanging] = useState(false)
  const [error, setError] = useState('')
  const taskRequestId = useRef(0)
  const scopeCountRequestId = useRef(0)
  const keepResultsForScopeChange = useRef(false)
  const scopeCache = useRef(new Map<string, TaskSearchSnapshot>())
  const scopeRequests = useRef(new Map<string, Promise<TaskSearchResult>>())
  const activeScopeRef = useRef(activeScope)
  const activeBoardRef = useRef(activeBoard)
  const currentFiltersRef = useRef(currentFilters)
  const previousServerMineCount = useRef(initialScopeCounts.mine)
  useEffect(() => {
    if (pathname === '/tasks' && previousPathname.current !== '/tasks') {
      setRouteEntryKey(key => key + 1)
    }
    previousPathname.current = pathname
  }, [pathname])
  const { all: initialAllCount, assigned: initialAssignedCount, mine: initialMineCount } = initialScopeCounts
  const refreshScopeCounts = useCallback(async () => {
    const requestId = ++scopeCountRequestId.current
    try {
      const { data, error } = await createClient().rpc('staff_task_scope_counts')
      if (error) throw new Error(error.message)
      const row = data?.[0]
      if (!row) throw new Error('Task scope counts returned no results')
      const counts = {
        mine: Number(row.mine_active_count),
        assigned: Number(row.assigned_by_me_count),
        all: Number(row.all_visible_count),
      }
      if (scopeCountRequestId.current !== requestId) return
      const previousMineCount = previousServerMineCount.current
      previousServerMineCount.current = counts.mine
      setServerScopeCounts(current => ({
        mine: counts.mine,
        assigned: counts.assigned,
        all: initialAllCount ?? counts.all,
      }))
      setPendingMyTaskCountDelta(current => (
        current !== 0 && (previousMineCount === null || counts.mine === previousMineCount + current)
          ? 0
          : current
      ))
      setScopeCountError('')
    } catch (loadError) {
      if (scopeCountRequestId.current === requestId) setScopeCountError(errorMessage(loadError))
    }
  }, [initialAllCount])

  // The app shell owns the task Realtime subscription and refreshes this page.
  // Invalidate local tab/view snapshots from that same event so switching tabs
  // cannot reuse task data from before the refresh.
  useEffect(() => {
    let workflowRefreshTimer: ReturnType<typeof setTimeout> | null = null
    const onTaskChange = (event: Event) => {
      scopeCache.current.clear()
      const changedTask = (event as CustomEvent<{ nextStatus?: string | null; taskGroupId?: string | null }>).detail
      // Completing a grouped copy also activates the next copy in a
      // database trigger. Realtime can deliver the completion event before
      // that follow-up update is visible to the server-rendered list, so
      // perform one bounded follow-up refresh only for this handoff.
      if (changedTask?.nextStatus === 'completed' && changedTask.taskGroupId) {
        if (workflowRefreshTimer) clearTimeout(workflowRefreshTimer)
        workflowRefreshTimer = setTimeout(() => {
          workflowRefreshTimer = null
          router.refresh()
        }, 650)
      }
    }
    window.addEventListener('gp:tasks-changed', onTaskChange)
    return () => {
      window.removeEventListener('gp:tasks-changed', onTaskChange)
      if (workflowRefreshTimer) clearTimeout(workflowRefreshTimer)
    }
  }, [router])

  useEffect(() => {
    setServerScopeCounts(current => ({
      mine: initialMineCount ?? current.mine,
      assigned: initialAssignedCount ?? current.assigned,
      all: initialAllCount ?? current.all,
    }))
    if (initialMineCount !== null) {
      const previousMineCount = previousServerMineCount.current
      previousServerMineCount.current = initialMineCount
      if (pendingMyTaskCountDelta !== 0 && previousMineCount !== null
        && initialMineCount === previousMineCount + pendingMyTaskCountDelta) {
        setPendingMyTaskCountDelta(0)
      }
    }
  }, [initialAllCount, initialAssignedCount, initialMineCount, pendingMyTaskCountDelta])

  useEffect(() => {
    if (initialMineCount !== null && initialAssignedCount !== null && initialAllCount !== null) return
    void refreshScopeCounts()
    return () => { scopeCountRequestId.current += 1 }
  }, [initialAllCount, initialAssignedCount, initialMineCount, refreshScopeCounts])

  useEffect(() => {
    if (scope === activeScope && board === activeBoard && scopeFilterOverrides) setScopeFilterOverrides(null)
  }, [activeBoard, activeScope, board, scope, scopeFilterOverrides])

  useEffect(() => {
    const requestId = ++taskRequestId.current
    let active = true
    setLoadingMoreTasks(false)
    const filters = { ...(scopeFilterOverrides ?? { ...currentFilters, board: activeBoard }) }
    const cacheKey = taskSearchCacheKey(query, activeScope, filters)
    const matchesInitialFilters = currentFilters.status === status && currentFilters.client === client
      && currentFilters.assignee === assignee && currentFilters.assignedBy === assignedBy
      && currentFilters.department === department && currentFilters.due === due && currentFilters.dateBy === dateBy
    if (!query && activeScope === scope && activeBoard === board && matchesInitialFilters && !scopeFilterOverrides) {
      const snapshot: TaskSearchSnapshot = {
        tasks: initialTasks,
        names: initialNames,
        taskAssigners: initialTaskAssigners,
        hasMoreTasks: initialHasMoreTasks,
        nextTaskCursor: initialTaskCursor,
        boardHasMoreByStatus: initialBoardState?.hasMoreByStatus ?? emptyBoardHasMore,
        boardCursorsByStatus: initialBoardState?.cursorsByStatus ?? {},
        boardStatusCounts: initialBoardState?.statusCounts ?? emptyBoardStatusCounts,
        listTotalCount: null,
      }
      scopeCache.current.set(cacheKey, snapshot)
      setTasks(snapshot.tasks)
      setNames(snapshot.names)
      setTaskAssigners(snapshot.taskAssigners)
      setHasMoreTasks(snapshot.hasMoreTasks)
      setNextTaskCursor(snapshot.nextTaskCursor)
      setBoardHasMoreByStatus(snapshot.boardHasMoreByStatus)
      setBoardCursorsByStatus(snapshot.boardCursorsByStatus)
      setBoardStatusCounts(snapshot.boardStatusCounts)
      setListTotalCount(snapshot.listTotalCount)
      setSearching(false)
      setScopeChanging(false)
      setError('')
      return () => {
        active = false
        if (taskRequestId.current === requestId) taskRequestId.current += 1
      }
    }

    const cached = scopeCache.current.get(cacheKey)
    if (cached) {
      setTasks(cached.tasks)
      setNames(cached.names)
      setTaskAssigners(cached.taskAssigners)
      setHasMoreTasks(cached.hasMoreTasks)
      setNextTaskCursor(cached.nextTaskCursor)
      setBoardHasMoreByStatus(cached.boardHasMoreByStatus)
      setBoardCursorsByStatus(cached.boardCursorsByStatus)
      setBoardStatusCounts(cached.boardStatusCounts)
      setListTotalCount(cached.listTotalCount)
      setSearching(false)
      setScopeChanging(false)
      setError('')
      return () => {
        active = false
        if (taskRequestId.current === requestId) taskRequestId.current += 1
      }
    }

    setSearching(true)
    const keepPreviousResults = keepResultsForScopeChange.current
    keepResultsForScopeChange.current = false
    // Show the shared loading state for the full request. Uncached tab changes
    // clear their old rows in changeScope, so hiding the skeleton here made
    // that cleared board look like a real empty result until the RPC returned.
    setScopeChanging(true)
    if (!keepPreviousResults) {
      setTasks([])
      setHasMoreTasks(false)
      setNextTaskCursor(null)
      setBoardHasMoreByStatus(emptyBoardHasMore)
      setBoardCursorsByStatus({})
      setBoardStatusCounts(emptyBoardStatusCounts)
      setListTotalCount(null)
    }
    setError('')
    let search = scopeRequests.current.get(cacheKey)
    if (!search) {
      search = (activeBoard
        ? searchTaskBoardClient(query, { ...filters, scope: activeScope }, editableTaskActorId).catch(error => {
            if (isMissingTaskRpc(error, 'staff_task_board_initial_pages_fast')) {
              return searchTaskBoard(query, { ...filters, scope: activeScope })
            }
            throw error
          })
        : searchTasksClient(query, { ...filters, scope: activeScope }, null, editableTaskActorId).catch(error => {
            if (isMissingTaskRpc(error, 'staff_task_list_page')) {
              return searchTasks(query, { ...filters, scope: activeScope })
            }
            throw error
          }))
      scopeRequests.current.set(cacheKey, search)
      const currentSearch = search
      const clearCurrentRequest = () => {
        if (scopeRequests.current.get(cacheKey) === currentSearch) scopeRequests.current.delete(cacheKey)
      }
      void search.then(clearCurrentRequest, clearCurrentRequest)
    }
    void search
      .then(result => {
        if (!active) return
        const snapshot: TaskSearchSnapshot = {
          tasks: result.tasks,
          names: { ...initialNames, ...result.names },
          taskAssigners: { ...initialTaskAssigners, ...result.taskAssigners },
          hasMoreTasks: false,
          nextTaskCursor: null,
          boardHasMoreByStatus: emptyBoardHasMore,
          boardCursorsByStatus: {},
          boardStatusCounts: emptyBoardStatusCounts,
          listTotalCount: null,
        }
        if (activeBoard) {
          const boardResult = result as Awaited<ReturnType<typeof searchTaskBoard>>
          snapshot.boardHasMoreByStatus = boardResult.hasMoreByStatus
          snapshot.boardCursorsByStatus = boardResult.nextCursorsByStatus
          snapshot.boardStatusCounts = boardResult.statusCounts
          snapshot.hasMoreTasks = Object.values(boardResult.hasMoreByStatus).some(Boolean)
        } else {
          const listResult = result as Awaited<ReturnType<typeof searchTasks>>
          snapshot.hasMoreTasks = listResult.hasMore
          snapshot.nextTaskCursor = listResult.nextCursor
          snapshot.listTotalCount = listResult.totalCount
        }
        scopeCache.current.set(cacheKey, snapshot)
        setTasks(snapshot.tasks)
        setNames(snapshot.names)
        setTaskAssigners(snapshot.taskAssigners)
        setHasMoreTasks(snapshot.hasMoreTasks)
        setNextTaskCursor(snapshot.nextTaskCursor)
        setBoardHasMoreByStatus(snapshot.boardHasMoreByStatus)
        setBoardCursorsByStatus(snapshot.boardCursorsByStatus)
        setBoardStatusCounts(snapshot.boardStatusCounts)
        setListTotalCount(snapshot.listTotalCount)
      })
      .catch(searchError => {
        if (active) setError(errorMessage(searchError))
      })
      .finally(() => {
        if (active) {
          setSearching(false)
          setScopeChanging(false)
        }
      })

    return () => {
      active = false
      if (taskRequestId.current === requestId) taskRequestId.current += 1
    }
  }, [activeBoard, activeScope, assignee, assignedBy, board, client, currentFilters, dateBy, department, due, editableTaskActorId, initialBoardState, initialHasMoreTasks, initialNames, initialTaskAssigners, initialTaskCursor, initialTasks, query, scope, scopeFilterOverrides, status])

  const handleSearch = useCallback((value: string) => setQuery(value), [])
  const changeFilters = useCallback((nextFilters: Omit<TaskSearchFilters, 'scope' | 'board'>) => {
    setCurrentFilters(nextFilters)
    setScopeFilterOverrides(null)
  }, [])
  const changeScope = useCallback((
    nextScope: 'mine' | 'assigned' | 'all',
    filters: Omit<TaskSearchFilters, 'scope'>,
  ) => {
    if (nextScope === activeScope) return
    const nextFilters = nextScope === scope && activeBoard === board
      ? null
      : { ...filters, board: activeBoard }
    setCurrentFilters(filters)
    const nextCacheKey = taskSearchCacheKey(query, nextScope, nextFilters ?? {
      status, client, assignee, assignedBy, department, due, dateBy, board: activeBoard,
    })
    const cached = scopeCache.current.get(nextCacheKey)
    setActiveScope(nextScope)
    setScopeFilterOverrides(nextFilters)
    keepResultsForScopeChange.current = !cached
    setScopeChanging(!cached)
    if (cached) {
      setTasks(cached.tasks)
      setNames(cached.names)
      setTaskAssigners(cached.taskAssigners)
      setHasMoreTasks(cached.hasMoreTasks)
      setNextTaskCursor(cached.nextTaskCursor)
      setBoardHasMoreByStatus(cached.boardHasMoreByStatus)
      setBoardCursorsByStatus(cached.boardCursorsByStatus)
      setBoardStatusCounts(cached.boardStatusCounts)
      setListTotalCount(cached.listTotalCount)
    } else {
      setTasks([])
      setHasMoreTasks(false)
      setNextTaskCursor(null)
      setBoardHasMoreByStatus(emptyBoardHasMore)
      setBoardCursorsByStatus({})
      setBoardStatusCounts(emptyBoardStatusCounts)
      setListTotalCount(null)
    }
    setError('')
  }, [activeBoard, activeScope, board, scope, query, status, client, assignee, assignedBy, department, due, dateBy])
  const prefetch = useCallback((nextScope: 'mine' | 'assigned' | 'all', filters: Omit<TaskSearchFilters, 'scope'>) => {
    if (nextScope === activeScope && filters.board === activeBoard) return
    const cacheKey = taskSearchCacheKey(query, nextScope, filters)
    if (scopeCache.current.has(cacheKey) || scopeRequests.current.has(cacheKey)) return
    const nextFilters = { ...filters, scope: nextScope }
    const search = (filters.board
      ? searchTaskBoardClient(query, nextFilters, editableTaskActorId).catch(error => {
          if (isMissingTaskRpc(error, 'staff_task_board_initial_pages_fast')) return searchTaskBoard(query, nextFilters)
          throw error
        })
      : searchTasksClient(query, nextFilters, null, editableTaskActorId).catch(error => {
          if (isMissingTaskRpc(error, 'staff_task_list_page')) return searchTasks(query, nextFilters)
          throw error
        })) as Promise<TaskSearchResult>
    scopeRequests.current.set(cacheKey, search)
    void search.then(result => {
      const snapshot: TaskSearchSnapshot = {
        tasks: result.tasks,
        names: { ...initialNames, ...result.names },
        taskAssigners: { ...initialTaskAssigners, ...result.taskAssigners },
        hasMoreTasks: false,
        nextTaskCursor: null,
        boardHasMoreByStatus: emptyBoardHasMore,
        boardCursorsByStatus: {},
        boardStatusCounts: emptyBoardStatusCounts,
        listTotalCount: null,
      }
      if (filters.board) {
        const boardResult = result as Awaited<ReturnType<typeof searchTaskBoard>>
        snapshot.boardHasMoreByStatus = boardResult.hasMoreByStatus
        snapshot.boardCursorsByStatus = boardResult.nextCursorsByStatus
        snapshot.boardStatusCounts = boardResult.statusCounts
        snapshot.hasMoreTasks = Object.values(boardResult.hasMoreByStatus).some(Boolean)
      } else {
        const listResult = result as Awaited<ReturnType<typeof searchTasks>>
        snapshot.hasMoreTasks = listResult.hasMore
        snapshot.nextTaskCursor = listResult.nextCursor
        snapshot.listTotalCount = listResult.totalCount
      }
      scopeCache.current.set(cacheKey, snapshot)
    }).catch(() => {}).finally(() => {
      if (scopeRequests.current.get(cacheKey) === search) scopeRequests.current.delete(cacheKey)
    })
  }, [activeBoard, activeScope, editableTaskActorId, initialNames, initialTaskAssigners, query])
  const prefetchScope = useCallback((nextScope: 'mine' | 'assigned' | 'all', filters: Omit<TaskSearchFilters, 'scope'>) => {
    prefetch(nextScope, { ...filters, board: activeBoard })
  }, [activeBoard, prefetch])
  const changeView = useCallback((nextBoard: boolean, filters: Omit<TaskSearchFilters, 'scope'>) => {
    if (nextBoard === activeBoard) return
    const nextFilters = nextBoard === board && activeScope === scope
      ? null
      : { ...filters, board: nextBoard }
    setCurrentFilters(filters)
    const nextCacheKey = taskSearchCacheKey(query, activeScope, nextFilters ?? {
      status, client, assignee, assignedBy, department, due, dateBy, board: nextBoard,
    })
    const cached = scopeCache.current.get(nextCacheKey)
    setActiveBoard(nextBoard)
    setScopeFilterOverrides(nextFilters)
    setScopeChanging(!cached)
    if (cached) {
      setTasks(cached.tasks)
      setNames(cached.names)
      setTaskAssigners(cached.taskAssigners)
      setHasMoreTasks(cached.hasMoreTasks)
      setNextTaskCursor(cached.nextTaskCursor)
      setBoardHasMoreByStatus(cached.boardHasMoreByStatus)
      setBoardCursorsByStatus(cached.boardCursorsByStatus)
      setBoardStatusCounts(cached.boardStatusCounts)
      setListTotalCount(cached.listTotalCount)
    } else {
      setTasks([])
      setHasMoreTasks(false)
      setNextTaskCursor(null)
      setBoardHasMoreByStatus(emptyBoardHasMore)
      setBoardCursorsByStatus({})
      setBoardStatusCounts(emptyBoardStatusCounts)
      setListTotalCount(null)
    }
    setError('')
  }, [activeBoard, activeScope, board, scope, query, status, client, assignee, assignedBy, department, due, dateBy])
  const prefetchView = useCallback((nextBoard: boolean, filters: Omit<TaskSearchFilters, 'scope'>) => {
    prefetch(activeScope, { ...filters, board: nextBoard })
  }, [activeScope, prefetch])
  // App Router can restore this provider from its cache when leaving a task.
  // Reconcile both the selected tab and its rows with the actual history URL.
  useEffect(() => {
    activeScopeRef.current = activeScope
    activeBoardRef.current = activeBoard
    currentFiltersRef.current = currentFilters
  }, [activeScope, activeBoard, currentFilters])

  useEffect(() => {
    const params = new URLSearchParams(urlQuery)
    const nextScope = params.get('scope') === 'assigned' ? 'assigned' : params.get('scope') === 'all' ? 'all' : 'mine'
    const nextBoard = params.get('view') !== 'list'
    const nextFilters = {
      status: params.get('status') ?? 'all',
      client: params.get('client') ?? '',
      assignee: nextScope !== 'mine' ? params.get('assignee') ?? '' : '',
      assignedBy: nextScope === 'all' ? params.get('assigned_by') ?? '' : '',
      department: params.get('dept') ?? '',
      due: params.get('due') ?? '',
      dateBy: params.get('date_by') === 'assigned' ? 'assigned' as const : params.get('date_by') === 'completed' ? 'completed' as const : 'due' as const,
    }
    const current = currentFiltersRef.current
    if (
      nextScope === activeScopeRef.current
      && nextBoard === activeBoardRef.current
      && nextFilters.status === current.status
      && nextFilters.client === current.client
      && nextFilters.assignee === current.assignee
      && nextFilters.assignedBy === current.assignedBy
      && nextFilters.department === current.department
      && nextFilters.due === current.due
      && nextFilters.dateBy === current.dateBy
    ) return
    setActiveScope(nextScope)
    setActiveBoard(nextBoard)
    setCurrentFilters(nextFilters)
    setScopeFilterOverrides(nextScope === scope && nextBoard === board ? null : { ...nextFilters, board: nextBoard })
    setScopeChanging(true)
    setTasks([])
  }, [urlQuery, scope, board])
  const adjustMyTaskCount = useCallback((delta: number) => {
    if (delta === 0) return
    setPendingMyTaskCountDelta(current => current + delta)
  }, [])
  const loadMoreTasks = useCallback(() => {
    if (loadingMoreTasks || searching || !hasMoreTasks) return
    const requestId = taskRequestId.current
    setLoadingMoreTasks(true)
    setError('')
    const filters = scopeFilterOverrides ?? { ...currentFilters, board: activeBoard }
    const cacheKey = taskSearchCacheKey(query, activeScope, filters)
    const updateScopeCache = (patch: Partial<TaskSearchSnapshot>) => {
      const cached = scopeCache.current.get(cacheKey)
      if (cached) scopeCache.current.set(cacheKey, { ...cached, ...patch })
    }
    const statusesToLoad = TASK_STATUS_OPTIONS
      .map(option => option.value)
      .filter(status => boardHasMoreByStatus[status] && boardCursorsByStatus[status])
    if (activeBoard && statusesToLoad.length === 0) {
      setLoadingMoreTasks(false)
      setHasMoreTasks(false)
      return
    }
    const search = activeBoard
      ? searchTaskBoard(query, { ...filters, scope: activeScope }, boardCursorsByStatus, statusesToLoad, false)
      : searchTasks(query, { ...filters, scope: activeScope }, nextTaskCursor)
    void search
      .then(result => {
        if (taskRequestId.current !== requestId) return
        setTasks(current => {
          const existingIds = new Set(current.map(task => task.id))
          const nextTasks = [...current, ...result.tasks.filter(task => !existingIds.has(task.id))]
          updateScopeCache({ tasks: nextTasks })
          return nextTasks
        })
        setNames(current => {
          const nextNames = { ...current, ...result.names }
          updateScopeCache({ names: nextNames })
          return nextNames
        })
        setTaskAssigners(current => {
          const nextAssigners = { ...current, ...result.taskAssigners }
          updateScopeCache({ taskAssigners: nextAssigners })
          return nextAssigners
        })
        if (activeBoard) {
          const boardResult = result as Awaited<ReturnType<typeof searchTaskBoard>>
          setBoardHasMoreByStatus(current => ({
            ...current,
            ...Object.fromEntries(statusesToLoad.map(status => [status, boardResult.hasMoreByStatus[status]])),
          }))
          setBoardCursorsByStatus(current => ({
            ...current,
            ...Object.fromEntries(statusesToLoad.map(status => [status, boardResult.nextCursorsByStatus[status]])),
          }))
          const nextHasMoreByStatus = {
            ...boardHasMoreByStatus,
            ...Object.fromEntries(statusesToLoad.map(status => [status, boardResult.hasMoreByStatus[status]])),
          }
          const nextCursorsByStatus = {
            ...boardCursorsByStatus,
            ...Object.fromEntries(statusesToLoad.map(status => [status, boardResult.nextCursorsByStatus[status]])),
          }
          const nextHasMore = Object.values(nextHasMoreByStatus).some(Boolean)
          updateScopeCache({
            boardHasMoreByStatus: nextHasMoreByStatus,
            boardCursorsByStatus: nextCursorsByStatus,
            hasMoreTasks: nextHasMore,
          })
          setHasMoreTasks(nextHasMore)
        } else {
          const listResult = result as Awaited<ReturnType<typeof searchTasks>>
          updateScopeCache({ hasMoreTasks: listResult.hasMore, nextTaskCursor: listResult.nextCursor })
          setHasMoreTasks(listResult.hasMore)
          setNextTaskCursor(listResult.nextCursor)
        }
      })
      .catch(loadError => {
        if (taskRequestId.current === requestId) setError(errorMessage(loadError))
      })
      .finally(() => {
        if (taskRequestId.current === requestId) setLoadingMoreTasks(false)
      })
  }, [activeBoard, activeScope, boardCursorsByStatus, boardHasMoreByStatus, currentFilters, hasMoreTasks, loadingMoreTasks, nextTaskCursor, query, scopeFilterOverrides, searching])
  const hasBoardFilters = Boolean(
    query.trim() || currentFilters.client || currentFilters.assignee
    || currentFilters.assignedBy || currentFilters.department || currentFilters.due,
  )
  const filteredBoardTaskCount = Object.values(boardStatusCounts).reduce((total, count) => total + count, 0)
  const scopeCounts = {
    ...serverScopeCounts,
    all: activeScope === 'all' && hasBoardFilters
      ? activeBoard ? filteredBoardTaskCount : listTotalCount
      : serverScopeCounts.all,
    mine: serverScopeCounts.mine === null
      ? null
      : Math.max(0, serverScopeCounts.mine + pendingMyTaskCountDelta),
  }
  const value: TaskSearchContextValue = {
    tasks, names, taskAssigners, scopeCounts, scopeCountError, assignOptions, editableTaskActorId, editableTaskRole, query, scope: activeScope, scopeChanging,
    status: currentFilters.status, filters: currentFilters, board: activeBoard, searching, error, setQuery: handleSearch, changeFilters, changeScope, prefetchScope, changeView, prefetchView, adjustMyTaskCount, loadMoreTasks,
    hasMoreTasks, loadingMoreTasks, boardStatusCounts, routeEntryKey,
  }

  return <TaskSearchContext.Provider value={value}>{children}</TaskSearchContext.Provider>
}

export function TaskPageEntrance({ children }: { children: React.ReactNode }) {
  const search = useTaskSearch()
  return <div key={search.routeEntryKey} className="task-search-page task-page-entrance">{children}</div>
}

export function TaskSearchField({
  value,
  onValueChange,
}: {
  value: string
  onValueChange: (value: string) => void
}) {
  const search = useTaskSearch()
  return (
    <DebouncedSearchInput
      placeholder="Search title or GP-1024…"
      className="w-full"
      ariaLabel="Search tasks"
      value={value}
      onValueChange={onValueChange}
      onSearch={search.setQuery}
    />
  )
}

export function EmptyTaskBoard() {
  const boardRef = useRef<HTMLDivElement>(null)
  const headerColors: Record<TaskStatus, string> = {
    todo: 'bg-slate-500',
    in_manual_process: 'bg-[#0A6F94]',
    in_system_process: 'bg-sky-500',
    ready_for_review: 'bg-[#1D4B40]',
    client_review: 'bg-amber-500',
    changes_requested: 'bg-orange-500',
    completed: 'bg-[#95C12C]',
    cancelled: 'bg-red-500',
  }

  useLayoutEffect(() => {
    const board = boardRef.current
    const scrollRoot = board?.closest<HTMLElement>('.app-main')
    const pageMain = board?.closest<HTMLElement>('.app-page-main')
    const toolbar = scrollRoot?.querySelector<HTMLElement>('.task-filters-toolbar')
    if (!board || !scrollRoot) return

    const syncBoardHeight = () => {
      const viewportBottom = Math.min(window.innerHeight, scrollRoot.getBoundingClientRect().bottom)
      const bottomGutter = pageMain ? Number.parseFloat(getComputedStyle(pageMain).paddingBottom) || 0 : 0
      board.style.height = `${Math.max(200, viewportBottom - board.getBoundingClientRect().top - bottomGutter)}px`
    }

    syncBoardHeight()
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncBoardHeight)
    resizeObserver?.observe(scrollRoot)
    if (toolbar) resizeObserver?.observe(toolbar)
    window.addEventListener('resize', syncBoardHeight)

    return () => {
      resizeObserver?.disconnect()
      window.removeEventListener('resize', syncBoardHeight)
      board.style.removeProperty('height')
    }
  }, [])

  return (
    <div ref={boardRef} className="task-board-entrance task-board-empty -mx-4 grid min-h-[200px] grid-rows-[minmax(0,1fr)] auto-cols-[minmax(240px,1fr)] grid-flow-col gap-3 overflow-x-auto overflow-y-hidden px-4 pb-0 max-sm:auto-cols-[minmax(12rem,calc((100vw_-_3rem)_/_2))] max-sm:gap-2 max-sm:pb-0 sm:mx-0 sm:max-lg:auto-cols-[minmax(220px,1fr)] sm:max-lg:gap-2 sm:px-0 2xl:auto-cols-[minmax(240px,1fr)]">
      {TASK_STATUS_OPTIONS.map(status => (
        <section key={status.value} className="task-board-column flex min-w-0 flex-1 flex-col rounded-xl border border-slate-200 bg-white p-2.5 max-sm:rounded-lg max-sm:p-2 sm:max-lg:p-2">
          <div className={cn('flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 text-white max-sm:h-7 max-sm:gap-1.5 max-sm:px-2', headerColors[status.value])}>
            <h3 className="min-w-0 flex-1 truncate text-xs font-semibold !text-white">{status.label}</h3>
            <div className="ml-auto flex shrink-0 items-center gap-0.5">
              <span className="inline-flex aspect-square min-w-5 items-center justify-center rounded-full bg-white/20 p-0.5 text-[11px] font-semibold leading-none text-white">0</span>
              <button type="button" aria-label={`${status.label} options`} className="-mr-1 inline-flex h-5 w-5 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md text-white/90 transition-colors hover:bg-white/20 hover:text-white">
                <span className="h-0.5 w-0.5 rounded-full bg-current" />
                <span className="h-0.5 w-0.5 rounded-full bg-current" />
                <span className="h-0.5 w-0.5 rounded-full bg-current" />
              </button>
            </div>
          </div>
          <div
            className="mt-2 min-h-28 flex-1 bg-white max-sm:mt-1.5"
            style={{ backgroundImage: 'radial-gradient(rgba(148,163,184,.24) 1px, transparent 1px)', backgroundSize: '14px 14px' }}
          >
            <EmptyTaskColumnHint />
          </div>
        </section>
      ))}
    </div>
  )
}

export function TaskSearchResults() {
  const search = useTaskSearch()
  const boardLoadSentinelRef = useRef<HTMLDivElement>(null)
  const { board, hasMoreTasks, loadingMoreTasks, searching, loadMoreTasks } = search

  useEffect(() => {
    if (!board || !hasMoreTasks || loadingMoreTasks || searching) return
    const sentinel = boardLoadSentinelRef.current
    if (!sentinel) return
    const scrollRoot = document.querySelector<HTMLElement>('.app-main')
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) loadMoreTasks()
    }, { root: scrollRoot, rootMargin: '0px 0px 280px' })
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [board, hasMoreTasks, loadingMoreTasks, searching, loadMoreTasks])

  return (
    <div className="task-search-results space-y-2">
      {search.error && <Alert>{search.error}</Alert>}
      {search.scopeCountError && <Alert>Could not load task counts: {search.scopeCountError}</Alert>}
      {search.searching && <span className="sr-only" role="status">Searching tasks</span>}
      {search.scopeChanging ? (
        <div role="status" aria-label={`Loading ${search.scope === 'mine' ? 'your' : search.scope === 'assigned' ? 'assigned' : 'all'} tasks`}>
          <TaskResultsSkeleton board={search.board} />
        </div>
      ) : search.board ? (
        <TaskBoard
          tasks={search.tasks}
          names={search.names}
          assignOptions={search.assignOptions}
          scope={search.scope}
          editableTaskActorId={search.editableTaskActorId}
          onMyTasksCountChange={search.adjustMyTaskCount}
          statusCounts={search.boardStatusCounts}
        />
      ) : (
        <Card className={cn('overflow-hidden', search.tasks.length === 0 && 'task-search-empty-card')}>
          <TaskTable
            tasks={search.tasks}
            names={search.names}
            taskAssigners={search.taskAssigners}
            showAssignedBy
            completedAtBottom
            urgentInSubtitle
            assignOptions={search.assignOptions}
            editableTaskActorId={search.editableTaskActorId}
            editableTaskRole={search.editableTaskRole}
            scope={search.scope}
            empty={{
              title: search.query ? 'No tasks match this search'
                : search.scope === 'mine' ? 'Nothing assigned to you'
                  : search.scope === 'assigned' ? 'No tasks assigned by you'
                    : search.status === 'active' ? 'No open tasks' : 'No tasks match these filters',
              description: search.query ? 'Try another search.' : search.scope === 'mine' ? 'Check the urgent pool or create a task.'
                : search.scope === 'assigned' ? 'Tasks you assigned to people in your allowed scope will appear here.'
                  : search.status === 'active' ? 'Finished tasks are hidden. Choose “Status: all” to see them.'
                    : 'Try clearing the filters.',
              action: search.scope === 'mine' && !search.query ? <ButtonLink href="/urgent" variant="secondary">Open urgent pool</ButtonLink> : undefined,
            }}
          />
        </Card>
      )}
      {search.board && search.hasMoreTasks && (
        <div ref={boardLoadSentinelRef} className="h-px" aria-hidden="true" />
      )}
      {!search.board && search.hasMoreTasks && (
        <div className="flex justify-center pt-4">
          <Button variant="secondary" loading={search.loadingMoreTasks} onClick={search.loadMoreTasks}>
            Load more tasks
          </Button>
        </div>
      )}
    </div>
  )
}

function TaskBoardLoadingFallback() {
  return <TaskResultsSkeleton board />
}

export function useTaskSearch() {
  const value = useContext(TaskSearchContext)
  if (!value) throw new Error('Task search components must be rendered inside TaskSearchProvider')
  return value
}
