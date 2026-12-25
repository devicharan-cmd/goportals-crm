'use server'

import { requireClient, requireRole, requireStaff } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { CLIENT_PAGE_SIZE, TASK_BOARD_STATUS_PAGE_SIZE, TASK_PAGE_SIZE, TASK_STATUS_OPTIONS, TICKET_PAGE_SIZE } from '@/lib/constants'
import { addAuthorizedClientPhones, nameMap, normalizeTaskSummaryRows, STAFF_TICKET_LIST_SELECT, TASK_SUMMARY_SELECT, type ClientDirectoryPageData, type ClientDirectoryRow, type TaskAssignerInfo, type TaskPageCursor } from '@/lib/queries'
import { codeSearchPrefix, numberPrefixOrFilter } from '@/lib/utils'
import type { TaskStatus, TaskSummary, Ticket } from '@/types/database'

type TicketStatusFilter = 'unassigned' | 'assigned' | 'closed'
type StaffTicketCursor = Pick<Ticket, 'id' | 'created_at'>
type ClientStatusFilter = '' | 'active' | 'pending' | 'suspended' | 'rejected'
type StaffTicketSearchRow = Pick<Ticket, 'id' | 'ticket_number' | 'client_id' | 'category' | 'subject' | 'priority' | 'is_urgent' | 'status' | 'created_at'> & { client: {
  id: string
  company_name: string
  company_profile_image_path: string | null
  company_profile_image_signed_url?: string | null
} | null }
type PortalTicketSearchRow = Pick<Ticket, 'id' | 'ticket_number' | 'client_id' | 'category' | 'subject' | 'priority' | 'is_urgent' | 'status' | 'created_at'>
export type TaskSearchFilters = {
  scope: 'mine' | 'assigned' | 'all'
  status: string
  client: string
  assignee: string
  assignedBy: string
  department: string
  due: string
  dateBy: 'due' | 'assigned' | 'completed'
  board: boolean
}

export type TaskBoardCursors = Partial<Record<TaskStatus, TaskPageCursor | null>>
export type TaskBoardStatusCounts = Record<TaskStatus, number>

export type TaskBoardSearchResult = {
  tasks: TaskSummary[]
  names: Record<string, string>
  taskAssigners: Record<string, TaskAssignerInfo>
  hasMoreByStatus: Record<TaskStatus, boolean>
  nextCursorsByStatus: TaskBoardCursors
  statusCounts: TaskBoardStatusCounts
  totalCount: number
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

function isValidTaskPageCursor(cursor: TaskPageCursor) {
  return typeof cursor.id === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cursor.id)
    && typeof cursor.is_urgent === 'boolean'
    && (cursor.due_date === null || /^\d{4}-\d{2}-\d{2}$/.test(cursor.due_date))
    && typeof cursor.created_at === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(cursor.created_at)
}

function isMissingRpc(error: { code?: string; message?: string } | null, functionName: string) {
  return error?.code === 'PGRST202'
    || error?.code === '42883'
    || Boolean(error?.message?.includes(functionName) && error.message.includes('schema cache'))
}

