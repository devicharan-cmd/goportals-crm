'use client'

import { useState } from 'react'
import { AlertTriangle, Flag, Globe2, LockKeyhole, X } from 'lucide-react'
import { StaffIdentity } from '@/components/ui/primitives'
import { NO_TICKET_LABEL, PRIORITY_OPTIONS, TASK_STATUS_LABELS } from '@/lib/constants'
import { formatDate, formatDateTime } from '@/lib/utils'
import type { AssigneeOption } from '@/components/tasks/AssignButton'
import { TaskStatusSelect } from '@/components/tasks/TaskStatusSelect'
import { TaskPrioritySelect, TaskUrgentToggle } from '@/components/tasks/TaskPropertyControls'
import { InternalChangeRequestButton } from '@/components/tasks/InternalChangeRequestButton'
import type { AppRole, Task, TaskStatus } from '@/types/database'

/** Task properties and permitted inline controls shown in the task detail sidebar. */
export function TaskProperties({
  task, ticketLabel, assignees, assigneeName, assignedBy, assignedAt,
  workflowAssignees, activeAssigneeId,
  canChangeStatus = false,
  canEditPriority = false, canEditUrgent = false,
  canRequestChanges = false,
}: {
  task: Task
  ticketLabel?: string | null
  assignees: AssigneeOption[]
  assigneeName: string | null
  assignedBy?: { name: string; avatarUrl: string | null; role: AppRole } | null
  assignedAt?: string | null
  workflowAssignees?: { sequence: number; name: string; status: TaskStatus; isCurrent: boolean }[]
  activeAssigneeId?: string
  canChangeStatus?: boolean
  canEditPriority?: boolean
  canEditUrgent?: boolean
  canRequestChanges?: boolean
}) {
  const [statusWarning, setStatusWarning] = useState('')
  const row = 'grid grid-cols-[100px_1fr] items-center gap-3'
  const label = 'text-xs font-medium text-slate-500'
  const value = 'min-w-0 text-sm text-slate-800'
  const currentAssignee = assignees.find(assignee => assignee.id === (activeAssigneeId ?? task.assignee_id))
  const priorityLabel = PRIORITY_OPTIONS.find(option => option.value === task.priority)?.label ?? task.priority
  const visibilityLabel = task.visibility === 'public' ? 'Public' : task.visibility === 'private' ? 'Private' : '—'
  const ticketContext = task.ticket_id === null
    ? NO_TICKET_LABEL
    : ticketLabel ?? '—'
  return (
    <div className="space-y-4">
      {statusWarning && (
        <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-amber-100 bg-amber-50/70 px-2.5 py-2 text-xs text-amber-800">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-amber-600" />
          <span className="min-w-0 flex-1">{statusWarning}</span>
          <button
            type="button"
            aria-label="Dismiss warning"
            onClick={() => setStatusWarning('')}
            className="flex-shrink-0 rounded p-0.5 text-amber-700 hover:bg-amber-100 hover:text-amber-900"
          >
            <X aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </p>
      )}
      <div className={row}>
        <span className={label}>Status</span>
        {canChangeStatus
          ? <TaskStatusSelect
              taskId={task.id}
              status={task.status as TaskStatus}
              visibility={task.visibility}
              ticketId={task.ticket_id}
              onWarning={setStatusWarning}
            />
          : <span className={value}>{TASK_STATUS_LABELS[task.status]}</span>}
      </div>

      {canRequestChanges && <InternalChangeRequestButton taskId={task.id} />}

      <div className={row}>
        <span className={label}>Priority</span>
        {canEditPriority
          ? <TaskPrioritySelect taskId={task.id} priority={task.priority} />
          : <span className={value}>{priorityLabel}</span>}
      </div>

      <div className={row}>
        <span className={label}>Visibility</span>
        <span className={value}>
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
            task.visibility === 'public'
              ? 'bg-teal-50 text-teal-700 ring-teal-200'
              : task.visibility === 'private'
                ? 'bg-violet-50 text-violet-700 ring-violet-200'
                : 'bg-slate-50 text-slate-500 ring-slate-200'
          }`}>
            {task.visibility === 'private'
              ? <LockKeyhole aria-hidden="true" className="h-3.5 w-3.5" />
              : task.visibility === 'public'
                ? <Globe2 aria-hidden="true" className="h-3.5 w-3.5" />
                : null}
            {visibilityLabel}
          </span>
        </span>
      </div>

      <div className={row}>
        <span className={label}>Ticket</span>
        <span className={value}>
          <span className={`inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
            ticketContext === '—'
              ? 'bg-slate-50 text-slate-500 ring-slate-200'
              : 'bg-sky-50 text-sky-700 ring-sky-200'
          }`}>
            {ticketContext}
          </span>
        </span>
      </div>

      <div className={row}>
        <span className={label}>Current assignee</span>
        <div className="min-w-0">
          {activeAssigneeId || task.assignee_id
            ? <StaffIdentity
                name={assigneeName}
                src={currentAssignee?.avatarUrl}
                role={currentAssignee?.avatarRole}
                roleLabel={currentAssignee?.role}
              />
            : <span className="text-sm italic text-slate-400">Unassigned</span>}
        </div>
      </div>

      {workflowAssignees && workflowAssignees.length > 1 && (
        <div className="grid grid-cols-[100px_1fr] items-start gap-3">
          <span className={`${label} pt-0.5`}>Assignees</span>
          <ol className="min-w-0 space-y-1.5 text-sm text-slate-700">
            {workflowAssignees.map(assignee => (
              <li key={assignee.sequence} className={`flex min-w-0 items-center gap-2 ${assignee.isCurrent ? 'font-semibold text-[#045E80]' : ''}`}>
                <span className="inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600">{assignee.sequence}</span>
                <span className="min-w-0 truncate">{assignee.name}</span>
                <span className="ml-auto flex-shrink-0 text-[11px] font-normal text-slate-400">{assignee.status.replaceAll('_', ' ')}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {assignedBy && (
        <div className={row}>
          <span className={label}>Assigned by</span>
          <StaffIdentity name={assignedBy.name} src={assignedBy.avatarUrl} role={assignedBy.role} />
        </div>
      )}

      {task.is_scheduled && (
        <>
          <div className={row}>
            <span className={label}>Assigned date &amp; time</span>
            <span className={value}>{formatDateTime(assignedAt)}</span>
          </div>
          <div className={row}>
            <span className={label}>Due date</span>
            <span className={value}>{task.due_at ? formatDateTime(task.due_at) : task.due_date ? formatDate(task.due_date) : 'No due date'}</span>
          </div>
        </>
      )}

      {!task.is_scheduled && assignedAt && (
        <div className={row}>
          <span className={label}>Assigned</span>
          <span className={value}>{formatDateTime(assignedAt)}</span>
        </div>
      )}

      {!task.is_scheduled && <div className={row}>
        <span className={label}>Due date</span>
        <span className={value}>
          {task.due_at ? formatDateTime(task.due_at) : task.due_date ? formatDate(task.due_date) : 'No due date'}
        </span>
      </div>}

      <div className={row}>
        <span className={label}>Urgent</span>
        {canEditUrgent
          ? <TaskUrgentToggle taskId={task.id} isUrgent={task.is_urgent} />
          : <span className="inline-flex items-center gap-2 text-sm text-slate-600">
              {task.is_urgent && <Flag className="h-3.5 w-3.5 text-red-600" />}
              {task.is_urgent ? 'Yes' : 'No'}
            </span>}
      </div>
    </div>
  )
}
