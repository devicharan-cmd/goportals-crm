import { requireStaff } from '@/lib/auth'
import { assignableFor, getTaskCreationLookups, taskAssigneeOptionsFor } from '@/lib/queries'
import { ROLE_LABELS } from '@/lib/constants'
import { TaskForm } from '@/components/tasks/TaskForm'
import { TaskBackLink } from '@/components/tasks/TaskBackLink'

export const metadata = { title: 'Create New Task' }

export default async function NewTaskPage(
  props: { searchParams: Promise<{ client_id?: string; assignee?: string }> }
) {
  const searchParams = await props.searchParams
  // Reuse the task page lookup RPC and fetch catalog options alongside the
  // access check to avoid repeating the task form's individual lookup queries.
  const [me, lookups] = await Promise.all([
    requireStaff(),
    getTaskCreationLookups(),
  ])

  const clients = lookups.clients

  const clientAssignees = taskAssigneeOptionsFor(me, lookups)
    .filter(option => option.clientId && clients.some(client => client.id === option.clientId))

  return (
    <div>
      <div className="mb-4">
        <TaskBackLink />
      </div>
      <TaskForm
        mode="create"
        meId={me.id}
        defaultClientId={searchParams.client_id}
        defaultAssigneeId={searchParams.assignee}
        canMarkUrgent
        clients={clients}
        assignees={assignableFor(me, lookups).map(p => ({ id: p.id, name: p.full_name || p.email, avatarUrl: p.avatar_url, employeeId: p.id, role: ROLE_LABELS[p.role], avatarRole: p.role }))}
        clientAssignees={clientAssignees}
        departments={lookups.departments}
        platforms={lookups.platforms}
        services={lookups.services}
      />
    </div>
  )
}