export async function searchTasks(value: string, filters: TaskSearchFilters, cursor: TaskPageCursor | null = null): Promise<{
  tasks: TaskSummary[]
  names: Record<string, string>
  taskAssigners: Record<string, TaskAssignerInfo>
  hasMore: boolean
  nextCursor: TaskPageCursor | null
  totalCount: number | null
}> {
  if (cursor && !isValidTaskPageCursor(cursor)) throw new Error('Invalid task page cursor')
  const supabase = await createClient()
  const queryText = safeSearchText(value)
  const taskCodePrefix = codeSearchPrefix(queryText, 'GP')
  const taskStatus = TASK_STATUS_OPTIONS.find(option => option.value === filters.status)?.value
  if (!['mine', 'assigned', 'all'].includes(filters.scope)) throw new Error('Invalid task scope filter')
  if (!['active', 'all'].includes(filters.status) && !taskStatus) throw new Error('Invalid task status filter')
  const assignedAssignee = filters.scope === 'assigned' && !!filters.assignee
  const assigningActorId = assignedAssignee ? (await requireStaff()).id : null

  const fastPageRequest = supabase.rpc('staff_task_list_page', {
    p_scope: assignedAssignee ? 'all' : filters.scope,
    p_status: filters.status,
    p_assignee_id: filters.assignee || null,
    p_assigned_by: assigningActorId ?? (filters.scope === 'all' ? filters.assignedBy || null : null),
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
        p_assigned_by: assigningActorId ?? (filters.scope === 'all' ? filters.assignedBy || null : null),
        p_client_id: filters.client || null,
        p_department_id: filters.department || null,
        p_due_date: filters.due || null,
        p_date_by: filters.dateBy,
        p_task_number: null,
        p_query: queryText || null,
      })
    : null
  const [fastPageResult, countResult] = await Promise.all([fastPageRequest, countRequest])
  if (countResult?.error) throw new Error(countResult.error.message)
  const totalCount = countResult ? (countResult.data ?? []).reduce((total: number, row: { status: TaskStatus; task_count: number | string }) =>
    total + (filters.status === 'all' || row.status === filters.status
      || (filters.status === 'active' && row.status !== 'completed' && row.status !== 'cancelled')
      ? Number(row.task_count) || 0 : 0), 0) : null
  if (!fastPageResult.error) {
    const payload = (fastPageResult.data?.[0] ?? {}) as { tasks?: unknown }
    const rows = Array.isArray(payload.tasks) ? payload.tasks : []
    const hasMore = rows.length > TASK_PAGE_SIZE
    const tasks = normalizeTaskSummaryRows(
      rows.slice(0, TASK_PAGE_SIZE) as Parameters<typeof normalizeTaskSummaryRows>[0],
    )
    const lastTask = tasks[tasks.length - 1]
    return {
      tasks,
      names: {},
      taskAssigners: {},
      hasMore,
      totalCount,
      nextCursor: hasMore && lastTask
        ? { id: lastTask.id, is_urgent: lastTask.is_urgent, due_date: lastTask.due_date, created_at: lastTask.created_at }
        : null,
    }
  }
  if (!isMissingRpc(fastPageResult.error, 'staff_task_list_page')) {
    throw new Error(fastPageResult.error.message)
  }

  // Deployment-order fallback: keep the current query working until migration
  // 225 has been applied manually in Supabase.
  const me = await requireStaff()

  let query = supabase.from('tasks').select(TASK_SUMMARY_SELECT)
    .order('is_urgent', { ascending: false })
    .order('due_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(0, TASK_PAGE_SIZE)

  if (cursor) query = query.or(taskCursorFilter(cursor))

  if (filters.scope === 'mine') query = query.eq('assignee_id', me.id).eq('task_released', true)
  else if (filters.scope === 'assigned') {
    query = query.eq('assigned_by', me.id)
    if (filters.assignee) query = query.eq('assignee_id', filters.assignee)
  } else if (filters.assignee) query = query.eq('assignee_id', filters.assignee)

  if (!filters.board) {
    if (filters.status === 'active') query = query.not('status', 'in', '(completed,cancelled)')
    else if (taskStatus) query = query.eq('status', taskStatus)
  }
  if (filters.client) query = query.eq('client_id', filters.client)
  if (filters.scope === 'all' && filters.assignedBy) query = query.eq('assigned_by', filters.assignedBy)
  if (filters.department) query = query.eq('department_id', filters.department)
  if (filters.due) {
    if (filters.dateBy === 'assigned') {
      const start = `${filters.due}T00:00:00.000Z`
      const end = `${filters.due}T23:59:59.999Z`
      query = query.gte('assigned_at', start).lte('assigned_at', end)
    } else if (filters.dateBy === 'completed') {
      const start = `${filters.due}T00:00:00.000Z`
      const end = `${filters.due}T23:59:59.999Z`
      query = query.gte('closed_at', start).lte('closed_at', end)
    } else {
      query = query.eq('due_date', filters.due)
    }
  }
  if (queryText) {
    const taskNumberFilter = taskCodePrefix ? numberPrefixOrFilter('task_number', taskCodePrefix) : null
    query = taskNumberFilter
      ? query.or(`${taskNumberFilter},title.ilike.%${queryText}%`)
      : query.ilike('title', `%${queryText}%`)
  }

  const { data, error } = await query
  if (error) throw new Error(error.message)
  const hasMore = (data?.length ?? 0) > TASK_PAGE_SIZE
  const tasks = normalizeTaskSummaryRows(
    (data ?? []).slice(0, TASK_PAGE_SIZE) as Parameters<typeof normalizeTaskSummaryRows>[0],
  )
  const lastTask = tasks[tasks.length - 1]
  const nextCursor = hasMore && lastTask
    ? { id: lastTask.id, is_urgent: lastTask.is_urgent, due_date: lastTask.due_date, created_at: lastTask.created_at }
    : null
  const assigneeIds = Array.from(new Set(tasks.flatMap(task => task.assignee_id ? [task.assignee_id] : [])))
  const taskAssignerIds = Array.from(new Set(tasks.flatMap(task => task.assigned_by ? [task.assigned_by] : [])))
  const [peopleResult, taskAssignersResult] = await Promise.all([
    assigneeIds.length
      ? supabase.from('profiles').select('id, full_name, email').in('id', assigneeIds)
      : Promise.resolve({ data: [], error: null }),
    taskAssignerIds.length
      ? supabase.from('profiles').select('id, full_name, email, role, avatar_url').in('id', taskAssignerIds)
      : Promise.resolve({ data: [], error: null }),
  ])
  if (peopleResult.error) throw new Error(peopleResult.error.message)
  if (taskAssignersResult.error) throw new Error(taskAssignersResult.error.message)

  const taskAssigners = Object.fromEntries((taskAssignersResult.data ?? []).map(person => [
    person.id,
    { name: person.full_name || person.email, role: person.role, avatarUrl: person.avatar_url },
  ]))
  return { tasks, names: nameMap(peopleResult.data ?? []), taskAssigners, hasMore, nextCursor, totalCount }
}

/**
 * Fetches a Kanban page for each requested status. The board deliberately has
 * independent cursors per status so a busy column cannot starve the others.
 */
export async function searchTaskBoard(
  value: string,
  filters: TaskSearchFilters,
  cursors: TaskBoardCursors = {},
  requestedStatuses: TaskStatus[] = TASK_STATUS_OPTIONS.map(option => option.value),
  includeCounts = true,
): Promise<TaskBoardSearchResult> {
  const supabase = await createClient()
  const queryText = safeSearchText(value)
  const taskCodePrefix = codeSearchPrefix(queryText, 'GP')
  const validStatuses = new Set<TaskStatus>(TASK_STATUS_OPTIONS.map(option => option.value))
  const statuses = requestedStatuses.filter(status => validStatuses.has(status))

  if (!['mine', 'assigned', 'all'].includes(filters.scope)) throw new Error('Invalid task scope filter')
  if (!statuses.length) throw new Error('No task statuses requested')
  for (const status of statuses) {
    const cursor = cursors[status]
    if (cursor && !isValidTaskPageCursor(cursor)) throw new Error('Invalid task page cursor')
  }

  type BoardPage = {
    status: TaskStatus
    tasks: TaskSummary[]
    hasMore: boolean
    nextCursor: TaskPageCursor | null
    taskCount?: number
  }
  const useCombinedInitialPages = includeCounts
    && Object.keys(cursors).length === 0
    && statuses.length === TASK_STATUS_OPTIONS.length
    && TASK_STATUS_OPTIONS.every(option => statuses.includes(option.value))
  const assignedAssignee = filters.scope === 'assigned' && !!filters.assignee
  const me = useCombinedInitialPages && !assignedAssignee ? null : await requireStaff()
  const initialPageArgs = {
    p_scope: assignedAssignee ? 'all' : filters.scope,
    p_assignee_id: filters.assignee || null,
    p_assigned_by: assignedAssignee ? me!.id : filters.scope === 'all' ? filters.assignedBy || null : null,
    p_client_id: filters.client || null,
    p_department_id: filters.department || null,
    p_due_date: filters.due || null,
    p_date_by: filters.dateBy,
    p_task_number: null,
    p_query: queryText || null,
    p_page_size: TASK_BOARD_STATUS_PAGE_SIZE,
  }
  const pagesPromise: Promise<BoardPage[]> = useCombinedInitialPages
    ? Promise.resolve(supabase.rpc('staff_task_board_initial_pages_fast', initialPageArgs)).then(async result => {
      let { data, error } = result
      if (isMissingRpc(error, 'staff_task_board_initial_pages_fast')) {
        // Keep authorization and behavior correct while migration 225 is still
        // waiting to be applied in Supabase.
        await requireStaff()
        const fallback = await supabase.rpc('staff_task_board_initial_pages', initialPageArgs)
        data = fallback.data
        error = fallback.error
      }
      if (error) throw new Error(error.message)
      const pagesByStatus = new Map(
        ((data ?? []) as { status: TaskStatus; task_count?: number | string; tasks: unknown }[]).map(row => [
          row.status,
          {
            tasks: Array.isArray(row.tasks) ? row.tasks as TaskSummary[] : [],
            taskCount: row.task_count === undefined ? undefined : Number(row.task_count),
          },
        ]),
      )
      return statuses.map(status => {
        const payload = pagesByStatus.get(status)
        const rows = payload?.tasks ?? []
        const tasks = rows.slice(0, TASK_BOARD_STATUS_PAGE_SIZE)
        const hasMore = rows.length > TASK_BOARD_STATUS_PAGE_SIZE
        const lastTask = tasks[tasks.length - 1]
        return {
          status,
          tasks,
          taskCount: payload?.taskCount,
          hasMore,
          nextCursor: hasMore && lastTask
            ? { id: lastTask.id, is_urgent: lastTask.is_urgent, due_date: lastTask.due_date, created_at: lastTask.created_at }
            : null,
        }
      })
    })
    : Promise.all(statuses.map(async status => {
      let query = supabase.from('tasks').select(TASK_SUMMARY_SELECT)
      .order('is_urgent', { ascending: false })
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .eq('status', status)
      .range(0, TASK_BOARD_STATUS_PAGE_SIZE)

      const cursor = cursors[status]
      if (cursor) query = query.or(taskCursorFilter(cursor))

      if (filters.scope === 'mine') query = query.eq('assignee_id', me!.id).eq('task_released', true)
      else if (filters.scope === 'assigned') {
        query = query.eq('assigned_by', me!.id)
        if (filters.assignee) query = query.eq('assignee_id', filters.assignee)
      } else if (filters.assignee) query = query.eq('assignee_id', filters.assignee)

      if (filters.client) query = query.eq('client_id', filters.client)
      if (filters.scope === 'all' && filters.assignedBy) query = query.eq('assigned_by', filters.assignedBy)
      if (filters.department) query = query.eq('department_id', filters.department)
      if (filters.due) {
      if (filters.dateBy === 'assigned') {
        const start = `${filters.due}T00:00:00.000Z`
        const end = `${filters.due}T23:59:59.999Z`
        query = query.gte('assigned_at', start).lte('assigned_at', end)
      } else if (filters.dateBy === 'completed') {
        const start = `${filters.due}T00:00:00.000Z`
        const end = `${filters.due}T23:59:59.999Z`
        query = query.gte('closed_at', start).lte('closed_at', end)
      } else {
        query = query.eq('due_date', filters.due)
      }
      }
      if (queryText) {
        const taskNumberFilter = taskCodePrefix ? numberPrefixOrFilter('task_number', taskCodePrefix) : null
        query = taskNumberFilter
          ? query.or(`${taskNumberFilter},title.ilike.%${queryText}%`)
          : query.ilike('title', `%${queryText}%`)
      }

      const { data, error } = await query
      if (error) throw new Error(error.message)
      const tasks = normalizeTaskSummaryRows(
        (data ?? []).slice(0, TASK_BOARD_STATUS_PAGE_SIZE) as Parameters<typeof normalizeTaskSummaryRows>[0],
      )
      const hasMore = (data?.length ?? 0) > TASK_BOARD_STATUS_PAGE_SIZE
      const lastTask = tasks[tasks.length - 1]
      return {
        status,
        tasks,
        hasMore,
        nextCursor: hasMore && lastTask
          ? { id: lastTask.id, is_urgent: lastTask.is_urgent, due_date: lastTask.due_date, created_at: lastTask.created_at }
          : null,
      }
    }))
  const statusCountsPromise = includeCounts && !useCombinedInitialPages
    ? supabase.rpc('staff_task_board_status_counts', {
      p_scope: initialPageArgs.p_scope,
      p_assignee_id: filters.assignee || null,
      p_assigned_by: initialPageArgs.p_assigned_by,
      p_client_id: filters.client || null,
      p_department_id: filters.department || null,
      p_due_date: filters.due || null,
      p_date_by: filters.dateBy,
      p_task_number: null,
      p_query: queryText || null,
    })
    : Promise.resolve({ data: null, error: null })
  const [pages, initialStatusCountsResult] = await Promise.all([pagesPromise, statusCountsPromise])
  // Migration 224 adds counts to the combined page RPC. Keep a deployment-order
  // fallback so the web app remains correct before the SQL is applied manually.
  const combinedPagesIncludeCounts = useCombinedInitialPages && pages.every(page => page.taskCount !== undefined)
  const statusCountsResult = includeCounts && useCombinedInitialPages && !combinedPagesIncludeCounts
    ? await supabase.rpc('staff_task_board_status_counts', {
      p_scope: initialPageArgs.p_scope,
      p_assignee_id: filters.assignee || null,
      p_assigned_by: initialPageArgs.p_assigned_by,
      p_client_id: filters.client || null,
      p_department_id: filters.department || null,
      p_due_date: filters.due || null,
      p_date_by: filters.dateBy,
      p_task_number: null,
      p_query: queryText || null,
    })
    : initialStatusCountsResult
  if (statusCountsResult.error) throw new Error(statusCountsResult.error.message)

  const tasks = pages.flatMap(page => page.tasks)
  const hasMoreByStatus = Object.fromEntries(TASK_STATUS_OPTIONS.map(option => [option.value, false])) as Record<TaskStatus, boolean>
  const nextCursorsByStatus: TaskBoardCursors = {}
  const statusCounts = Object.fromEntries(TASK_STATUS_OPTIONS.map(option => [option.value, 0])) as TaskBoardStatusCounts
  const countsByStatus = new Map(
    ((statusCountsResult.data ?? []) as { status: TaskStatus; task_count: number | string }[])
      .map(row => [row.status, Number(row.task_count)]),
  )
  for (const page of pages) {
    if (page.taskCount !== undefined) countsByStatus.set(page.status, page.taskCount)
    hasMoreByStatus[page.status] = page.hasMore
    nextCursorsByStatus[page.status] = page.nextCursor
    statusCounts[page.status] = includeCounts ? (countsByStatus.get(page.status) ?? 0) : 0
  }
  return {
    tasks,
    // The task page bootstrap already supplies the authorized staff directory.
    // Reusing it avoids two repeated profile queries on every board page.
    names: {},
    taskAssigners: {},
    hasMoreByStatus,
    nextCursorsByStatus,
    statusCounts,
    totalCount: Array.from(countsByStatus.values()).reduce((total, count) => total + count, 0),
  }
}

export async function searchPortalTickets(value: string, status: 'open' | 'done', cursor: StaffTicketCursor | null = null): Promise<{
  tickets: PortalTicketSearchRow[]
  hasMore: boolean
  nextCursor: StaffTicketCursor | null
}> {
  if (!['open', 'done'].includes(status)) throw new Error('Invalid ticket status filter')
  if (cursor && !isValidTicketPageCursor(cursor)) throw new Error('Invalid ticket page cursor')
  await requireClient()
  const supabase = await createClient()
  const queryText = safeSearchText(value)
  let query = supabase.from('tickets').select('id, ticket_number, client_id, category, subject, priority, is_urgent, status, created_at')
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(0, TICKET_PAGE_SIZE)
  if (queryText) {
    const ticketCodeDigits = codeSearchPrefix(queryText, 'TK')
    const ticketNumberFilter = ticketCodeDigits ? numberPrefixOrFilter('ticket_number', ticketCodeDigits) : null
    if (ticketNumberFilter) {
      const searchFilter = `or(${ticketNumberFilter},subject.ilike.%${queryText}%)`
      query = query.or(cursor
        ? `and(or(${ticketCursorFilter(cursor)}),${searchFilter})`
        : `${ticketNumberFilter},subject.ilike.%${queryText}%`)
    } else {
      if (cursor) query = query.or(ticketCursorFilter(cursor))
      query = query.ilike('subject', `%${queryText}%`)
    }
  } else if (cursor) {
    query = query.or(ticketCursorFilter(cursor))
  }

  if (status === 'open') query = query.neq('status', 'closed')
  else query = query.eq('status', 'closed')

  const { data, error } = await query
  if (error) throw new Error(error.message)
  const hasMore = (data?.length ?? 0) > TICKET_PAGE_SIZE
  const tickets = (data ?? []).slice(0, TICKET_PAGE_SIZE) as PortalTicketSearchRow[]
  const lastTicket = tickets[tickets.length - 1]
  return {
    tickets,
    hasMore,
    nextCursor: hasMore && lastTicket ? { id: lastTicket.id, created_at: lastTicket.created_at } : null,
  }
}

function isValidTicketPageCursor(cursor: StaffTicketCursor) {
  return typeof cursor.id === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cursor.id)
    && typeof cursor.created_at === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(cursor.created_at)
}

