import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireStaff } from '@/lib/auth'
import { assignableFor, getClientProfileImageUrls, getStaffLookups, nameMap, taskAssigneeOptionsFor } from '@/lib/queries'
import { ROLE_LABELS } from '@/lib/constants'
import { PageHeader } from '@/components/ui/primitives'
import { TaskForm } from '@/components/tasks/TaskForm'
import type { AppRole, Task } from '@/types/database'

export const metadata = { title: 'Edit task' }

export default async function EditTaskPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ scope?: string }> }) {
  const [params, searchParams] = await Promise.all([props.params, props.searchParams])
  const me = await requireStaff()
  const supabase = await createClient()
  const [{ data }, lookups] = await Promise.all([
    supabase.from('tasks').select('*').eq('id', params.id).maybeSingle(),
    getStaffLookups(),
  ])
  if (!data) notFound()
  const task = data as Task
  // Multi-assignee copies are immutable after creation. Keep the direct edit
  // URL from exposing a form even when someone has a bookmarked link.
  if (task.task_group_id) {
    redirect(`/tasks/${task.id}${searchParams.scope ? `?scope=${searchParams.scope}` : ''}`)
  }
  const canEditOrReassignRole = ['super_admin', 'manager', 'team_lead'].includes(me.role)
  const canManageOwnSelfAssignedTask = me.role === 'employee'
    && !task.is_scheduled
    && task.created_by === me.id
    && task.assignee_id === me.id
    && task.assigned_by === me.id
  const canManageTask = (canEditOrReassignRole
    && (task.assignee_id === me.id || task.created_by === me.id))
    || canManageOwnSelfAssignedTask
  const canReassignTask = canManageTask
  if (!canManageTask) {
    redirect(`/tasks/${task.id}${searchParams.scope ? `?scope=${searchParams.scope}` : ''}`)
  }

  const names = nameMap(lookups.people)
  const assignees: {
    id: string
    name: string
    avatarUrl?: string | null
    employeeId: string
    role: string
    avatarRole?: AppRole
  }[] = assignableFor(me, lookups).map(p => ({
    id: p.id,
    name: p.full_name || p.email,
    avatarUrl: p.avatar_url,
    employeeId: p.id,
    role: ROLE_LABELS[p.role],
    avatarRole: p.role,
  }))
  if (task.assignee_id && !assignees.some(a => a.id === task.assignee_id)) {
    const person = lookups.people.find(p => p.id === task.assignee_id)
    if (person?.role !== 'client') {
      assignees.unshift({
        id: task.assignee_id,
        name: names[task.assignee_id] ?? 'Current assignee',
        avatarUrl: person?.avatar_url ?? null,
        employeeId: task.assignee_id,
        role: person ? ROLE_LABELS[person.role] : 'Current assignee',
        ...(person ? { avatarRole: person.role } : {}),
      })
    }
  }

  const clients = lookups.clients
  const clientImageUrlByPath = await getClientProfileImageUrls(clients)
  const clientAssignees = taskAssigneeOptionsFor(me, lookups)
    .filter(option => option.clientId && clients.some(client => client.id === option.clientId))

  return (
    <div className="mx-auto max-w-3xl 2xl:max-w-5xl">
      <PageHeader
        title="Edit task"
        back={<Link href={`/tasks/${task.id}`} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"><ArrowLeft className="h-4 w-4" /> Back to Task</Link>}
      />
      <TaskForm
        mode="edit"
        task={task}
        meId={me.id}
        canMarkUrgent
        canEditAssignment={canManageTask}
        canEditAssignee={canReassignTask}
        clients={clients}
        clientImageUrlByPath={clientImageUrlByPath}
        assignees={assignees}
        clientAssignees={clientAssignees}
        departments={lookups.departments}
        platforms={lookups.platforms}
        services={lookups.services}
      />
    </div>
  )
}
