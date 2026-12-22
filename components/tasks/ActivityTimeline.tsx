import { ACTIVITY_LABELS, TASK_STATUS_LABELS, TICKET_STATUS_LABELS, TICKET_STATUS_LABELS_CLIENT } from '@/lib/constants'
import { formatDate, formatIndiaDateTime, formatRelative } from '@/lib/utils'
import type { ActivityEntry } from '@/types/database'
import type { ReactNode } from 'react'
import { ActivityItem, activitySymbol } from '@/components/tasks/ActivityMarker'

function describe(a: ActivityEntry, names: Record<string, string>, kind: 'task' | 'ticket', audience: 'staff' | 'client'): ReactNode {
  const label = ACTIVITY_LABELS[a.action] ?? a.action.replace(/_/g, ' ')
  const statusLabels: Record<string, string> = kind === 'task'
    ? TASK_STATUS_LABELS
    : audience === 'client' ? TICKET_STATUS_LABELS_CLIENT : TICKET_STATUS_LABELS
  switch (a.action) {
    case 'created':
      return 'created it'
    case 'status_changed':
      if (kind === 'ticket' && a.old_value === 'closed' && (a.new_value === 'assigned' || a.new_value === 'unassigned')) return 'reopened the ticket'
      if (a.old_value && a.new_value) {
        return `moved from ${statusLabels[a.old_value] ?? a.old_value} to ${statusLabels[a.new_value] ?? a.new_value}`
      }
      return `set the status to ${statusLabels[a.new_value ?? ''] ?? a.new_value ?? 'unknown'}`
    case 'workflow_activated': {
      const previousAssignee = a.old_value ? names[a.old_value] ?? 'the previous assignee' : 'the previous assignee'
      return <>can now see the task in {statusLabels[a.new_value ?? 'todo'] ?? 'Todo'} (after the previous assignee <strong className="font-semibold text-slate-900">{previousAssignee}</strong> completed the task)</>
    }
    case 'assignee_changed':
      if (!a.new_value) return 'unassigned it'
      return a.old_value
        ? `reassigned it from ${names[a.old_value] ?? 'a team member'} to ${names[a.new_value] ?? 'a team member'}`
        : `assigned it to ${names[a.new_value] ?? 'a team member'}`
    case 'due_date_changed':
      return a.new_value ? `set the due date to ${formatDate(a.new_value)}` : 'removed the due date'
    case 'priority_changed':
      return `changed priority ${a.old_value} → ${a.new_value}`
    case 'urgent_changed':
      return a.new_value === 'true' ? 'marked it urgent' : 'cleared the urgent flag'
    case 'internal_change_requested': {
      try {
        const metadata = a.new_value ? JSON.parse(a.new_value) as { previous_assignee_id?: string } : null
        const previousAssignee = metadata?.previous_assignee_id ? names[metadata.previous_assignee_id] ?? 'the previous assignee' : 'the previous assignee'
        return <>requested changes from <strong className="font-semibold text-slate-900">{previousAssignee}</strong></>
      } catch {
        return 'requested changes from the previous assignee'
      }
    }
    case 'task_deleted': {
      const metadata = a.metadata
      const taskNumber = typeof metadata?.task_number === 'number' || typeof metadata?.task_number === 'string'
        ? `GP-${metadata.task_number}`
        : a.old_value ?? 'the linked task'
      const title = typeof metadata?.title === 'string' && metadata.title.trim() ? ` “${metadata.title}”` : ''
      const assignee = typeof metadata?.assignee_id === 'string'
        ? names[metadata.assignee_id] ?? 'a team member'
        : 'Unassigned'
      const assignedBy = typeof metadata?.assigned_by === 'string'
        ? names[metadata.assigned_by] ?? 'a team member'
        : null
      const history = Array.isArray(metadata?.assignment_history) ? metadata.assignment_history : []
      const assignmentTrail = history
        .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
        .map(entry => {
          const nextAssignee = typeof entry.new_value === 'string' && entry.new_value
            ? names[entry.new_value] ?? 'a team member'
            : 'Unassigned'
          const changedBy = typeof entry.actor_id === 'string'
            ? names[entry.actor_id] ?? 'a team member'
            : 'System'
          return `${nextAssignee} by ${changedBy}`
        })
      const reassignment = assignmentTrail.length > 0
        ? `; assignment history: ${assignmentTrail.join(' → ')}`
        : ''
      return `deleted linked task ${taskNumber}${title} (assigned to ${assignee}${assignedBy ? ` by ${assignedBy}` : ''}${reassignment})`
    }
    default:
      return label
  }
}

export type TaskCreation = {
  createdAt: string
  creatorId: string | null
  assignerId: string | null
  assigneeIds: string[]
}