function ticketCursorFilter(cursor: StaffTicketCursor) {
  return `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.gt.${cursor.id})`
}

export async function searchStaffTickets(value: string, status: TicketStatusFilter, cursor: StaffTicketCursor | null = null, filters: { clientId?: string; pocId?: string } = {}): Promise<{
  tickets: StaffTicketSearchRow[]
  hasMore: boolean
  nextCursor: StaffTicketCursor | null
}> {
  if (!['unassigned', 'assigned', 'closed'].includes(status)) throw new Error('Invalid ticket status filter')
  if (cursor && !isValidTicketPageCursor(cursor)) throw new Error('Invalid ticket page cursor')
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (filters.clientId && !uuid.test(filters.clientId)) throw new Error('Invalid client filter')
  if (filters.pocId && !uuid.test(filters.pocId)) throw new Error('Invalid POC filter')
  await requireRole(['super_admin', 'manager', 'team_lead', 'employee'])
  const supabase = await createClient()
  const queryText = safeSearchText(value)
  let pocClientIds: string[] | null = null
  if (filters.pocId) {
    const { data: pocClients, error: pocError } = await supabase.rpc('staff_ticket_poc_client_ids', { p_poc_id: filters.pocId })
    if (pocError) throw new Error(pocError.message)
    pocClientIds = ((pocClients ?? []) as { client_id: string }[]).map(row => row.client_id)
    if (pocClientIds.length === 0 || (filters.clientId && !pocClientIds.includes(filters.clientId))) {
      return { tickets: [], hasMore: false, nextCursor: null }
    }
  }
  let query = supabase.from('tickets')
    .select(STAFF_TICKET_LIST_SELECT)
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(0, TICKET_PAGE_SIZE)
  if (filters.clientId) query = query.eq('client_id', filters.clientId)
  else if (pocClientIds) query = query.in('client_id', pocClientIds)
  if (queryText) {
    const ticketCodeDigits = codeSearchPrefix(queryText, 'TK')
    const ticketNumberFilter = ticketCodeDigits ? numberPrefixOrFilter('ticket_number', ticketCodeDigits) : null
    if (ticketNumberFilter) {
      const searchFilter = `or(${ticketNumberFilter},subject.ilike.%${queryText}%)`
      query = query.or(cursor
        ? `and(or(${ticketCursorFilter(cursor)}),${searchFilter})`
        : `${ticketNumberFilter},subject.ilike.%${queryText}%`)
    } else {
      if (cursor) query = query.or(ticketCursorFilter(cursor))
      query = query.ilike('subject', `%${queryText}%`)
    }
  } else if (cursor) {
    query = query.or(ticketCursorFilter(cursor))
  }
  query = query.eq('status', status)

  const { data, error } = await query
  if (error) throw new Error(error.message)
  const hasMore = (data?.length ?? 0) > TICKET_PAGE_SIZE
  const tickets = (data ?? []).slice(0, TICKET_PAGE_SIZE) as unknown as StaffTicketSearchRow[]
  const imagePaths = Array.from(new Set(tickets.flatMap(ticket =>
    ticket.client?.company_profile_image_path ? [ticket.client.company_profile_image_path] : [],
  )))
  const { data: signedImages, error: imageError } = imagePaths.length
    ? await supabase.storage.from('client-profile-images').createSignedUrls(imagePaths, 3600)
    : { data: [], error: null }
  if (imageError) throw new Error(imageError.message)
  const imageUrlByPath = Object.fromEntries((signedImages ?? []).map(image => [image.path, image.signedUrl]))
  const ticketsWithClientImages = tickets.map(ticket => ({
    ...ticket,
    client: ticket.client ? {
      ...ticket.client,
      company_profile_image_signed_url: ticket.client.company_profile_image_path
        ? imageUrlByPath[ticket.client.company_profile_image_path] ?? null
        : null,
    } : null,
  }))
  const lastTicket = tickets[tickets.length - 1]
  return {
    tickets: ticketsWithClientImages,
    hasMore,
    nextCursor: hasMore && lastTicket ? { id: lastTicket.id, created_at: lastTicket.created_at } : null,
  }
}

