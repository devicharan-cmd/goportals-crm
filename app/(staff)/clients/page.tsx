import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/auth'
import { CLIENT_PAGE_SIZE } from '@/lib/constants'
import { Card } from '@/components/ui/primitives'
import { ClientFormModal } from '@/components/clients/ClientFormModal'
import { ClientSearchField, ClientSearchProvider, ClientSearchResults, ClientStatusFilter } from '@/components/clients/ClientSearchList'
import { CLIENT_LIST_SELECT, nameMap } from '@/lib/queries'
import type { Client } from '@/types/database'

export const metadata = { title: 'Clients' }

type Row = Pick<Client,
  'id' | 'company_name' | 'gstin' | 'contact_name' | 'contact_email' | 'contact_phone'
  | 'company_profile_image_path' | 'status' | 'address_line' | 'city' | 'state' | 'postal_code' | 'country'
> & {
  client_handling_team: { profile_id: string }[]
}

export default async function ClientsPage(props: { searchParams: Promise<{ status?: string }> }) {
  const searchParams = await props.searchParams
  // Start the role guard and the RLS-protected client read together. The
  // database still enforces access; this removes the avoidable auth->data
  // round-trip from the initial page request.
  const mePromise = requireRole(['super_admin', 'manager', 'team_lead', 'employee'])
  const supabase = await createClient()

  const status = searchParams.status === 'active' || searchParams.status === 'pending'
    || searchParams.status === 'suspended' || searchParams.status === 'rejected'
    ? searchParams.status
    : ''
  let query = supabase.from('clients')
    .select(CLIENT_LIST_SELECT)
    .order('company_name')
    .order('id')
    .range(0, CLIENT_PAGE_SIZE)
  if (status) query = query.eq('status', status)

  const clientsPromise = query
  const [me, { data, error: clientsError }] = await Promise.all([mePromise, clientsPromise])
  if (clientsError) throw clientsError

  // The directory only needs names for people assigned to a visible client's
  // team. Avoid loading every profile on an empty (or small) client list.
  const teamMemberIds = Array.from(new Set((data ?? []).flatMap(client =>
    client.client_handling_team.map(member => member.profile_id),
  )))
  const peopleResult = teamMemberIds.length > 0
    ? await supabase.from('profiles').select('id, full_name, email, avatar_url').in('id', teamMemberIds)
    : { data: [], error: null }
  if (peopleResult.error) throw peopleResult.error
  const hasMoreClients = (data?.length ?? 0) > CLIENT_PAGE_SIZE
  const clients = (data ?? []).slice(0, CLIENT_PAGE_SIZE) as Row[]
  const names = nameMap(peopleResult.data ?? [])
  const avatarUrls = Object.fromEntries((peopleResult.data ?? []).map(person => [person.id, person.avatar_url]))

  return (
    <ClientSearchProvider
      initialClients={clients}
      initialHasMoreClients={hasMoreClients}
      initialClientOffset={CLIENT_PAGE_SIZE}
      initialImageUrlByPath={{}}
      names={names}
      avatarUrls={avatarUrls}
      status={status}
      openWorkCounts={{}}
    >
      <div className="-mb-4">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <ClientSearchField />
          <ClientStatusFilter status={status} />
          {/* Outside the search form: the modal has its own form inside. */}
          {['super_admin', 'manager'].includes(me.role) && <ClientFormModal canEditInternal />}
        </div>

        <Card className="client-empty-card overflow-hidden">
          <ClientSearchResults />
        </Card>
      </div>
    </ClientSearchProvider>
  )
}
