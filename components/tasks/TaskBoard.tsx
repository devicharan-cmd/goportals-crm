'use client'

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CalendarClock, Check, Globe2, LockKeyhole, X } from 'lucide-react'
import {
  DndContext, DragOverlay, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragMoveEvent, type DragStartEvent,
} from '@dnd-kit/core'
import { createClient } from '@/lib/supabase/client'
import { Avatar } from '@/components/ui/primitives'
import type { AssigneeOption } from '@/lib/queries'
import { DueDate } from '@/components/ui/badges'
import { PRIORITY_STYLES, TASK_STATUS_LABELS, TASK_STATUS_OPTIONS, TASK_TERMINAL_STATUSES, taskStatusTransitionWarning } from '@/lib/constants'
import { cn, errorMessage, formatIndiaDateTime, taskCode } from '@/lib/utils'
import type { TaskSummary, TaskStatus } from '@/types/database'
import { useSingleFlight } from '@/components/shared/useSingleFlight'
import { TaskPrefetchLink } from '@/components/tasks/TaskPrefetchLink'
import { EmptyTaskColumnHint } from '@/components/tasks/EmptyTaskColumnHint'

type CardProps = {
  task: TaskSummary
  names: Record<string, string>
  assignOptions?: AssigneeOption[]
  hrefBase: string
  scope?: 'mine' | 'assigned' | 'all'
  dragCursor?: boolean
}

function BoardDueDate({ date, dueAt, status, completedAt }: { date: TaskSummary['due_date']; dueAt?: TaskSummary['due_at']; status: TaskSummary['status']; completedAt?: string | null }) {
  return <DueDate date={date} dueAt={dueAt} status={status} completedAt={completedAt} className="block whitespace-nowrap text-[11px] font-medium" />
}

