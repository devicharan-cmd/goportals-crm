import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Clock3, Globe2, LockKeyhole } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireStaff } from '@/lib/auth'
import { assigneeOptionsFor, getTaskPageLookups, nameMap, profileIdsReportingTo, resolveTaskId, TASK_LIST_SELECT, taskAssigneeOptionsFor } from '@/lib/queries'
import { TaskCode } from '@/components/tasks/TaskCode'
import { Card, CardHeader } from '@/components/ui/primitives'
import { Badge, PriorityBadge, StatusBadge, UrgentBadge, DueDatePill } from '@/components/ui/badges'
import { NO_TICKET_LABEL, TASK_STATUS_DOT, TASK_STATUS_LABELS, TASK_STATUS_STYLES, TASK_TERMINAL_STATUSES } from '@/lib/constants'
import { TaskProperties } from '@/components/tasks/TaskProperties'
import { CONVERSATION_CONTENT_CLASS, CONVERSATION_PANEL_CLASS } from '@/lib/conversation-layout'
import { CommentThread } from '@/components/tasks/CommentThread'
import { ActivityPanel } from '@/components/tasks/ActivityPanel'
import { taskCreationDetails } from '@/components/tasks/ActivityTimeline'
import { MarketplacePlatformLabel } from '@/components/shared/Marketplace'
import { TimeLogPanel } from '@/components/tasks/TimeLogPanel'
import { TaskReassignmentHistory } from '@/components/tasks/TaskReassignmentHistory'
import { ChecklistPanel } from '@/components/tasks/ChecklistPanel'
import { ClaimButton } from '@/components/tasks/ClaimButton'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { AssignButton } from '@/components/tasks/AssignButton'
import { TaskEditModal } from '@/components/tasks/TaskEditModal'
import { TaskScheduleControl } from '@/components/tasks/TaskScheduleControl'
import { FileAttachmentDownload } from '@/components/shared/FileAttachmentDownload'
import { TaskDetailBackLink } from '@/components/tasks/TaskDetailBackLink'
import { SignedClientAvatar } from '@/components/shared/SignedClientAvatar'
import { TYPE_LABELS } from '@/lib/constants'
import { dueState, formatDate, formatDateTime, formatIndiaDateTime, formatRelative, formatTime, taskCode, ticketCode } from '@/lib/utils'
import type { TaskActivity, TaskAssigneeHistoryItem, TaskChecklistItem, TaskComment, TaskListItem, TaskStatus, TimeLog } from '@/types/database'

export function generateMetadata() {
  return { title: 'Task' }
}

