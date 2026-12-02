import Link from 'next/link'
import { UserCheck, UserX, Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/auth'
import { profileIdsReportingTo, sortPeopleByRoleAndJoiningDate, type DepartmentMember, type Person } from '@/lib/queries'
import { ButtonLink } from '@/components/ui/button'
import { Avatar, Card, EmptyState } from '@/components/ui/primitives'
import { Badge } from '@/components/ui/badges'
import { ROLE_LABELS } from '@/lib/constants'
import { capacityColor, capacityTextColor, cn, todayDateKey } from '@/lib/utils'
import type { Department } from '@/types/database'

export const metadata = { title: 'Team' }

const TABS = [
  { key: 'all',      label: 'All', icon: Users },
  { key: 'active',   label: 'Active', icon: UserCheck },
  { key: 'inactive', label: 'Not active', icon: UserX },
] as const

type TeamTaskSummaryRow = {
  profile_id: string
  open_task_count: number
  open_estimated_hours: number
  overdue_task_count: number
  completed_this_month: number
}

export default async function TeamPage(props: { searchParams: Promise<{ show?: string }> }) {
  const searchParams = await props.searchParams
  // Open the client while authentication runs, but do not start protected
  // table reads until the role check succeeds. This keeps the latency win
  // without allowing an unauthorized request to race the RLS queries.
  const mePromise = requireRole(['super_admin', 'manager', 'team_lead'])
  const supabasePromise = createClient()
  const monthStart = new Date()
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const [me, supabase] = await Promise.all([mePromise, supabasePromise])
  const teamReads = await Promise.all([
    supabase.from('profiles').select('id, full_name, email, avatar_url, role, job_title, status, weekly_capacity_hours, created_at, reporting_to'),
    supabase.from('departments').select('*').order('sort_order'),
    supabase.from('department_members').select('department_id, profile_id, is_lead'),
    supabase.rpc('team_task_summary', {
      p_month_start: monthStart.toISOString(),
      p_today: todayDateKey(),
    }),
  ])
  const [
    { data: peopleData, error: peopleError },
    { data: departmentData, error: departmentError },
    { data: departmentMemberData, error: departmentMemberError },
    { data: taskSummaryData, error: taskSummaryError },
  ] = teamReads
  for (const error of [peopleError, departmentError, departmentMemberError, taskSummaryError]) {
    if (error) throw error
  }
  const lookups = {
    people: sortPeopleByRoleAndJoiningDate((peopleData ?? []) as Person[]),
    departments: (departmentData ?? []) as Department[],
    departmentMembers: (departmentMemberData ?? []) as DepartmentMember[],
  }
  const taskStatsByPerson = new Map<string, { open: number; hours: number; overdue: number; done: number }>(
    (taskSummaryData ?? []).map((row: TeamTaskSummaryRow) => [row.profile_id, {
      open: Number(row.open_task_count),
      hours: Number(row.open_estimated_hours),
      overdue: Number(row.overdue_task_count),
      done: Number(row.completed_this_month),
    }]),
  )
  const deptName = Object.fromEntries(lookups.departments.map(d => [d.id, d.name]))
  const departmentsByPerson = new Map<string, string[]>()
  for (const member of lookups.departmentMembers) {
    const departmentName = deptName[member.department_id]
    if (!departmentName) continue
    const departments = departmentsByPerson.get(member.profile_id) ?? []
    departments.push(departmentName)
    departmentsByPerson.set(member.profile_id, departments)
  }

  // Super Admin sees all staff. Managers and Team Leads see only their reporting hierarchy.
  // Active and not-active people are both listed.
  const reportingIds = profileIdsReportingTo(me.id, lookups)
  const visible = lookups.people.filter(p =>
    me.role === 'super_admin'
      ? p.role !== 'client'
      : p.role !== 'client' && reportingIds.has(p.id))
  const everyone = visible.map(p => {
    const taskStats = taskStatsByPerson.get(p.id) ?? { open: 0, hours: 0, overdue: 0, done: 0 }
    const hours = taskStats.hours
    return {
      ...p,
      active: p.status === 'active',
      open: taskStats.open,
      done: taskStats.done,
      overdue: taskStats.overdue,
      hours,
      pct: Math.round((hours / (p.weekly_capacity_hours || 40)) * 100),
      depts: departmentsByPerson.get(p.id) ?? [],
    }
  })

  const counts = { all: everyone.length, active: everyone.filter(m => m.active).length, inactive: everyone.filter(m => !m.active).length }
  const show = TABS.some(t => t.key === searchParams.show) ? searchParams.show as keyof typeof counts : 'all'
  const members = everyone.filter(m => show === 'all' || (show === 'active' ? m.active : !m.active))

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 rounded-xl border border-slate-200 bg-[var(--crm-sidebar-bg)] p-3 sm:mb-4 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="grid h-8 w-full min-w-0 grid-cols-3 gap-px rounded-lg border border-slate-200 bg-white p-0.5 [box-shadow:0_1px_2px_0_rgb(2_43_59_/_0.04),0_1px_3px_0_rgb(2_43_59_/_0.06)] sm:h-9 sm:w-fit sm:rounded-xl">
          {TABS.map(t => (
            <Link key={t.key} href={t.key === 'all' ? '/team' : `/team?show=${t.key}`} prefetch={false}
                  onClick={event => { if (show === t.key) event.preventDefault() }}
                  className={cn(
                    'relative flex h-full min-w-0 items-center justify-center gap-1 rounded-md px-2 pr-5 text-[11px] transition-[background-color,color,box-shadow] duration-200 ease-out sm:gap-2 sm:rounded-lg sm:px-3 sm:pr-7 sm:text-xs',
                    show === t.key
                      ? 'bg-[#034C68] font-semibold text-white shadow-[0_2px_5px_rgba(2,43,59,0.2)]'
                      : 'bg-white font-medium text-slate-800 hover:bg-slate-50',
                  )}>
              <t.icon aria-hidden="true" className={cn('h-3.5 w-3.5 shrink-0', show === t.key ? 'text-white' : 'text-slate-800')} />
              <span className="min-w-0 truncate">{t.label}</span>
              <span className={cn(
                'absolute right-1 top-1/2 inline-grid h-3.5 min-w-3.5 -translate-y-1/2 place-items-center rounded-full px-0.5 text-center text-[9px] font-semibold leading-3.5 tabular-nums sm:h-4 sm:min-w-4 sm:px-1 sm:text-[10px] sm:leading-4',
                counts[t.key] > 0 ? 'bg-[#95C12C] text-white' : 'bg-slate-200 text-[#0F172A]',
              )}>
                {counts[t.key] > 99 ? '99+' : counts[t.key]}
              </span>
            </Link>
          ))}
        </div>
        <div className="flex w-full items-center justify-end gap-2 sm:ml-auto sm:w-auto">
          {['super_admin', 'manager'].includes(me.role) && <ButtonLink href="/admin/users" prefetch={false} variant="secondary" size="sm">Manage users & invites</ButtonLink>}
        </div>
      </div>

      {members.length === 0 ? (
        <Card><EmptyState icon={<Users className="h-6 w-6" />} title={show === 'inactive' ? 'Everyone is active' : 'No team members yet'} /></Card>
      ) : (
        <div className="-mb-2 grid gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {members.map(m => (
            <Link key={m.id} href={`/team/${m.id}`} prefetch={false} className="group">
            <Card className={cn('h-full p-3 transition group-hover:[box-shadow:var(--shadow-pop)] group-hover:ring-1 group-hover:ring-[#9FCCDE] sm:p-5', !m.active && 'bg-slate-50 opacity-80')}>
              <div className="flex items-start gap-3">
                <Avatar name={m.full_name || m.email} src={m.avatar_url} role={m.role} className={cn(!m.active && 'grayscale')} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900 group-hover:text-[#034C68]">{m.full_name || m.email} {m.id === me.id && <span className="text-xs font-normal text-slate-400">(you)</span>}</p>
                  {m.job_title && <p className="truncate text-xs text-slate-500">{m.job_title}</p>}
                </div>
                {m.active
                  ? <Badge className="bg-[#F5FAE8] text-[#5B771A] ring-[#D3E896]"><span className="h-1.5 w-1.5 rounded-full bg-[#95C12C]" /> Active</Badge>
                  : <Badge className="bg-slate-100 text-slate-500 ring-slate-200"><span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> Not active</Badge>}
              </div>
              <dl className="mt-3 grid grid-cols-3 divide-x divide-slate-100 rounded-lg bg-slate-50 py-1.5 text-center sm:mt-4 sm:py-2">
                <div><dt className="text-xs text-slate-500">Open</dt><dd className="font-sans text-lg font-bold text-slate-900">{m.open}</dd></div>
                <div><dt className="text-xs text-slate-500">Overdue</dt><dd className={cn('font-sans text-lg font-bold', m.overdue ? 'text-red-600' : 'text-slate-900')}>{m.overdue}</dd></div>
                <div><dt className="text-xs text-slate-500">Done (month)</dt><dd className="font-sans text-lg font-bold text-[#5B771A]">{m.done}</dd></div>
              </dl>
              {m.active ? (
                <div className="mt-3 sm:mt-4">
                  <div className="mb-1.5 flex justify-between text-xs"><span className="text-slate-500">Workload {m.hours}h / {m.weekly_capacity_hours}h</span><span className={cn('font-semibold', capacityTextColor(m.pct))}>{m.pct}%</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={cn('h-full rounded-full', capacityColor(m.pct))} style={{ width: `${Math.min(100, m.pct)}%` }} /></div>
                </div>
              ) : <p className="mt-4 text-xs text-slate-400">Can&apos;t sign in or be assigned new tasks.</p>}
              <div className="mt-3 flex items-center justify-between gap-2 sm:mt-4">
                <div className="flex min-w-0 flex-wrap gap-1">{m.depts.map(d => <Badge key={d}>{d}</Badge>)}</div>
                <span className="whitespace-nowrap text-xs font-semibold text-[#045E80]">View stats →</span>
              </div>
            </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