function Card({ task, names, overlay, linked, dragCursor, assignOptions, hrefBase, scope }: CardProps & { overlay?: boolean; linked?: boolean }) {
  const assignee = task.assignee_id ? assignOptions?.find(option => option.id === task.assignee_id) : undefined
  const isScheduled = task.is_scheduled || Boolean(task.schedule_id)
  const assigneeName = task.assignee_id ? assignee?.name ?? names[task.assignee_id] ?? '—' : '—'
  const roleSuffix = assignee?.role ? ` (${assignee.role})` : ''
  const cardAssigneeName = roleSuffix && assigneeName.endsWith(roleSuffix)
    ? assigneeName.slice(0, -roleSuffix.length)
    : assigneeName
  const taskHref = `${hrefBase}/${task.id}${scope ? `?scope=${scope}` : ''}`
  const body = (
    <>
      <div className="mb-1.5 flex min-w-0 items-center gap-1.5">
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold text-[#045E80]">{taskCode(task.task_number)}</span>
          <span className={cn('inline-flex shrink-0 items-center rounded-md px-1.5 py-0 text-xs font-bold leading-4 ring-1 ring-inset', PRIORITY_STYLES[task.priority])}>
            {task.priority}
          </span>
        </span>
        {(task.visibility === 'private' || task.visibility === 'public') && (
          <span className={cn(
            'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-4 ring-1 ring-inset',
            task.visibility === 'private'
              ? 'bg-violet-50 text-violet-700 ring-violet-200'
              : 'bg-teal-50 text-teal-700 ring-teal-200',
          )}>
            {task.visibility === 'private'
              ? <LockKeyhole aria-hidden="true" className="h-3 w-3" />
              : <Globe2 aria-hidden="true" className="h-3 w-3" />}
            {task.visibility === 'private' ? 'Private' : 'Public'}
          </span>
        )}
      </div>
      <p className="text-sm font-medium leading-snug text-slate-900">{task.title}</p>
      <div className="mt-2 min-w-0">
        {task.client?.company_name && <p className="truncate text-xs text-slate-500">{task.client.company_name}</p>}
        <div className={cn('flex min-w-0 flex-nowrap items-center gap-1.5 text-xs text-slate-500', task.client?.company_name && 'mt-1')}>
          <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <BoardDueDate date={task.due_date} dueAt={task.due_at} status={task.status} completedAt={task.closed_at} />
          {task.status_entered_at && (
            <span className="ml-auto whitespace-nowrap text-[10px] font-medium text-slate-400" title={`Entered ${TASK_STATUS_LABELS[task.status]} at (IST)`}>
              {formatIndiaDateTime(task.status_entered_at)}
            </span>
          )}
          </div>
          {isScheduled && <span title="Scheduled task" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#F5FAE8] px-1.5 py-0.5 text-[11px] font-semibold leading-4 text-[#5B771A] ring-1 ring-inset ring-[#D3E896]"><CalendarClock aria-hidden="true" className="h-3 w-3" />Scheduled</span>}
        </div>
      </div>
    </>
  )
  return (
    <div className={cn('overflow-hidden rounded-lg border bg-white text-left transition-[border-color,box-shadow,transform] duration-200 ease-out',
      overlay ? 'task-board-card-lift rotate-0 scale-[1.045] cursor-grabbing border-[#D6DAD0] [box-shadow:0_10px_30px_-10px_rgb(2_43_59_/_0.25)]' : 'border-slate-200 [box-shadow:0_1px_2px_0_rgb(2_43_59_/_0.04),0_1px_3px_0_rgb(2_43_59_/_0.06)] hover:-translate-y-0.5 hover:border-slate-400 hover:shadow-[0_6px_14px_rgba(15,23,42,0.12)]',
      task.is_urgent && !TASK_TERMINAL_STATUSES.includes(task.status) && 'border-l-4 !border-l-red-600')}>
      {linked
        ? <TaskPrefetchLink href={taskHref} draggable={false} className={cn('block p-2.5 pb-1.5 hover:bg-slate-50/60', dragCursor && 'cursor-grab active:cursor-grabbing')}>{body}</TaskPrefetchLink>
        : <div className="p-2.5 pb-1.5">{body}</div>}
      <div className="flex min-w-0 flex-col items-start gap-1.5 border-t border-slate-100 px-2.5 py-1.5">
        {task.assignee_id
          ? <span className="flex min-w-0 items-center gap-1.5 text-xs text-slate-600"><Avatar name={cardAssigneeName} src={assignee?.avatarUrl} role={assignee?.avatarRole} size="xs" /><span className="truncate">{cardAssigneeName}</span></span>
          : <span className="text-xs italic text-slate-400">Unassigned</span>}
      </div>
    </div>
  )
}

function DraggableCard({ task, names, assignOptions, hrefBase, scope, disabled, entranceDelay }: CardProps & { disabled: boolean; entranceDelay?: number }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id, disabled })
  const suppressClickRef = useRef(false)

  // A long pointer/touch drag can be followed by the browser's delayed click
  // event. Suppress that synthetic click so dropping a card never opens it.
  useEffect(() => {
    if (isDragging) suppressClickRef.current = true
  }, [isDragging])

  useEffect(() => {
    if (isDragging || !suppressClickRef.current) return
    const timeout = window.setTimeout(() => { suppressClickRef.current = false }, 500)
    return () => window.clearTimeout(timeout)
  }, [isDragging])

  return (
    <div
      ref={setNodeRef}
      {...(!disabled ? attributes : {})}
      {...(!disabled ? listeners : {})}
      onClick={event => {
        if (!suppressClickRef.current) return
        event.preventDefault()
        event.stopPropagation()
        suppressClickRef.current = false
      }}
      data-task-card-id={task.id}
      style={entranceDelay === undefined ? undefined : { animationDelay: `${entranceDelay}ms` }}
      className={cn('task-board-card', !disabled && 'touch-none cursor-grab active:cursor-grabbing', isDragging && 'task-board-card-source-hidden')}
    >
      <Card task={task} names={names} assignOptions={assignOptions} hrefBase={hrefBase} scope={scope} linked dragCursor={!disabled} />
    </div>
  )
}

type TaskDropPreview = { status: TaskStatus; index: number; height: number }

function TaskDropPlaceholder({ height }: { height: number }) {
  return <div aria-hidden="true" className="task-board-card-placeholder w-full shrink-0" style={{ height }} />
}

const BOARD_STYLE: Record<TaskStatus, string> = {
  todo: 'bg-slate-500',
  in_manual_process: 'bg-[#0A6F94]',
  in_system_process: 'bg-sky-500',
  ready_for_review: 'bg-[#1D4B40]',
  client_review: 'bg-amber-500',
  changes_requested: 'bg-orange-500',
  completed: 'bg-[#95C12C]',
  cancelled: 'bg-red-500',
}

