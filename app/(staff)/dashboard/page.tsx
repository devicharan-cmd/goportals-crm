import Link from 'next/link'
import { AlarmClock, CheckSquare, Flag, Inbox, LockKeyhole, Plus, ShieldCheck, Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireStaff } from '@/lib/auth'
import { getTaskAssigneeHistory, nameMap, profileIdsReportingTo, TASK_SUMMARY_SELECT, TICKET_LIST_SELECT } from '@/lib/queries'
import { ButtonLink } from '@/components/ui/button'
import { Avatar, Card, CardHeader, EmptyState, StatCard } from '@/components/ui/primitives'
import { DueDate, PriorityBadge } from '@/components/ui/badges'
import { TaskTable } from '@/components/tasks/TaskTable'
import { TaskPreviousAssignees } from '@/components/tasks/TaskPreviousAssignees'
import { ClaimButton } from '@/components/tasks/ClaimButton'
import { DashboardTaskPanel } from '@/components/tasks/DashboardTaskPanel'
import { AnimatedDashboardCount } from '@/components/dashboard/AnimatedDashboardCount'
import type { TicketListItem } from '@/components/shared/TicketTable'
import { capacityColor, capacityTextColor, cn, formatRelative, taskCode, ticketCode, todayDateKey } from '@/lib/utils'
import type { TaskSummary } from '@/types/database'

export const metadata = { title: 'Dashboard' }

// The dashboard only renders list fields. Avoid transferring full task rows
// (including long descriptions and scheduler metadata) for these panels.
const DASHBOARD_TASK_SELECT = `${TASK_SUMMARY_SELECT}, estimated_hours`
type DashboardTask = TaskSummary & { estimated_hours: number | null }
type DashboardCounts = {
  my_open_count: number | string
  due_today_count: number | string
  urgent_waiting_count: number | string
  unassigned_ticket_count: number | string
  pending_client_count: number | string
  working_count: number | string
  done_count: number | string
}
type DashboardInitialPayload = {
  mine?: DashboardTask[]
  due_today?: DashboardTask[]
  urgent?: DashboardTask[]
  requests?: TicketListItem[]
  people?: Array<{ id: string; full_name: string; avatar_url: string | null }>
  working?: DashboardTask[]
  done?: DashboardTask[]
  my_completed?: DashboardTask[]
  counts?: DashboardCounts
}

function isMissingDashboardRpc(error: { code?: string; message?: string } | null) {
  return error?.code === 'PGRST202'
    || error?.code === '42883'
    || Boolean(error?.message?.includes('staff_dashboard_initial') && error.message.includes('schema cache'))
}

function isStatementTimeout(error: { code?: string; message?: string } | null) {
  return error?.code === '57014' || Boolean(error?.message?.includes('statement timeout'))
}

async function loadDashboardCounts(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, today: string): Promise<DashboardCounts> {
  const result = await supabase.rpc('staff_dashboard_counts', { p_today: today })
  if (!result.error && result.data?.[0]) return result.data[0]
  if (result.error && !isStatementTimeout(result.error)) throw result.error

  // Independent, RLS-respecting counts keep one combined RPC timeout from
  // taking down the entire dashboard. Never substitute zero for a failed count.
  const counts = await Promise.all([
    supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('assignee_id', userId).not('status', 'in', '(completed,cancelled)'),
    supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('assignee_id', userId).not('status', 'in', '(completed,cancelled)').eq('due_date', today),
    supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('is_urgent', true).is('assignee_id', null).not('status', 'in', '(completed,cancelled)'),
    supabase.from('tickets').select('id', { count: 'exact', head: true }).eq('status', 'unassigned'),
    supabase.from('clients').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('tasks').select('id', { count: 'exact', head: true }).not('status', 'in', '(completed,cancelled)'),
    supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('status', 'completed'),
  ])
  for (const count of counts) if (count.error || count.count === null) throw count.error ?? new Error('Dashboard count unavailable')
  return {
    my_open_count: counts[0].count!, due_today_count: counts[1].count!, urgent_waiting_count: counts[2].count!,
    unassigned_ticket_count: counts[3].count!, pending_client_count: counts[4].count!,
    working_count: counts[5].count!, done_count: counts[6].count!,
  }
}

