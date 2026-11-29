import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/auth'
import { CLIENT_PAGE_SIZE } from '@/lib/constants'
import { Card } from '@/components/ui/primitives'
import { ClientFormModal } from '@/components/clients/ClientFormModal'
import { ClientSearchField, ClientSearchProvider, ClientSearchResults, ClientStatusFilter } from '@/components/clients/ClientSearchList'
import { CLIENT_LIST_SELECT, nameMap } from '@/lib/queries'
import type { Client, Platform, Service } from '@/types/database'

export const metadata = { title: 'Clients' }

type Row = Pick<Client,
  'id' | 'company_name' | 'gstin' | 'contact_name' | 'contact_email' | 'contact_phone'
  | 'company_profile_image_path' | 'status' | 'stage' | 'address_line' | 'city' | 'state' | 'postal_code' | 'country'
> & {
  client_team: { profile_id: string }[]
}

export default async function ClientsPage(props: { searchParams: Promise<{ status?: string }> }) {
  const searchParams = await props.searchParams
  const me = await requireRole(['super_admin', 'manager', 'team_lead'])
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

  const [
    { data, error: clientsError },
    { data: people, error: peopleError },
    { data: platforms, error: platformsError },
    { data: services, error: servicesError },
  ] = await Promise.all([
    query,
    supabase.from('profiles').select('id, full_name, email, avatar_url'),
    supabase.from('platforms').select('*').order('sort_order'),
    supabase.from('services').select('*').order('sort_order'),
  ])
  for (const error of [clientsError, peopleError, platformsError, servicesError]) {
    if (error) throw error
  }
  const hasMoreClients = (data?.length ?? 0) > CLIENT_PAGE_SIZE
  const clients = (data ?? []).slice(0, CLIENT_PAGE_SIZE) as Row[]
  const names = nameMap(people ?? [])
  const avatarUrls = Object.fromEntries((people ?? []).map(person => [person.id, person.avatar_url]))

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
          {me.role === 'super_admin' && <ClientFormModal canEditInternal platforms={(platforms ?? []) as Platform[]} services={(services ?? []) as Service[]} />}
        </div>

        <Card className="client-empty-card overflow-hidden">
          <ClientSearchResults />
        </Card>
      </div>
    </ClientSearchProvider>
  )
}