function ColumnHeader({ status, label, totalCount }: { status: TaskStatus; label: string; totalCount: number }) {
  return (
    <div className={cn('flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 text-white max-sm:h-7 max-sm:gap-1.5 max-sm:px-2', BOARD_STYLE[status])}>
      <h3 className="!text-white min-w-0 flex-1 truncate text-xs font-semibold">{label}</h3>
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        <span className="inline-flex aspect-square min-w-5 items-center justify-center rounded-full bg-white/20 p-0.5 text-[11px] font-semibold leading-none text-white">{totalCount}</span>
        <button type="button" aria-label={`${label} options`} className="-mr-1 inline-flex h-5 w-5 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md text-white/90 transition-colors hover:bg-white/20 hover:text-white">
          <span className="h-0.5 w-0.5 rounded-full bg-current" />
          <span className="h-0.5 w-0.5 rounded-full bg-current" />
          <span className="h-0.5 w-0.5 rounded-full bg-current" />
        </button>
      </div>
    </div>
  )
}

function Column({ status, tasks, names, assignOptions, hrefBase, scope, canDrop, canEditTask, activeTaskId, dropPreview, columnIndex }: {
  status: TaskStatus
  tasks: TaskSummary[]
  names: Record<string, string>
  assignOptions?: AssigneeOption[]
  hrefBase: string
  scope?: 'mine' | 'assigned' | 'all'
  canDrop: boolean
  canEditTask: (task: TaskSummary) => boolean
  activeTaskId: string | null
  dropPreview: TaskDropPreview | null
  columnIndex: number
}) {
  const { setNodeRef } = useDroppable({ id: status, disabled: !canDrop })
  const visibleTasks = tasks.filter(task => task.id !== activeTaskId)
  const previewIndex = dropPreview?.status === status
    ? Math.min(dropPreview.index, visibleTasks.length)
    : -1
  return (
    <div style={{ animationDelay: `${50 + columnIndex * 80}ms` }} className="task-board-column task-board-column-enter flex min-w-0 flex-1 flex-col px-[11px] pb-2.5 max-sm:px-[9px] max-sm:pb-2 sm:max-lg:px-[9px] sm:max-lg:pb-2">
      <div ref={setNodeRef}
           data-task-status={status}
           className="box-border flex w-full flex-1 flex-col gap-2 pt-2 max-sm:gap-1.5 max-sm:pt-1.5">
        <div className="relative z-10 flex flex-col gap-2 max-sm:gap-1.5">
          {visibleTasks.length === 0 && previewIndex < 0 && <EmptyTaskColumnHint />}
          {Array.from({ length: visibleTasks.length + 1 }, (_, index) => (
            <Fragment key={`task-board-slot-${status}-${index}`}>
              {index === previewIndex && dropPreview && <TaskDropPlaceholder height={dropPreview.height} />}
              {index < visibleTasks.length && (
                <DraggableCard key={visibleTasks[index].id} task={visibleTasks[index]} names={names} assignOptions={assignOptions} hrefBase={hrefBase} scope={scope} disabled={!canEditTask(visibleTasks[index])} entranceDelay={250 + columnIndex * 80 + index * 70} />
              )}
            </Fragment>
          ))}
          {activeTaskId && tasks.filter(task => task.id === activeTaskId).map(task => (
            <DraggableCard key={task.id} task={task} names={names} assignOptions={assignOptions} hrefBase={hrefBase} scope={scope} disabled={!canEditTask(task)} />
          ))}
        </div>
      </div>
    </div>
  )
}