// The server runs in UTC; staff are in India, so both the greeting and the date
// below have to be read in IST or they disagree either side of midnight.
const IST = 'Asia/Kolkata'

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: IST }).format(new Date())) % 24
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

function todayInIndia() {
  const parts = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: IST })
    .formatToParts(new Date())
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? ''
  return `${get('weekday')}, ${get('day')} ${get('month')}`
}

export default async function DashboardPage() {
  const pageStartedAt = performance.now()
  let profileReadyAt = pageStartedAt
  const profilePromise = requireStaff().then(profile => {
    profileReadyAt = performance.now()
    return profile
  })
  const supabase = await createClient()
  const today = todayDateKey()
  // This starts alongside the profile guard so the dashboard does not pay for
  // authentication and all dashboard data as two serial network waits.
  const rpcStartedAt = performance.now()
  let rpcReadyAt = rpcStartedAt
  const dashboardInitialPromise = supabase.rpc('staff_dashboard_initial', { p_today: today }).then(result => {
    rpcReadyAt = performance.now()
    return result
  })
  const me = await profilePromise
  const isManager = ['super_admin', 'manager'].includes(me.role)
  // Approving a client is the super admin's call alone.
  const isSuperAdmin = me.role === 'super_admin'
  const isTeamLead = me.role === 'team_lead'
  const canSeeTickets = isManager || isTeamLead
  const isEmployee = me.role === 'employee'

  const dashboardInitialResult = await dashboardInitialPromise
  if (dashboardInitialResult.error && !isMissingDashboardRpc(dashboardInitialResult.error) && !isStatementTimeout(dashboardInitialResult.error)) {
    throw dashboardInitialResult.error
  }
  const dashboardInitial = dashboardInitialResult.error
    ? null
    : (dashboardInitialResult.data as DashboardInitialPayload | null)

  const dashboardDataPromise = dashboardInitial ? null : Promise.all([
    supabase.from('tasks').select(DASHBOARD_TASK_SELECT).eq('assignee_id', me.id).not('status', 'in', '(completed,cancelled)')
      .order('due_date', { ascending: true, nullsFirst: false }).limit(50),
    // Only employees render the detailed "Due today" panel. The count still
    // comes from the combined dashboard RPC for every role.
    isEmployee
      ? supabase.from('tasks').select(DASHBOARD_TASK_SELECT).eq('assignee_id', me.id)
          .not('status', 'in', '(completed,cancelled)').eq('due_date', today)
          .order('priority').order('created_at', { ascending: false }).limit(50)
      : Promise.resolve({ data: [], count: 0, error: null }),
    supabase.from('tasks').select(DASHBOARD_TASK_SELECT).eq('is_urgent', true).is('assignee_id', null).not('status', 'in', '(completed,cancelled)')
      .order('priority').order('created_at').limit(5),
    canSeeTickets
      ? supabase.from('tickets').select(TICKET_LIST_SELECT).eq('status', 'unassigned')
          .order('created_at', { ascending: false }).limit(6)
      : Promise.resolve({ data: [], count: 0, error: null }),
    // The manager workload panel is the only shared panel that needs the
    // full staff name/avatar map. Avoid that directory read for employees.
    isManager
      ? supabase.from('profiles').select('id, full_name, avatar_url')
      : Promise.resolve({ data: [], count: 0, error: null }),
    isManager
      ? supabase.from('tasks').select(DASHBOARD_TASK_SELECT).not('status', 'in', '(completed,cancelled)')
          .order('is_urgent', { ascending: false })
          .order('due_date', { ascending: true, nullsFirst: false })
          .limit(15)
      : Promise.resolve({ data: [], count: 0, error: null }),
    isManager
      ? supabase.from('tasks').select(DASHBOARD_TASK_SELECT).eq('status', 'completed')
          .order('closed_at', { ascending: false, nullsFirst: false })
          .limit(15)
      : Promise.resolve({ data: [], count: 0, error: null }),
    isEmployee
      ? supabase.from('tasks').select(DASHBOARD_TASK_SELECT).eq('assignee_id', me.id).eq('status', 'completed')
          .order('closed_at', { ascending: false, nullsFirst: false }).limit(15)
      : Promise.resolve({ data: [], error: null }),
  ])

  const dashboardCountsPromise = dashboardInitial
    ? null
    : loadDashboardCounts(supabase, me.id, today)

  const teamLeadDataPromise = isTeamLead
    ? (async () => {
        const [peopleResult] = await Promise.all([
          supabase.from('profiles').select('id, full_name, email, avatar_url, role, weekly_capacity_hours, reporting_to'),
        ])
        if (peopleResult.error) throw peopleResult.error

        const peopleById = new Map((peopleResult.data ?? []).map(person => [person.id, person]))
        const reportingIds = profileIdsReportingTo(me.id, { people: peopleResult.data ?? [] })
        const reportIds = Array.from(reportingIds)
          .filter(id => peopleById.get(id)?.role === 'employee')
        // Workload used to download every open task in 100-row batches, even
        // though this page renders only a ten-task preview. Keep aggregation in
        // Postgres and request only the small lists that the dashboard shows.
        const [workloadResult, teamTasksResult, pendingReviewsResult] = await Promise.all([
          supabase.rpc('staff_team_workload', { p_assignee_ids: reportIds }),
          reportIds.length > 0
            ? supabase.from('tasks').select(DASHBOARD_TASK_SELECT)
                .in('assignee_id', reportIds)
                .not('status', 'in', '(completed,cancelled)')
                .order('due_date', { ascending: true, nullsFirst: false })
                .order('created_at', { ascending: false })
                .limit(10)
            : Promise.resolve({ data: [], error: null }),
          reportIds.length > 0
            ? supabase.from('tasks').select(DASHBOARD_TASK_SELECT)
                .in('assignee_id', reportIds)
                .eq('status', 'ready_for_review')
                .order('created_at', { ascending: false })
                .limit(50)
            : Promise.resolve({ data: [], error: null }),
        ])
        if (workloadResult.error) throw workloadResult.error
        if (teamTasksResult.error) throw teamTasksResult.error
        if (pendingReviewsResult.error) throw pendingReviewsResult.error

        return {
          people: peopleResult.data ?? [],
          reportIds,
          workloadRows: (workloadResult.data ?? []) as Array<{
            assignee_id: string
            open_task_count: number | string
            estimated_hours: number | string
          }>,
          teamTasks: (teamTasksResult.data ?? []) as unknown as DashboardTask[],
          pendingReviews: (pendingReviewsResult.data ?? []) as unknown as DashboardTask[],
        }
      })()
    : Promise.resolve(null)

  const [dashboardData, dashboardCountsResult, teamLeadData] = await Promise.all([
    dashboardDataPromise,
    dashboardCountsPromise,
    teamLeadDataPromise,
  ])

  if (!dashboardInitial) {
    for (const result of dashboardData!) {
      if (result.error) throw result.error
    }
  }
  const dashboardCounts = dashboardInitial?.counts ?? dashboardCountsResult

  const rawMyTasks = dashboardInitial?.mine ?? (dashboardData?.[0].data ?? []) as unknown as DashboardTask[]
  const rawDueTodayTasks = dashboardInitial?.due_today ?? (dashboardData?.[1].data ?? []) as unknown as DashboardTask[]
  const rawUrgentTasks = dashboardInitial?.urgent ?? (dashboardData?.[2].data ?? []) as unknown as DashboardTask[]
  const clientRequests = dashboardInitial?.requests ?? (dashboardData?.[3].data ?? []) as unknown as TicketListItem[]
  const people = dashboardInitial?.people ?? (dashboardData?.[4].data ?? [])
  const rawWorkingTasks = dashboardInitial?.working ?? (dashboardData?.[5].data ?? []) as unknown as DashboardTask[]
  const rawDoneTasks = dashboardInitial?.done ?? (dashboardData?.[6].data ?? []) as unknown as DashboardTask[]
  const rawMyCompletedTasks = dashboardInitial?.my_completed ?? (dashboardData?.[7].data ?? []) as unknown as DashboardTask[]
  // The compact urgent preview includes reassignment history. Avoid calling
  // the RPC when no urgent rows are present while preserving that UI when
  // there is work to show.
  const urgentHistory = await getTaskAssigneeHistory(supabase, rawUrgentTasks.map(task => task.id))
  const names = nameMap([...people, ...(teamLeadData?.people ?? [])])
  const assigneeAvatarUrls = Object.fromEntries(people.map(person => [person.id, person.avatar_url]))
  const myOpenCount = Number(dashboardCounts?.my_open_count ?? 0)
  const dueTodayCount = Number(dashboardCounts?.due_today_count ?? 0)
  const urgentCount = Number(dashboardCounts?.urgent_waiting_count ?? 0)
  const requestCount = Number(dashboardCounts?.unassigned_ticket_count ?? 0)
  const workingCount = Number(dashboardCounts?.working_count ?? 0)
  const doneCount = Number(dashboardCounts?.done_count ?? 0)

  // Employee branch: pure client-side slices of `myTasks`, plus the one extra "completed" query above.
  const rawTeamTasks = (teamLeadData?.teamTasks ?? []) as DashboardTask[]
  const urgentTasks = rawUrgentTasks.map(task => ({
    ...task,
    assignee_history: urgentHistory.get(task.id) ?? [],
  }))
  const myTasks = rawMyTasks
  const dueTodayTasks = rawDueTodayTasks
  const workingTasks = rawWorkingTasks
  const doneTasks = rawDoneTasks
  const myCompletedTasks = rawMyCompletedTasks
  const teamTasks = rawTeamTasks
  const inProgressTasks = myTasks.filter(t => t.status === 'in_manual_process' || t.status === 'in_system_process')
  const readyForReviewTasks = myTasks.filter(t => t.status === 'ready_for_review')

  // Team leads only see tasks assigned within their reporting hierarchy.
  const reportIds = teamLeadData?.reportIds ?? []
  const pendingReviews = (teamLeadData?.pendingReviews ?? []) as DashboardTask[]
  const workload = isTeamLead && teamLeadData
    ? reportIds.map(id => {
        const person = teamLeadData.people.find(p => p.id === id)!
        const workloadRow = teamLeadData.workloadRows.find(row => row.assignee_id === id)
        const open = Number(workloadRow?.open_task_count ?? 0)
        const hours = Number(workloadRow?.estimated_hours ?? 0)
        return { id, name: person.full_name || person.email, avatarUrl: person.avatar_url, open, hours,
                 pct: Math.round((hours / (person.weekly_capacity_hours || 40)) * 100) }
      }).sort((a, b) => b.pct - a.pct)
    : []

  // Vercel logs correlate this line with the invocation. Time the existing
  // awaits without logging user data or changing the rendered response.
  if (process.env.VERCEL_ENV === 'production') {
    console.info('dashboard timing', {
      profileWaitMs: Math.round(profileReadyAt - pageStartedAt),
      initialRpcMs: Math.round(rpcReadyAt - rpcStartedAt),
      pageReadyMs: Math.round(performance.now() - pageStartedAt),
    })
  }

  return (
    <div className="dashboard-entrance">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-[#789C20]">{todayInIndia()}</p>
          <h1 className="text-2xl font-bold">{greeting()}, {me.full_name.split(' ')[0] || 'there'} 👋</h1>
        </div>
        {!isManager && <ButtonLink href="/tasks/new" prefetch={false}><Plus className="h-4 w-4" /> New task</ButtonLink>}
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="My open tasks" value={<AnimatedDashboardCount name="open" value={myOpenCount} />} icon={<CheckSquare className="h-5 w-5" />} href="/tasks" prefetch={false} />
        <StatCard label="Due today" value={<AnimatedDashboardCount name="due" value={dueTodayCount} />} icon={<AlarmClock className="h-5 w-5" />} tone={dueTodayCount ? 'amber' : 'lime'} href="/tasks" prefetch={false} />
        <StatCard label="Urgent waiting" value={<AnimatedDashboardCount name="urgent" value={urgentCount} />} icon={<Flag className="h-5 w-5" />} tone={urgentCount ? 'red' : 'lime'} href="/urgent" prefetch={false} />
        {isSuperAdmin
          ? <StatCard label="Clients awaiting approval" value={<AnimatedDashboardCount name="approvals" value={Number(dashboardCounts?.pending_client_count ?? 0)} />} icon={<ShieldCheck className="h-5 w-5" />} tone={dashboardCounts?.pending_client_count ? 'amber' : 'lime'} href="/admin/approvals" prefetch={false} />
          : canSeeTickets
            ? <StatCard label="New client tickets" value={<AnimatedDashboardCount name="tickets" value={requestCount} />} icon={<Inbox className="h-5 w-5" />} tone="brand" href="/tickets" prefetch={false} />
            : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card className="overflow-hidden">
          <CardHeader headingLevel={2} title="My tasks" description="Soonest deadline first" action={<Link href="/tasks" prefetch={false} className="text-xs font-semibold text-[#045E80] hover:text-[#034C68]">View all</Link>} />
          <TaskTable
            tasks={myTasks.slice(0, 8)}
            names={names}
            showAssignee={false}
            empty={{ title: "You're all caught up", description: 'Nothing is assigned to you. Pick something from the urgent pool?' }}
          />
        </Card>

        <div className="space-y-4">
          <Card className="overflow-hidden">
            <CardHeader headingLevel={2}
              title={<span className="flex items-center gap-1.5"><Flag className="h-4 w-4 text-red-600" /> Urgent pool</span>}
              action={<Link href="/urgent" prefetch={false} className="text-xs font-semibold text-[#045E80]">Open</Link>}
            />
            {urgentTasks.length === 0 ? (
              <EmptyState title="Nothing urgent" description="No urgent tasks are waiting." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {urgentTasks.map(t => (
                  <li key={t.id} className="flex items-center gap-3 px-5 py-3">
                    <Link href={`/tasks/${t.id}`} prefetch={false} className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900"><span className="mr-1.5 font-mono text-xs font-semibold text-[#045E80]">{taskCode(t.task_number)}</span>{t.title}</p>
                      <p className="flex items-center gap-1.5 truncate text-xs text-slate-500">
                        <span className="truncate">{t.client?.company_name} · <DueDate date={t.due_date} dueAt={t.due_at} status={t.status} /></span>
                        {t.visibility === 'private' && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-50 px-1.5 py-0.5 text-xs font-semibold text-violet-700 ring-1 ring-inset ring-violet-200" title="Visible only to authorized internal staff"><LockKeyhole aria-hidden="true" className="h-3 w-3" />Private</span>}
                      </p>
                      <TaskPreviousAssignees history={t.assignee_history} compact />
                    </Link>
                    <ClaimButton taskId={t.id} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {canSeeTickets && (
            <Card className="overflow-hidden">
              <CardHeader headingLevel={2}
                title="New client tickets"
                description="Raised from the portal, not yet assigned"
                action={<Link href="/tickets" prefetch={false} className="text-xs font-semibold text-[#045E80] hover:text-[#034C68]">View all</Link>}
              />
              {clientRequests.length === 0 ? (
                <EmptyState title="No new tickets" />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {clientRequests.map(t => (
                    <li key={t.id}>
                      <Link href={`/tickets/${t.id}`} prefetch={false} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                        {t.priority ? <PriorityBadge priority={t.priority} /> : <span className="w-7 text-center text-xs text-slate-300">—</span>}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-900"><span className="mr-1.5 font-mono text-xs font-semibold text-[#045E80]">{ticketCode(t.ticket_number)}</span>{t.subject}</p>
                          <p className="truncate text-xs text-slate-500">{t.client?.company_name} · {formatRelative(t.created_at)}</p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      </div>

      {isEmployee && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Card className="overflow-hidden">
            <CardHeader headingLevel={2} title="Due today" action={<Link href={`/tasks?due=${today}`} prefetch={false} className="text-xs font-semibold text-[#045E80] hover:text-[#034C68]">View all</Link>} />
            <TaskTable tasks={dueTodayTasks} names={names} showAssignee={false} empty={{ title: 'Nothing due today' }} />
          </Card>
          <Card className="overflow-hidden">
            <CardHeader headingLevel={2} title="Active work" description="In manual process or in system process" action={<Link href="/tasks?status=active" prefetch={false} className="text-xs font-semibold text-[#045E80] hover:text-[#034C68]">View all</Link>} />
            <TaskTable tasks={inProgressTasks} names={names} showAssignee={false} empty={{ title: 'Nothing in manual process' }} />
          </Card>
          <Card className="overflow-hidden">
            <CardHeader headingLevel={2} title="In review" description="Waiting on your team lead — you can't self-approve" action={<Link href="/tasks?status=ready_for_review" prefetch={false} className="text-xs font-semibold text-[#045E80] hover:text-[#034C68]">View all</Link>} />
            <TaskTable tasks={readyForReviewTasks} names={names} showAssignee={false} empty={{ title: 'Nothing waiting on review' }} />
          </Card>
          <Card className="overflow-hidden">
            <CardHeader headingLevel={2} title="Completed" description="Most recent first" action={<Link href="/tasks?status=completed" prefetch={false} className="text-xs font-semibold text-[#045E80] hover:text-[#034C68]">View all</Link>} />
            <TaskTable tasks={myCompletedTasks} names={names} showAssignee={false} empty={{ title: 'Nothing completed yet' }} />
          </Card>
        </div>
      )}

      {isTeamLead && (
        reportIds.length === 0 ? (
          <Card className="mt-4">
            <EmptyState icon={<Users className="h-6 w-6" />} title="No department yet" description="Ask a manager to add you to a department to see your team's work here." />
          </Card>
        ) : (
          <div className="mt-4 space-y-4">
            <Card className="overflow-hidden">
              <CardHeader headingLevel={2} title="My team" action={<Link href="/team" prefetch={false} className="text-xs font-semibold text-[#045E80] hover:text-[#034C68]">View team</Link>} />
              <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
                {workload.map(w => (
                  <Link key={w.id} href={`/team/${w.id}`} prefetch={false} className="rounded-lg border border-slate-100 p-3 transition hover:[box-shadow:0_10px_30px_-10px_rgb(2_43_59_/_0.25)]">
                    <div className="flex items-center gap-2">
                      <Avatar name={w.name} src={w.avatarUrl} size="sm" />
                      <p className="truncate text-sm font-medium text-slate-900">{w.name}</p>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span className="text-slate-500">{w.open} open</span>
                      <span className={cn('font-semibold', capacityTextColor(w.pct))}>{w.pct}%</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className={cn('h-full rounded-full', capacityColor(w.pct))} style={{ width: `${Math.min(100, w.pct)}%` }} />
                    </div>
                  </Link>
                ))}
              </div>
            </Card>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
              <Card className="overflow-hidden">
                <CardHeader headingLevel={2} title="Team tasks" description="Your reporting team's open work" action={<Link href="/tasks?scope=all&status=active" prefetch={false} className="text-xs font-semibold text-[#045E80] hover:text-[#034C68]">View all</Link>} />
                <TaskTable tasks={teamTasks.slice(0, 10)} names={names} empty={{ title: 'Nothing open on the team' }} />
              </Card>
              <Card className="overflow-hidden">
                <CardHeader headingLevel={2} title="Pending reviews" description="Submitted for your approval" action={<Link href="/tasks?scope=all&status=ready_for_review" prefetch={false} className="text-xs font-semibold text-[#045E80] hover:text-[#034C68]">View all</Link>} />
                <TaskTable tasks={pendingReviews} names={names} empty={{ title: 'Nothing waiting on you' }} />
              </Card>
            </div>

          </div>
        )
      )}

      {isManager && (
        <div className="mt-4">
          <DashboardTaskPanel
            workingTasks={workingTasks}
            doneTasks={doneTasks}
            workingCount={workingCount}
            doneCount={doneCount}
            names={names}
            assigneeAvatarUrls={assigneeAvatarUrls}
          />
        </div>
      )}
    </div>
  )
}