export async function searchClients(value: string, status: ClientStatusFilter, offset = 0, pocId = '', starredOnly = false): Promise<{
  clients: ClientDirectoryRow[]
  pocOptions: ClientDirectoryPageData['poc_options']
  imageUrlByPath: Record<string, string>
  hasMore: boolean
  nextOffset: number | null
}> {
  if (!['', 'active', 'pending', 'suspended', 'rejected'].includes(status)) {
    throw new Error('Invalid client status filter')
  }
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid client page offset')
  await requireRole(['super_admin', 'manager', 'team_lead', 'employee'])
  const supabase = await createClient()
  const queryText = safeSearchText(value)
  const normalizedPocId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pocId) ? pocId : null
  const { data, error } = await supabase.rpc(starredOnly ? 'staff_starred_client_directory_page' : 'staff_client_directory_page', {
    p_search: queryText || null,
    p_status: status || null,
    p_offset: offset,
    p_limit: CLIENT_PAGE_SIZE,
    p_poc_id: normalizedPocId,
  })
  if (error) throw new Error(error.message)
  if (!data || typeof data !== 'object') throw new Error('Client directory returned an invalid response')
  const page = data as unknown as ClientDirectoryPageData
  const clients = await addAuthorizedClientPhones(supabase, page.clients)
  return {
    clients,
    pocOptions: page.poc_options,
    // Images are signed client-side after list rows paint. This keeps typing
    // and pagination responsive instead of making each search wait on Storage.
    imageUrlByPath: {},
    hasMore: page.has_more,
    nextOffset: page.next_offset,
  }
}
