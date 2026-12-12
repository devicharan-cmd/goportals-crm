import { requireStaff } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { assignableFor, getTaskCreationLookups, taskAssigneeOptionsFor } from '@/lib/queries'
import { ROLE_LABELS } from '@/lib/constants'
import { TaskForm } from '@/components/tasks/TaskForm'
import { TaskBackLink } from '@/components/tasks/TaskBackLink'

export const metadata = { title: 'Create New Task' }

export default async function NewTaskPage(
  props: { searchParams: Promise<{ client_id?: string; assignee?: string }> }
) {
  const searchParams = await props.searchParams
  const supabase = await createClient()
  const mePromise = requireStaff()
  // Reuse the task page lookup RPC and fetch catalog options alongside the
  // access check to avoid repeating the task form's individual lookup queries.
  const [me, lookups, activeClientsResult, ticketClientsResult] = await Promise.all([
    mePromise,
    getTaskCreationLookups(),
    mePromise.then(() => createAdminClient().from('clients')
      .select('id, company_name, company_profile_image_path, owner_id')
      .eq('status', 'active')
      .order('company_name')),
    mePromise.then(me => me.role === 'super_admin' || me.role === 'manager'
      ? null
      : supabase.rpc('staff_ticket_filter_options')),
  ])
  if (activeClientsResult.error) throw activeClientsResult.error
  if (ticketClientsResult?.error) throw ticketClientsResult.error

  const canSeeAllActiveClients = me.role === 'super_admin' || me.role === 'manager'
  const ticketClientIds = new Set((ticketClientsResult?.data ?? []).map((option: { client_id: string }) => option.client_id))
  const clients = (activeClientsResult.data ?? []).filter(client =>
    canSeeAllActiveClients || ticketClientIds.has(client.id))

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
        defaultClientId={clients.some(client => client.id === searchParams.client_id) ? searchParams.client_id : undefined}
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
