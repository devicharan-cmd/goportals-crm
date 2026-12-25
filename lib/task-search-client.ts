'use client'

import { TASK_BOARD_STATUS_PAGE_SIZE, TASK_PAGE_SIZE, TASK_STATUS_OPTIONS } from '@/lib/constants'
import type { TaskAssignerInfo, TaskPageCursor } from '@/lib/queries'
import { createClient } from '@/lib/supabase/client'
import type { TaskStatus, TaskSummary } from '@/types/database'
import type { TaskBoardCursors, TaskBoardStatusCounts, TaskSearchFilters } from '@/app/actions/search'

type TaskListSearchResult = {
  tasks: TaskSummary[]
  names: Record<string, string>
  taskAssigners: Record<string, TaskAssignerInfo>
  hasMore: boolean
  nextCursor: TaskPageCursor | null
  totalCount: number | null
}

type TaskBoardSearchResult = {
  tasks: TaskSummary[]
  names: Record<string, string>
  taskAssigners: Record<string, TaskAssignerInfo>
  hasMoreByStatus: Record<TaskStatus, boolean>
  nextCursorsByStatus: TaskBoardCursors
  statusCounts: TaskBoardStatusCounts
  totalCount: number
}

type TaskSummaryRpcRow = Omit<TaskSummary, 'client' | 'platform' | 'department'> & {
  client: TaskSummary['client'] | TaskSummary['client'][]
  platform: TaskSummary['platform'] | TaskSummary['platform'][]
  department: TaskSummary['department'] | TaskSummary['department'][]
  ticket: TaskSummary['ticket'] | TaskSummary['ticket'][]
}

function firstRelated<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value
}

function normalizeTaskRows(rows: unknown[]): TaskSummary[] {
  return (rows as TaskSummaryRpcRow[]).map(({ client, platform, department, ticket, ...task }) => ({
    ...task,
    client: firstRelated(client),
    platform: firstRelated(platform),
    department: firstRelated(department),
    ticket: firstRelated(ticket),
  }))
}

function safeSearchText(value: string) {
  return value.trim().replace(/[%_,()]/g, ' ')
}

function taskCursorFilter(cursor: TaskPageCursor): string {
  const taskOrderAfter = cursor.due_date
    ? `or(due_date.gt.${cursor.due_date},due_date.is.null,and(due_date.eq.${cursor.due_date},or(created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.gt.${cursor.id}))))`
    : `and(due_date.is.null,or(created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.gt.${cursor.id})))`
  const sameUrgencyOrder = `and(is_urgent.eq.${cursor.is_urgent},${taskOrderAfter})`
  return cursor.is_urgent
    ? `is_urgent.eq.false,${sameUrgencyOrder}`
    : `and(is_urgent.eq.false,${taskOrderAfter})`
}

function nextCursorFor(tasks: TaskSummary[], hasMore: boolean): TaskPageCursor | null {
  const lastTask = tasks[tasks.length - 1]
  return hasMore && lastTask
    ? { id: lastTask.id, is_urgent: lastTask.is_urgent, due_date: lastTask.due_date, created_at: lastTask.created_at }
    : null
}

/**
 * Interactive tab/view/search requests go straight to the authenticated,
 * RLS-protected Supabase RPC. This avoids proxying each request through a
 * Next.js Server Action while preserving the database query and permission
 * rules used by the server implementation.
 */