export default async function TaskDetailPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ scope?: string; view?: string }> }) {
  const [params, searchParams] = await Promise.all([props.params, props.searchParams])
  const mePromise = requireStaff()
  const [supabase, taskId] = await Promise.all([createClient(), resolveTaskId(params.id)])
  if (!taskId) {
    await mePromise
    notFound()
  }

  const [
    { data },
    { data: comments },
    { data: activity, error: activityError },
    { data: logs },
    { data: checklist, error: checklistError },
    taskPageLookups,
    { data: platforms, error: platformsError },
    { data: services, error: servicesError },
    { data: taskAttachments, error: attachmentsError },
    { data: reassignmentNotes, error: reassignmentNotesError },
    me,
  ] = await Promise.all([
    supabase.from('tasks').select(`${TASK_LIST_SELECT}, ticket:tickets(id, ticket_number, subject)`).eq('id', taskId).maybeSingle(),
    supabase.from('task_comments').select('*').eq('task_id', taskId).order('created_at'),
    supabase.from('task_activity').select('*').eq('task_id', taskId).order('created_at', { ascending: false }),
    supabase.from('time_logs').select('*').eq('task_id', taskId).order('logged_date', { ascending: false }),
    supabase.from('task_checklist_items').select('*').eq('task_id', taskId).order('sort_order'),
    // Reuse the same lookup RPC as the task page instead of making separate
    // requests for profiles, clients, departments, and department membership.
    getTaskPageLookups({ includePeople: true, includeAssignments: true }),
    supabase.from('platforms').select('id, name, category, is_active, sort_order').order('sort_order'),
    supabase.from('services').select('id, name, description, is_active, sort_order').order('sort_order'),
    supabase.from('task_attachments')
      .select('id, comment_id, uploaded_by, storage_path, file_name, mime_type, size_bytes')
      .eq('task_id', taskId),
    supabase.from('task_assignment_notes').select('task_activity_id, note').eq('task_id', taskId),
    mePromise,
  ])
  if (checklistError) throw new Error(checklistError.message)
  if (activityError) throw new Error(activityError.message)
  if (attachmentsError) throw new Error(attachmentsError.message)
  if (reassignmentNotesError) throw new Error(reassignmentNotesError.message)
  if (platformsError) throw new Error(platformsError.message)
  if (servicesError) throw new Error(servicesError.message)
  const lookups = { ...taskPageLookups, platforms: platforms ?? [], services: services ?? [] }
  if (!data) {
    const destination = searchParams.scope === 'mine' || searchParams.scope === 'assigned' || searchParams.scope === 'all'
      ? `/tasks?scope=${searchParams.scope}`
      : '/tasks'
    redirect(destination)
  }
  const task = data as TaskListItem & {
    ticket: { id: string; ticket_number: number; subject: string } | null
  }
  const groupedTaskRowsPromise = task.task_group_id
    ? supabase.from('tasks').select('id, assignee_id, assignee_sequence, status').eq('task_group_id', task.task_group_id).order('assignee_sequence')
    : Promise.resolve({ data: [], error: null })
  const scheduleResultPromise = task.schedule_id
    ? supabase.from('task_schedules').select('id, created_by, enabled, repeat_type, interval_days, start_date, schedule_time, created_at, current_task_id').eq('id', task.schedule_id).maybeSingle()
    : task.is_scheduled
      ? supabase.from('task_schedules').select('id, created_by, enabled, repeat_type, interval_days, start_date, schedule_time, created_at, current_task_id').eq('task_id', task.id).maybeSingle()
      : Promise.resolve({ data: null, error: null })
  const clientImagePath = task.client?.company_profile_image_path
  const editClients = lookups.clients
  // Client avatars are signed in the browser after the task detail has painted.
  // Keep private image storage off the server-render critical path.
  const attachmentUrlsPromise = taskAttachments?.length
    ? Promise.all([
        supabase.storage.from('task-files').createSignedUrls(taskAttachments.map(file => file.storage_path), 3600),
        supabase.storage.from('task-files').createSignedUrls(taskAttachments.map(file => file.storage_path), 3600, { download: true }),
      ])
    : Promise.resolve(null)
  const [groupedTaskRowsResult, scheduleResult, attachmentUrlResults] = await Promise.all([
    groupedTaskRowsPromise,
    scheduleResultPromise,
    attachmentUrlsPromise,
  ])
  const editClientImageUrlByPath: Record<string, string> = {}
  const { data: groupedTaskRows, error: groupedTaskRowsError } = groupedTaskRowsResult
  if (groupedTaskRowsError) throw new Error(groupedTaskRowsError.message)
  const { data: workflowActivity, error: workflowActivityError } = task.task_group_id && (groupedTaskRows ?? []).length > 1
    ? await supabase.from('task_activity').select('*').in('task_id', (groupedTaskRows ?? []).map(row => row.id)).order('created_at', { ascending: false })
    : { data: null, error: null }
  if (workflowActivityError) throw new Error(workflowActivityError.message)
  const activityForWorkflow = (workflowActivity ?? activity) as TaskActivity[]
  const currentTaskActivity = (activity ?? []) as TaskActivity[]
  const { data: taskSchedule, error: scheduleError } = scheduleResult
  if (scheduleError) throw new Error(scheduleError.message)
  // Activity is already loaded for this page; derive assignment history from
  // it instead of issuing a second RPC that scans the same task activity.
  const peopleById = new Map(lookups.people.map(person => [person.id, person]))
  const assigneeHistoryByProfile = new Map<string, TaskAssigneeHistoryItem>()
  if (task.assignee_id) {
    const currentAssignee = peopleById.get(task.assignee_id)
    assigneeHistoryByProfile.set(task.assignee_id, {
      task_id: task.id,
      profile_id: task.assignee_id,
      full_name: currentAssignee?.full_name || 'Former assignee',
      avatar_url: currentAssignee?.avatar_url ?? null,
      role: currentAssignee?.role ?? null,
      assigned_at: task.assigned_at,
      is_current: true,
    })
  }
  for (const entry of (activity ?? []) as TaskActivity[]) {
    const formerAssigneeId = entry.action === 'assignee_changed' ? entry.old_value : null
    if (!formerAssigneeId || !/^[0-9a-f-]{36}$/i.test(formerAssigneeId) || formerAssigneeId === task.assignee_id) continue
    const existing = assigneeHistoryByProfile.get(formerAssigneeId)
    if (existing && existing.assigned_at && existing.assigned_at >= entry.created_at) continue
    const formerAssignee = peopleById.get(formerAssigneeId)
    assigneeHistoryByProfile.set(formerAssigneeId, {
      task_id: task.id,
      profile_id: formerAssigneeId,
      full_name: formerAssignee?.full_name || 'Former assignee',
      avatar_url: formerAssignee?.avatar_url ?? null,
      role: formerAssignee?.role ?? null,
      assigned_at: entry.created_at,
      is_current: false,
    })
  }
  const assigneeHistory = [...assigneeHistoryByProfile.values()]
  const currentlySelfAssigned = Boolean(task.assignee_id
    && task.created_by === task.assignee_id
    && task.assigned_by === task.assignee_id)
  const retainsSelfAssignmentControl = !task.task_group_id
    && !task.is_scheduled
    && task.created_by === me.id
    && (currentlySelfAssigned
      || ((activity ?? []) as TaskActivity[]).some(entry =>
        entry.action === 'assignee_changed'
        && entry.actor_id === me.id
        && entry.old_value === me.id))
  const isFormerAssignee = !retainsSelfAssignmentControl
    && task.assignee_id !== me.id
    && task.assigned_by !== me.id
    && assigneeHistory.some(assignee => assignee.profile_id === me.id && !assignee.is_current)
  const canViewThroughHierarchy = task.assignee_id !== null
    && profileIdsReportingTo(me.id, lookups).has(task.assignee_id)
  if (isFormerAssignee && task.created_by !== me.id && me.role !== 'super_admin' && !canViewThroughHierarchy) {
    const destination = searchParams.scope === 'mine' || searchParams.scope === 'assigned' || searchParams.scope === 'all'
      ? `/tasks?scope=${searchParams.scope}`
      : '/tasks'
    redirect(destination)
  }
  const noteByActivity = Object.fromEntries((reassignmentNotes ?? []).map(note => [note.task_activity_id, note.note]))
  const [signedResult, downloadResult] = attachmentUrlResults ?? [
    { data: [], error: null },
    { data: [], error: null },
  ]
  const { data: signedAttachments, error: signedAttachmentsError } = signedResult
  const { data: downloadAttachments, error: downloadAttachmentsError } = downloadResult
  if (signedAttachmentsError) throw new Error(signedAttachmentsError.message)
  if (downloadAttachmentsError) throw new Error(downloadAttachmentsError.message)
  const signedUrlByPath = new Map((signedAttachments ?? []).map(file => [file.path, file.signedUrl]))
  const downloadUrlByPath = new Map((downloadAttachments ?? []).map(file => [file.path, file.signedUrl]))
  const commentAttachments = (taskAttachments ?? []).map(file => {
    const signedUrl = signedUrlByPath.get(file.storage_path)
    const downloadUrl = downloadUrlByPath.get(file.storage_path)
    if (!signedUrl || !downloadUrl) throw new Error(`Could not create signed URLs for task attachment ${file.file_name}`)
    return { ...file, signedUrl, downloadUrl }
  })
  const taskFileAttachments = commentAttachments.filter(file => file.comment_id === null)
  const names = nameMap(lookups.people)
  const activityNames = Object.fromEntries(assigneeHistory.map(assignee => [assignee.profile_id, assignee.full_name]))
  const taskActivityNames = { ...names, ...activityNames }
  const taskActivityRoles = {
    ...Object.fromEntries(lookups.people.map(person => [person.id, person.role])),
    ...Object.fromEntries(assigneeHistory.flatMap(assignee => assignee.role ? [[assignee.profile_id, assignee.role]] : [])),
  }
  const taskActivityAvatars = {
    ...Object.fromEntries(lookups.people.map(person => [person.id, person.avatar_url])),
    ...Object.fromEntries(assigneeHistory.map(assignee => [assignee.profile_id, assignee.avatar_url])),
  }
  const activeWorkflowRow = (groupedTaskRows ?? []).find(row => row.status === 'changes_requested')
    ?? (groupedTaskRows ?? []).find(row => row.status !== 'completed' && row.status !== 'cancelled')
  const workflowAssignees = (groupedTaskRows ?? []).map(row => ({
    sequence: row.assignee_sequence ?? 0,
    name: names[row.assignee_id ?? ''] ?? activityNames[row.assignee_id ?? ''] ?? 'Staff member',
    status: row.status as TaskStatus,
    isCurrent: row.id === (activeWorkflowRow?.id ?? task.id),
  }))
  const releaseResult = task.task_group_id
    ? await supabase.rpc('task_workflow_released', { p_task_id: task.id })
    : { data: true, error: null }
  if (releaseResult.error) throw new Error(releaseResult.error.message)
  const taskReleased = releaseResult.data === true
  const taskAssigner = task.assigned_by
    ? lookups.people.find(person => person.id === task.assigned_by)
    : undefined
  const taskPlatforms = (task.platform_ids?.length ? task.platform_ids : task.platform_id ? [task.platform_id] : [])
    .map(id => lookups.platforms.find(platform => platform.id === id))
    .filter((platform): platform is NonNullable<typeof platform> => Boolean(platform))

  const assignees = taskAssigneeOptionsFor(me, lookups)
  const workflowAssigneeIds = (groupedTaskRows ?? [])
    .sort((a, b) => (a.assignee_sequence ?? 0) - (b.assignee_sequence ?? 0))
    .flatMap(row => row.assignee_id ? [row.assignee_id] : [])
  const editAssigneeOptions = assigneeOptionsFor(me, lookups)
  const editAssignees = [
    ...editAssigneeOptions,
    ...workflowAssigneeIds
      .filter(id => !editAssigneeOptions.some(option => option.id === id))
      .flatMap(id => {
        const person = lookups.people.find(item => item.id === id)
        return person ? [{
          id: person.id,
          name: person.full_name || person.email,
          avatarUrl: person.avatar_url,
          employeeId: person.id,
          role: person.role,
          avatarRole: person.role,
        }] : []
      }),
  ]
  const clientAssignees = assignees.filter(option => option.clientId && editClients.some(client => client.id === option.clientId))
  const canClaim = !isFormerAssignee && task.is_urgent && !task.assignee_id && !TASK_TERMINAL_STATUSES.includes(task.status)
  const scopedTasksContext = searchParams.scope === 'mine' || searchParams.scope === 'assigned' || searchParams.scope === 'all'
  const createdByMe = task.created_by === me.id
  const canEditOrReassignRole = ['super_admin', 'manager', 'team_lead'].includes(me.role)
  const canManageTask = createdByMe
    || (!isFormerAssignee && canEditOrReassignRole && task.assignee_id === me.id)
    || (canEditOrReassignRole && canViewThroughHierarchy)
    || (!isFormerAssignee && me.role === 'employee'
      && retainsSelfAssignmentControl && currentlySelfAssigned && task.assignee_id === me.id)
  const canReassignTask = canManageTask && (!task.task_group_id
    || (taskReleased && !TASK_TERMINAL_STATUSES.includes(task.status)))
  const canEditChecklist = !isFormerAssignee && (canManageTask || task.assignee_id === me.id)
  const taskListParams = new URLSearchParams()
  if (scopedTasksContext) taskListParams.set('scope', searchParams.scope!)
  if (searchParams.view === 'list') taskListParams.set('view', 'list')
  const taskListQuery = taskListParams.toString()
  const tasksHref = taskListQuery ? `/tasks?${taskListQuery}` : '/tasks'
  const isCurrentScheduleTask = Boolean(taskSchedule && taskSchedule.current_task_id === task.id)
  const scheduleCanManage = !isFormerAssignee && isCurrentScheduleTask && taskSchedule?.created_by === me.id
  const scheduleRepeatLabel = taskSchedule?.repeat_type === 'weekly'
    ? 'For a week'
    : taskSchedule?.repeat_type === 'custom'
      ? `Every ${taskSchedule.interval_days} days`
        : 'Daily'

  const details: [string, React.ReactNode][] = [
    ['Task ID', <span key="id" className="font-mono font-semibold text-[#045E80]">{taskCode(task.task_number)}</span>],
    ['Type', TYPE_LABELS[task.type]],
    ['Service', task.service_name_snapshot ?? '—'],
    ['Department', task.department?.name ?? '—'],
    ['Platform', taskPlatforms.length
      ? <span className="flex flex-wrap justify-end gap-2">{taskPlatforms.map(platform => <MarketplacePlatformLabel key={platform.id} name={platform.name} />)}</span>
      : '—'],
    ['Client', !task.client ? '—' : (
      <span className="inline-flex items-center justify-end gap-2">
          <SignedClientAvatar name={task.client.company_name} imagePath={clientImagePath ?? null} size="xs" company />
        {me.role === 'employee'
          ? <span>{task.client.company_name}</span>
          : <Link href={`/clients/${task.client.id}`} className="font-medium text-[#034C68] hover:underline">{task.client.company_name}</Link>}
      </span>
    )],
    ...(task.ticket ? [['Ticket', <Link key="ticket" href={`/tickets/${task.ticket.id}`} className="font-medium text-[#034C68] hover:underline">
        {ticketCode(task.ticket.ticket_number)} · {task.ticket.subject}
      </Link>] as [string, React.ReactNode]] : []),
    ...(task.closed_at ? [['Closed', formatIndiaDateTime(task.closed_at)] as [string, React.ReactNode]] : []),
  ]

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <TaskDetailBackLink href={tasksHref} taskCode={taskCode(task.task_number)} />
        <div className="flex items-center gap-2">
          {(isCurrentScheduleTask ? scheduleCanManage : createdByMe) && <DeleteButton
            table="tasks"
            id={task.id}
            redirectTo={tasksHref}
            variant="danger"
            disabled={Boolean(task.is_scheduled && isCurrentScheduleTask && taskSchedule?.enabled)}
            disabledReason="Pause the schedule before deleting its current task."
            deleteCurrentScheduledTask={Boolean(task.is_scheduled && isCurrentScheduleTask && taskSchedule && !taskSchedule.enabled)}
            confirmationTitle={task.is_scheduled && isCurrentScheduleTask && taskSchedule && !taskSchedule.enabled
              ? 'Delete this task and stop the schedule?'
              : undefined}
            description={task.is_scheduled && isCurrentScheduleTask && taskSchedule && !taskSchedule.enabled
              ? 'This deletes the current task and stops future assignments. Older scheduled tasks will remain.'
              : undefined}
            confirmLabel={task.is_scheduled && isCurrentScheduleTask && taskSchedule && !taskSchedule.enabled
              ? 'Delete task and stop schedule'
              : undefined}
            successMessage={task.is_scheduled && isCurrentScheduleTask && taskSchedule && !taskSchedule.enabled
              ? 'Task deleted and schedule stopped'
              : undefined}
          />}
          {canReassignTask && <AssignButton
            taskId={task.id}
            currentId={task.assignee_id}
            options={assignees}
            clientId={task.client_id}
            allowClientAssignee={task.visibility === 'public'}
            taskVisibility={task.visibility}
            ticketLabel={task.ticket
              ? `${ticketCode(task.ticket.ticket_number)} · ${task.ticket.subject}`
              : task.ticket_id ? null : NO_TICKET_LABEL}
          />}
          {canManageTask && (
            <TaskEditModal
              task={task}
              schedule={taskSchedule}
              canManageSchedule={scheduleCanManage}
              meId={me.id}
              canMarkUrgent
              canEditAssignment={canManageTask}
              canEditAssignee={canManageTask}
              workflowAssigneeIds={task.task_group_id ? workflowAssigneeIds : undefined}
              clients={editClients}
              clientImageUrlByPath={editClientImageUrlByPath}
              assignees={editAssignees}
              clientAssignees={clientAssignees}
              departments={lookups.departments}
              platforms={lookups.platforms}
              services={lookups.services}
            />
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] 2xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          {task.is_scheduled && taskSchedule && <TaskScheduleControl taskId={task.id} enabled={taskSchedule.enabled} repeatLabel={scheduleRepeatLabel} canManage={scheduleCanManage} />}
          <Card className="task-overview-card p-5">
            <div className="border-b border-[#E2E8F0] pb-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <TaskCode number={task.task_number} className="px-1.5" />
                <span aria-hidden="true" className="h-4 w-px bg-[#DCE5EF]" />
                {task.is_urgent && !TASK_TERMINAL_STATUSES.includes(task.status) && <UrgentBadge className="border-0 ring-0" />}
                <StatusBadge label={TASK_STATUS_LABELS[task.status]} className={`${TASK_STATUS_STYLES[task.status]} px-1.5`} dotClassName={TASK_STATUS_DOT[task.status]} />
                <PriorityBadge priority={task.priority} className="px-1.5" />
                <Badge className={task.visibility === 'private'
                  ? 'gap-1 bg-violet-50 px-1.5 text-violet-700 ring-violet-200'
                  : 'gap-1 bg-teal-50 px-1.5 text-teal-700 ring-teal-200'}>
                  {task.visibility === 'private'
                    ? <LockKeyhole aria-hidden="true" className="h-3.5 w-3.5" />
                    : <Globe2 aria-hidden="true" className="h-3.5 w-3.5" />}
                  {task.visibility === 'private' ? 'Private' : 'Public'}
                </Badge>
                {task.source === 'client' && <Badge className="bg-[#F5FAE8] text-[#465B17] ring-[#D3E896]">Client request</Badge>}
                <DueDatePill
                  date={task.due_date}
                  dueAt={task.due_at}
                  status={task.status}
                  completedAt={task.closed_at}
                  className={dueState(task.due_date, task.status, new Date(), task.due_at) === 'ok' ? 'ml-auto font-semibold' : 'ml-auto'}
                />
              </div>
              <h1 className="text-xl font-bold sm:text-2xl">{task.title}</h1>
            </div>
            <section className="mt-5">
              <h2 className="task-overview-section-heading mb-3 flex items-center gap-3">
                <span aria-hidden="true" className="task-overview-section-marker" />
                Description
              </h2>
              <div className="task-overview-description px-4 py-3.5">
                {task.description
                  ? <p className="whitespace-pre-wrap">{task.description}</p>
                  : <p className="italic text-slate-400">No description.</p>}
              </div>
            </section>
            {taskFileAttachments.length > 0 && (
              <section className="mt-5" aria-labelledby="task-attachments-heading">
                <h2 id="task-attachments-heading" className="task-overview-section-heading mb-3 flex items-center gap-3">
                  <span aria-hidden="true" className="task-overview-section-marker" />
                  Attachments
                </h2>
                <ul className="space-y-2">
                  {taskFileAttachments.map(file => (
                    <li key={file.id}>
                      <FileAttachmentDownload fileName={file.file_name} sizeBytes={file.size_bytes} downloadUrl={file.downloadUrl} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {task.estimated_hours != null && (
              <div className="mt-5 inline-flex max-w-full flex-wrap items-center gap-2 rounded-full border border-slate-100 bg-white px-2.5 py-1 text-xs text-slate-600 shadow-sm">
                <Clock3 aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span className="font-medium">Estimated hours</span>
                <span aria-hidden="true" className="h-5 border-l border-slate-300" />
                <span className="rounded-full bg-[#D9F4F6] px-2.5 py-0.5 text-xs font-semibold leading-4 text-slate-800">
                  {task.estimated_hours} h
                </span>
              </div>
            )}
            {canClaim && (
              <div className="mt-5 flex items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 ring-1 ring-inset ring-red-200">
                <p className="text-sm font-medium text-red-800">This urgent task needs an owner.</p>
                <ClaimButton taskId={task.id} />
              </div>
            )}
          </Card>

          {((checklist ?? []).length > 0 || canEditChecklist) && (
            <Card className="overflow-hidden">
              <CardHeader title="Checklist" />
              <div className="p-5">
                <ChecklistPanel taskId={task.id} items={(checklist ?? []) as TaskChecklistItem[]} canEdit={canEditChecklist} />
              </div>
            </Card>
          )}

          <Card id="conversation" className={CONVERSATION_PANEL_CLASS}>
            <CardHeader title={`Discussion (${(comments ?? []).length})`}
                        description={task.visibility === 'private'
                          ? 'This private task and its discussion are visible only to authorized staff.'
                          : 'Public tasks are visible to the selected client. Internal messages remain staff-only.'} />
            <div className={CONVERSATION_CONTENT_CLASS}>
              <CommentThread taskId={task.id} comments={(comments ?? []) as TaskComment[]} names={taskActivityNames}
                             roles={taskActivityRoles}
                             avatarUrls={taskActivityAvatars}
                             meId={me.id} myRole={me.role} attachments={commentAttachments} bounded readOnly={isFormerAssignee} />
            </div>
          </Card>

          {/* Show the events from every visible copy in the workflow timeline. */}
          <ActivityPanel
            activity={activityForWorkflow}
            names={taskActivityNames}
            taskCreation={taskCreationDetails(task, currentTaskActivity, workflowAssigneeIds)}
          />
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <TaskProperties
              task={task}
              activeAssigneeId={activeWorkflowRow?.assignee_id ?? undefined}
              ticketLabel={task.ticket ? ticketCode(task.ticket.ticket_number) : null}
              assignees={editAssignees}
              assigneeName={(activeWorkflowRow?.assignee_id ?? task.assignee_id) ? taskActivityNames[(activeWorkflowRow?.assignee_id ?? task.assignee_id)!] ?? null : null}
            workflowAssignees={workflowAssignees}
              assignedBy={taskAssigner ? {
                name: names[taskAssigner.id],
                avatarUrl: taskAssigner.avatar_url,
                role: taskAssigner.role,
              } : null}
              assignedAt={task.assigned_at}
              canChangeStatus={task.assignee_id === me.id && taskReleased}
              canRequestChanges={Boolean(taskReleased && task.task_group_id && (task.assignee_sequence ?? 1) > 1 && task.assignee_id === me.id && !isFormerAssignee)}
              canEditPriority={canManageTask}
              canEditUrgent={canManageTask}
            />
          </Card>
          <Card>
            <CardHeader title="Task details" />
            <dl className="divide-y divide-slate-100 text-sm">
              {details.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 px-5 py-2">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="text-right text-slate-800">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          {task.is_scheduled && taskSchedule && (
            <Card>
              <CardHeader title="Scheduled task details" />
              <dl className="divide-y divide-slate-100 text-sm">
                <div className="flex justify-between gap-3 px-5 py-2">
                  <dt className="text-slate-500">Schedule created</dt>
                  <dd className="text-right text-slate-800">{formatDateTime(taskSchedule.created_at)}</dd>
                </div>
                <div className="flex justify-between gap-3 px-5 py-2">
                  <dt className="text-slate-500">Schedule run</dt>
                  <dd className="text-right text-slate-800">
                    {[scheduleRepeatLabel, `${formatTime(taskSchedule.schedule_time)} IST`].filter(Boolean).join(' · ')}
                  </dd>
                </div>
              </dl>
            </Card>
          )}
          <Card>
            <CardHeader title="Time logged" />
            <div className="p-5">
              <TimeLogPanel taskId={task.id} logs={(logs ?? []) as TimeLog[]} names={taskActivityNames} meId={me.id} estimated={task.estimated_hours} readOnly={isFormerAssignee} />
            </div>
          </Card>
          <TaskReassignmentHistory
            activity={(activity ?? []) as TaskActivity[]}
            names={taskActivityNames}
            roles={taskActivityRoles}
            taskId={task.id}
            createdAt={task.created_at}
            createdBy={task.created_by}
            currentAssigneeId={task.assignee_id}
            notes={noteByActivity}
            workflowAssignees={workflowAssignees.map(assignee => ({
              sequence: assignee.sequence,
              name: assignee.name,
              role: taskActivityRoles[(groupedTaskRows ?? []).find(row => row.assignee_sequence === assignee.sequence)?.assignee_id ?? ''],
              status: assignee.status,
            }))}
            workflowActivity={activityForWorkflow}
          />
        </div>
      </div>
    </>
  )
}