export function taskCreationDetails(
  task: { created_at: string; created_by?: string | null; assigned_by: string | null; assignee_id: string | null },
  activity: ActivityEntry[],
  groupAssigneeIds?: string[],
): TaskCreation {
  const created = activity.find(entry => entry.action === 'created')
  const changes = activity.filter(entry => entry.action === 'assignee_changed')
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
  const firstChange = changes[0]
  const initialChange = firstChange && firstChange.old_value === null
    && firstChange.created_at === task.created_at ? firstChange : null
  const initialId = initialChange ? initialChange.new_value : firstChange ? firstChange.old_value : task.assignee_id
  return {
    createdAt: task.created_at,
    creatorId: created?.actor_id ?? task.created_by ?? null,
    assignerId: initialChange?.actor_id ?? (firstChange && !initialChange ? null : task.assigned_by),
    assigneeIds: groupAssigneeIds?.length ? groupAssigneeIds : initialId ? [initialId] : [],
  }
}

export function ActivityTimeline({ activity, names, kind = 'task', audience = 'staff', taskCreation }: { activity: ActivityEntry[]; names: Record<string, string>; kind?: 'task' | 'ticket'; audience?: 'staff' | 'client'; taskCreation?: TaskCreation }) {
  if (kind === 'task' && taskCreation) {
    const entries = activity.filter(entry => entry.action !== 'created' && !(
      entry.created_at === taskCreation.createdAt && (
        (entry.action === 'status_changed' && entry.old_value === null)
        || (entry.action === 'assignee_changed' && entry.old_value === null)
      )
    ))
    const creator = taskCreation.creatorId ? names[taskCreation.creatorId] ?? 'Someone' : 'System'
    const assignees = taskCreation.assigneeIds.map(id => names[id] ?? 'a team member').join(', ')
    const sameAssigner = taskCreation.assignerId && taskCreation.assignerId === taskCreation.creatorId
    return (
      <ol className="relative">
        {entries.map(a => (
          <ActivityItem key={a.id} symbol={activitySymbol(a.action, a.new_value, a.old_value)}>
            <div className="pt-0.5">
              <p className="min-w-0 text-[13px] leading-5 text-slate-700">
                <span className="font-semibold text-slate-900">{a.actor_id ? names[a.actor_id] ?? 'Someone' : 'System'}</span>{' '}
                {describe(a, names, kind, audience)}
              </p>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-slate-500">
                <time dateTime={a.created_at}>{formatIndiaDateTime(a.created_at)}</time>
                <span>{formatRelative(a.created_at)}</span>
              </div>
            </div>
          </ActivityItem>
        ))}
        <ActivityItem symbol="created">
          <div className="pt-0.5">
            <p className="min-w-0 text-[13px] leading-5 text-slate-700">
              <span className="font-semibold text-slate-900">{creator}</span> created the task
              {assignees && sameAssigner ? <> and assigned it to {assignees}</> : null}
            </p>
            {assignees && !sameAssigner && <p className="text-xs text-slate-600">Assigned to {assignees}</p>}
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-slate-500">
              <time dateTime={taskCreation.createdAt}>{formatIndiaDateTime(taskCreation.createdAt)}</time>
              <span>{formatRelative(taskCreation.createdAt)}</span>
            </div>
          </div>
        </ActivityItem>
      </ol>
    )
  }
  if (activity.length === 0) return <p className="text-sm text-slate-400">No activity yet.</p>
  const initialAssignments = new Map<string, string>()
  const combinedIds = new Set<string>()
  for (const created of activity.filter(entry => entry.action === 'created')) {
    for (const initialStatus of activity.filter(entry => entry.action === 'status_changed'
      && entry.old_value === null && entry.new_value === 'todo' && entry.created_at === created.created_at)) {
      combinedIds.add(initialStatus.id)
    }
    const assignment = activity.find(entry => entry.action === 'assignee_changed' && entry.old_value === null && entry.new_value
      && entry.created_at === created.created_at && entry.actor_id === created.actor_id)
    if (assignment?.new_value) {
      initialAssignments.set(created.id, assignment.new_value)
      combinedIds.add(assignment.id)
    }
  }
  return (
    <ol className="relative">
      {activity.filter(a => !combinedIds.has(a.id)).map(a => (
        <ActivityItem key={a.id} symbol={activitySymbol(a.action, a.new_value, a.old_value)}>
          <div className="pt-0.5">
            <p className="min-w-0 text-[13px] leading-5 text-slate-700">
              <span className="font-semibold text-slate-900">{a.actor_id ? names[a.actor_id] ?? 'Someone' : 'System'}</span>{' '}
              {initialAssignments.has(a.id)
                ? `created and assigned it to ${names[initialAssignments.get(a.id) ?? ''] ?? 'a team member'}`
                : describe(a, names, kind, audience)}
            </p>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-slate-500">
              <time dateTime={a.created_at}>{formatIndiaDateTime(a.created_at)}</time>
              <span>{formatRelative(a.created_at)}</span>
            </div>
          </div>
        </ActivityItem>
      ))}
    </ol>
  )
}