export async function searchTasksClient(
  value: string,
  filters: TaskSearchFilters,
  cursor: TaskPageCursor | null = null,
  actorId?: string,
): Promise<TaskListSearchResult> {
  const queryText = safeSearchText(value)
  const statusValues = new Set(TASK_STATUS_OPTIONS.map(option => option.value))
  if (!['mine', 'assigned', 'all'].includes(filters.scope)) throw new Error('Invalid task scope filter')
  if (!['active', 'all'].includes(filters.status) && !statusValues.has(filters.status as TaskStatus)) {
    throw new Error('Invalid task status filter')
  }
  const assignedAssignee = filters.scope === 'assigned' && !!filters.assignee
  if (assignedAssignee && !actorId) throw new Error('Current staff member is required for assignee filtering')

  const supabase = createClient()
  const pageRequest = supabase.rpc('staff_task_list_page', {
    p_scope: assignedAssignee ? 'all' : filters.scope,
    p_status: filters.status,
    p_assignee_id: filters.assignee || null,
    p_assigned_by: assignedAssignee ? actorId : filters.scope === 'all' ? filters.assignedBy || null : null,
    p_client_id: filters.client || null,
    p_department_id: filters.department || null,
    p_due_date: filters.due || null,
    p_date_by: filters.dateBy,
    p_task_number: null,
    p_query: queryText || null,
    p_cursor_id: cursor?.id ?? null,
    p_cursor_is_urgent: cursor?.is_urgent ?? null,
    p_cursor_due_date: cursor?.due_date ?? null,
    p_cursor_created_at: cursor?.created_at ?? null,
    p_page_size: TASK_PAGE_SIZE,
  })
  const countRequest = cursor === null
    ? supabase.rpc('staff_task_board_status_counts', {
        p_scope: assignedAssignee ? 'all' : filters.scope,
        p_assignee_id: filters.assignee || null,
        p_assigned_by: assignedAssignee ? actorId : filters.scope === 'all' ? filters.assignedBy || null : null,
        p_client_id: filters.client || null,
        p_department_id: filters.department || null,
        p_due_date: filters.due || null,
        p_date_by: filters.dateBy,
        p_task_number: null,
        p_query: queryText || null,
      })
    : null
  const [{ data, error }, countResult] = await Promise.all([pageRequest, countRequest])
  if (error) throw Object.assign(new Error(error.message), { code: error.code })
  if (countResult?.error) throw Object.assign(new Error(countResult.error.message), { code: countResult.error.code })

  const payload = (data?.[0] ?? {}) as { tasks?: unknown }
  const rows = Array.isArray(payload.tasks) ? payload.tasks : []
  const hasMore = rows.length > TASK_PAGE_SIZE
  const tasks = normalizeTaskRows(rows.slice(0, TASK_PAGE_SIZE))
  return {
    tasks,
    names: {},
    taskAssigners: {},
    hasMore,
    nextCursor: nextCursorFor(tasks, hasMore),
    totalCount: countResult ? (countResult.data ?? []).reduce((total: number, row: { status: TaskStatus; task_count: number | string }) =>
      total + (filters.status === 'all' || row.status === filters.status
        || (filters.status === 'active' && row.status !== 'completed' && row.status !== 'cancelled')
        ? Number(row.task_count) || 0 : 0), 0) : null,
  }
}

export async function searchTaskBoardClient(
  value: string,
  filters: TaskSearchFilters,
  actorId?: string,
): Promise<TaskBoardSearchResult> {
  const queryText = safeSearchText(value)
  if (!['mine', 'assigned', 'all'].includes(filters.scope)) throw new Error('Invalid task scope filter')
  const assignedAssignee = filters.scope === 'assigned' && !!filters.assignee
  if (assignedAssignee && !actorId) throw new Error('Current staff member is required for assignee filtering')

  const supabase = createClient()
  const { data, error } = await supabase.rpc('staff_task_board_initial_pages_fast', {
    p_scope: assignedAssignee ? 'all' : filters.scope,
    p_assignee_id: filters.assignee || null,
    p_assigned_by: assignedAssignee ? actorId : filters.scope === 'all' ? filters.assignedBy || null : null,
    p_client_id: filters.client || null,
    p_department_id: filters.department || null,
    p_due_date: filters.due || null,
    p_date_by: filters.dateBy,
    p_task_number: null,
    p_query: queryText || null,
    p_page_size: TASK_BOARD_STATUS_PAGE_SIZE,
  })
  if (error) throw Object.assign(new Error(error.message), { code: error.code })

  const pages = (data ?? []) as { status: TaskStatus; task_count: number | string; tasks: unknown }[]
  const hasMoreByStatus = Object.fromEntries(TASK_STATUS_OPTIONS.map(option => [option.value, false])) as Record<TaskStatus, boolean>
  const nextCursorsByStatus: TaskBoardCursors = {}
  const statusCounts = Object.fromEntries(TASK_STATUS_OPTIONS.map(option => [option.value, 0])) as TaskBoardStatusCounts
  const tasks: TaskSummary[] = []

  for (const page of pages) {
    const rows = Array.isArray(page.tasks) ? page.tasks : []
    const pageTasks = normalizeTaskRows(rows.slice(0, TASK_BOARD_STATUS_PAGE_SIZE))
    const hasMore = rows.length > TASK_BOARD_STATUS_PAGE_SIZE
    tasks.push(...pageTasks)
    hasMoreByStatus[page.status] = hasMore
    nextCursorsByStatus[page.status] = nextCursorFor(pageTasks, hasMore)
    statusCounts[page.status] = Number(page.task_count) || 0
  }

  return {
    tasks,
    names: {},
    taskAssigners: {},
    hasMoreByStatus,
    nextCursorsByStatus,
    statusCounts,
    totalCount: Object.values(statusCounts).reduce((total, count) => total + count, 0),
  }
}