/** Kanban: drag between columns to change status (DB triggers log activity + notify). */
export function TaskBoard({
  tasks: initial, names, assignOptions, hrefBase = '/tasks', scope, editableTaskActorId, editableStatuses, readOnly = false,
  onMyTasksCountChange, statusCounts,
}: {
  tasks: TaskSummary[]
  names: Record<string, string>
  assignOptions?: AssigneeOption[]
  hrefBase?: string
  scope?: 'mine' | 'assigned' | 'all'
  editableTaskActorId?: string
  editableStatuses?: TaskStatus[]
  readOnly?: boolean
  onMyTasksCountChange?: (delta: number) => void
  statusCounts?: Record<TaskStatus, number>
}) {
  const router = useRouter()
  const runOnce = useSingleFlight()
  const [tasks, setTasks] = useState(initial)
  const [columnCounts, setColumnCounts] = useState<Record<TaskStatus, number>>(() =>
    statusCounts ?? Object.fromEntries(TASK_STATUS_OPTIONS.map(status => [status.value, initial.filter(task => task.status === status.value).length])) as Record<TaskStatus, number>,
  )
  const [activeId, setActiveId] = useState<string | null>(null)
  const [dropPreview, setDropPreview] = useState<TaskDropPreview | null>(null)
  const [statusToast, setStatusToast] = useState<{ taskId: string; title: string; from: TaskStatus; to: TaskStatus; phase: 'enter' | 'exit'; busy: boolean } | null>(null)
  const dragPointerOffsetYRef = useRef(0)
  const statusToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const statusToastExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [error, setError] = useState('')
  const boardRootRef = useRef<HTMLDivElement | null>(null)
  const boardScrollRef = useRef<HTMLDivElement | null>(null)
  const stickyHeaderRef = useRef<HTMLDivElement | null>(null)
  const stickyHeaderTrackRef = useRef<HTMLDivElement | null>(null)
  const stickyColumnTrackRef = useRef<HTMLDivElement | null>(null)
  const allowedStatuses = (editableStatuses ?? TASK_STATUS_OPTIONS.map(status => status.value))
    .filter(status => status !== 'changes_requested')
  const canEditTask = (task: TaskSummary) =>
    !readOnly
    && (!editableTaskActorId || task.assignee_id === editableTaskActorId)
  useEffect(() => () => {
    if (statusToastTimerRef.current) clearTimeout(statusToastTimerRef.current)
    if (statusToastExitTimerRef.current) clearTimeout(statusToastExitTimerRef.current)
  }, [])
  useEffect(() => setTasks(initial), [initial])
  useEffect(() => {
    const tasksMissingStatusTime = tasks.filter(task => !task.status_entered_at)
    if (tasksMissingStatusTime.length === 0) return

    let active = true
    const taskStatuses = new Map(tasksMissingStatusTime.map(task => [task.id, task.status]))
    void createClient()
      .from('task_activity')
      .select('task_id, new_value, created_at')
      .in('task_id', tasksMissingStatusTime.map(task => task.id))
      .eq('action', 'status_changed')
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (!active || error || !data) return

        const latestStatusTimes = new Map<string, string>()
        for (const activity of data) {
          if (taskStatuses.get(activity.task_id) === activity.new_value && !latestStatusTimes.has(activity.task_id)) {
            latestStatusTimes.set(activity.task_id, activity.created_at)
          }
        }

        setTasks(current => current.map(task => {
          if (task.status_entered_at || taskStatuses.get(task.id) !== task.status) return task
          return {
            ...task,
            status_entered_at: latestStatusTimes.get(task.id) ?? task.created_at,
          }
        }))
      })

    return () => { active = false }
  }, [tasks])
  useEffect(() => {
    if (statusCounts) setColumnCounts(statusCounts)
  }, [statusCounts])

  useEffect(() => {
    const board = boardScrollRef.current
    const headerTrack = stickyHeaderTrackRef.current
    const columnTrack = stickyColumnTrackRef.current
    if (!board || !headerTrack || !columnTrack) return
    const syncStickyBoard = () => {
      const transform = `translate3d(${-board.scrollLeft}px, 0, 0)`
      headerTrack.style.transform = transform
      columnTrack.style.transform = transform
    }
    syncStickyBoard()
    board.addEventListener('scroll', syncStickyBoard, { passive: true })
    return () => board.removeEventListener('scroll', syncStickyBoard)
  }, [])

  useLayoutEffect(() => {
    const root = boardRootRef.current
    const header = stickyHeaderRef.current
    const scrollRoot = root?.closest<HTMLElement>('.app-main')
    const toolbar = scrollRoot?.querySelector<HTMLElement>('.task-filters-toolbar')
    if (!root || !header || !scrollRoot) return
    const syncStickyBoardSize = () => {
      const filterHeight = Number.parseFloat(scrollRoot.style.getPropertyValue('--task-board-sticky-top')) || toolbar?.offsetHeight || 0
      const headerHeight = header.offsetHeight
      const bodyHeight = Math.max(200, scrollRoot.clientHeight - filterHeight - headerHeight)
      root.style.setProperty('--task-board-header-height', `${headerHeight}px`)
      root.style.setProperty('--task-board-body-height', `${bodyHeight}px`)
    }
    syncStickyBoardSize()
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncStickyBoardSize)
    resizeObserver?.observe(scrollRoot)
    resizeObserver?.observe(header)
    if (toolbar) resizeObserver?.observe(toolbar)
    window.addEventListener('resize', syncStickyBoardSize)
    return () => {
      resizeObserver?.disconnect()
      window.removeEventListener('resize', syncStickyBoardSize)
      root.style.removeProperty('--task-board-header-height')
      root.style.removeProperty('--task-board-body-height')
    }
  }, [])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
  )

  async function onDragEnd(e: DragEndEvent) {
    setActiveId(null)
    setDropPreview(null)
    const id = String(e.active.id)
    const to = e.over?.id as TaskStatus | undefined
    const task = tasks.find(t => t.id === id)
    if (!task || !to || !canEditTask(task) || task.status === to) return

    if (to === 'changes_requested') {
      setError('Only the client can request changes from the client portal.')
      return
    }
    const transitionWarning = taskStatusTransitionWarning(task.status, to, {
      visibility: task.visibility,
      ticketId: task.ticket_id ?? null,
    })
    if (transitionWarning) {
      setError(transitionWarning)
      return
    }
    if (!allowedStatuses.some(status => status === to)) {
      setError('You do not have permission to move this task to that status.')
      return
    }

    const prev = tasks
    // Keep the card's status timestamp in sync with the optimistic move so the
    // new status and its entry time are visible immediately, before the
    // server round-trip completes. The server activity log remains the source
    // of truth and is reloaded after a successful update.
    const statusEnteredAt = new Date().toISOString()
    setTasks(ts => ts.map(t => (t.id === id ? { ...t, status: to, status_entered_at: statusEnteredAt } : t)))
    const previousStatus = task.status
    setColumnCounts(counts => ({
      ...counts,
      [previousStatus]: Math.max(0, counts[previousStatus] - 1),
      [to]: counts[to] + 1,
    }))
    const wasCountedInMyTasks = !TASK_TERMINAL_STATUSES.includes(task.status)
    const willBeCountedInMyTasks = !TASK_TERMINAL_STATUSES.includes(to)
    const myTaskCountDelta = scope === 'mine' && wasCountedInMyTasks !== willBeCountedInMyTasks
      ? willBeCountedInMyTasks ? 1 : -1
      : 0
    onMyTasksCountChange?.(myTaskCountDelta)
    const { data: updatedTask, error } = await createClient()
      .from('tasks')
      .update({ status: to })
      .eq('id', id)
      .select('id')
      .maybeSingle()
    if (error || !updatedTask) {
      setTasks(prev)
      setColumnCounts(counts => ({
        ...counts,
        [previousStatus]: counts[previousStatus] + 1,
        [to]: Math.max(0, counts[to] - 1),
      }))
      onMyTasksCountChange?.(-myTaskCountDelta)
      setError((error ? errorMessage(error) : 'The task status was not updated. Refresh and try again.').replace(
        'Move the task to In review before Client review',
        'Move the task to Company review before Client review',
      ))
    } else {
      setError('')
      if (statusToastTimerRef.current) clearTimeout(statusToastTimerRef.current)
      if (statusToastExitTimerRef.current) clearTimeout(statusToastExitTimerRef.current)
      setStatusToast({ taskId: task.id, title: task.title, from: previousStatus, to, phase: 'enter', busy: false })
      statusToastTimerRef.current = setTimeout(() => {
        setStatusToast(current => current ? { ...current, phase: 'exit' } : null)
        statusToastExitTimerRef.current = setTimeout(() => setStatusToast(null), 300)
      }, 3000)
      router.refresh()
    }
  }

  async function undoStatusChange() {
    const change = statusToast
    if (!change || change.busy) return
    setStatusToast(current => current ? { ...current, busy: true } : null)
    const { data: restoredTask, error: undoError } = await createClient()
      .from('tasks')
      .update({ status: change.from })
      .eq('id', change.taskId)
      .select('id')
      .maybeSingle()
    if (undoError || !restoredTask) {
      setStatusToast(current => current ? { ...current, busy: false } : null)
      setError(undoError ? errorMessage(undoError) : 'The task status could not be restored. Refresh and try again.')
      return
    }
    const movedTask = tasks.find(item => item.id === change.taskId)
    if (movedTask) {
      setTasks(current => current.map(item => item.id === change.taskId ? { ...item, status: change.from, status_entered_at: movedTask.status_entered_at } : item))
      setColumnCounts(current => ({ ...current, [change.to]: Math.max(0, current[change.to] - 1), [change.from]: current[change.from] + 1 }))
      const wasCounted = !TASK_TERMINAL_STATUSES.includes(change.to)
      const becomesCounted = !TASK_TERMINAL_STATUSES.includes(change.from)
      if (scope === 'mine' && wasCounted !== becomesCounted) onMyTasksCountChange?.(becomesCounted ? 1 : -1)
    }
    setStatusToast(null)
    setError('')
    router.refresh()
  }

  const active = tasks.find(t => t.id === activeId)

  function onDragStart(event: DragStartEvent) {
    const task = tasks.find(item => item.id === String(event.active.id))
    if (!task) return
    const sourceTasks = tasks.filter(item => item.status === task.status)
    const index = sourceTasks.findIndex(item => item.id === task.id)
    const initialRect = event.active.rect.current.initial
    const height = initialRect?.height ?? 0
    const activator = event.activatorEvent as MouseEvent | TouchEvent
    const pointerY = 'touches' in activator ? activator.touches[0]?.clientY : activator.clientY
    dragPointerOffsetYRef.current = initialRect && typeof pointerY === 'number'
      ? pointerY - initialRect.top
      : height / 2
    setActiveId(task.id)
    setDropPreview({ status: task.status, index: Math.max(0, index), height })
  }

  function onDragMove(event: DragMoveEvent) {
    const status = event.over?.id
    if (!status || !TASK_STATUS_OPTIONS.some(option => option.value === status)) return
    const target = boardRootRef.current?.querySelector<HTMLElement>(`[data-task-status="${status}"]`)
    const activeRect = event.active.rect.current.translated
    if (!target || !activeRect) return

    const activeTaskId = String(event.active.id)
    const pointerY = activeRect.top + dragPointerOffsetYRef.current
    const cards = Array.from(target.querySelectorAll<HTMLElement>('[data-task-card-id]'))
      .filter(card => card.dataset.taskCardId !== activeTaskId)
    const index = cards.findIndex(card => pointerY < card.getBoundingClientRect().top + card.getBoundingClientRect().height / 2)
    const height = event.active.rect.current.initial?.height ?? dropPreview?.height ?? activeRect.height
    const nextPreview = { status: status as TaskStatus, index: index < 0 ? cards.length : index, height }
    setDropPreview(previous => previous?.status === nextPreview.status
      && previous.index === nextPreview.index
      && previous.height === nextPreview.height
      ? previous
      : nextPreview)
  }

  return (
    <div ref={boardRootRef} className="task-board-entrance mb-4">
      {error && (
        <p role="alert" className="mb-3 flex items-center gap-1.5 rounded-lg border border-amber-100 bg-amber-50/70 px-3 py-1.5 text-xs text-amber-800">
          <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 flex-shrink-0 text-amber-600" />
          <span className="min-w-0 flex-1">{error}</span>
          <button
            type="button"
            aria-label="Dismiss warning"
            onClick={() => setError('')}
            className="flex-shrink-0 rounded p-0.5 text-amber-700 hover:bg-amber-100 hover:text-amber-900"
          >
            <X aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </p>
      )}
      <DndContext
        id="task-board"
        sensors={sensors}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragEnd={event => void runOnce('drag-update', () => onDragEnd(event))}
        onDragCancel={() => {
          setActiveId(null)
          setDropPreview(null)
        }}
      >
        <div ref={stickyHeaderRef} className="sticky z-40" style={{ top: 'var(--task-board-sticky-top, 0px)' }}>
          <div className="overflow-hidden bg-[var(--crm-app-bg)]">
            <div ref={stickyHeaderTrackRef} className="grid auto-cols-[minmax(240px,1fr)] grid-flow-col gap-3 will-change-transform max-sm:auto-cols-[minmax(12rem,calc((100vw_-_3rem)_/_2))] max-sm:gap-2 sm:max-lg:auto-cols-[minmax(220px,1fr)] sm:max-lg:gap-2 2xl:auto-cols-[minmax(240px,1fr)]">
              {TASK_STATUS_OPTIONS.map((status, index) => (
                <div key={status.value} style={{ animationDelay: `${50 + index * 80}ms` }} className="task-board-column task-board-column-enter min-w-0 overflow-hidden rounded-t-xl border border-b-0 border-slate-200 bg-white px-2.5 pt-2.5 max-sm:rounded-t-lg max-sm:px-2 max-sm:pt-2 sm:max-lg:px-2 sm:max-lg:pt-2">
                  <ColumnHeader status={status.value} label={status.label} totalCount={columnCounts[status.value]} />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="pointer-events-none sticky z-0 overflow-hidden bg-[var(--crm-app-bg)]" style={{ top: 'calc(var(--task-board-sticky-top, 0px) + var(--task-board-header-height, 0px))', height: 'var(--task-board-body-height, 200px)' }}>
          <div ref={stickyColumnTrackRef} className="grid h-full auto-cols-[minmax(240px,1fr)] grid-flow-col gap-3 max-sm:auto-cols-[minmax(12rem,calc((100vw_-_3rem)_/_2))] max-sm:gap-2 sm:max-lg:auto-cols-[minmax(220px,1fr)] sm:max-lg:gap-2 2xl:auto-cols-[minmax(240px,1fr)]">
            {TASK_STATUS_OPTIONS.map(status => (
              <div
                key={status.value}
                className="min-w-0 rounded-b-xl border border-t-0 border-slate-200 bg-white max-sm:rounded-b-lg"
                style={{ backgroundImage: 'radial-gradient(rgba(148,163,184,.24) 1px, transparent 1px)', backgroundSize: '14px 14px' }}
              />
            ))}
          </div>
        </div>
        <div
          ref={boardScrollRef}
          className={cn('relative z-10 -mx-4 grid min-h-[var(--task-board-body-height,200px)] auto-cols-[minmax(240px,1fr)] grid-flow-col gap-3 overflow-x-auto px-4 pb-0 max-sm:auto-cols-[minmax(12rem,calc((100vw_-_3rem)_/_2))] max-sm:gap-2 sm:max-lg:auto-cols-[minmax(220px,1fr)] sm:max-lg:gap-2 sm:mx-0 sm:px-0 2xl:auto-cols-[minmax(240px,1fr)]', tasks.length === 0 && '!min-h-0')}
          style={{
            overflowY: 'hidden',
            marginTop: 'calc(-1 * var(--task-board-body-height, 200px))',
            ...(tasks.length === 0 ? { height: 'var(--task-board-body-height, 200px)' } : {}),
          }}
        >
          {TASK_STATUS_OPTIONS.map((status, index) => (
            <Column
              key={status.value}
              columnIndex={index}
              status={status.value}
              names={names}
              assignOptions={assignOptions}
              hrefBase={hrefBase}
              scope={scope}
              canDrop={!readOnly}
              canEditTask={canEditTask}
              activeTaskId={activeId}
              dropPreview={dropPreview}
              tasks={tasks.filter(task => task.status === status.value)}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={{ duration: 550, easing: 'cubic-bezier(.34,1.56,.64,1)' }}>
          {active && <Card task={active} names={names} assignOptions={assignOptions} hrefBase={hrefBase} scope={scope} overlay />}
        </DragOverlay>
      </DndContext>
      {statusToast && (
        <div key={`${statusToast.taskId}-${statusToast.to}`} role="status" aria-live="polite" aria-atomic="true" className={`task-status-toast task-status-toast--${statusToast.phase}`}>
          <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-[#95C12C]" strokeWidth={2.75} />
          <span className="min-w-0 truncate">{statusToast.title} → {TASK_STATUS_LABELS[statusToast.to]}</span>
          <button type="button" disabled={statusToast.busy} onClick={() => void undoStatusChange()} className="task-status-toast-undo" aria-label={`Undo move to ${TASK_STATUS_LABELS[statusToast.to]}`}>
            {statusToast.busy ? 'Undoing…' : 'Undo'}
          </button>
        </div>
      )}
    </div>
  )
}
