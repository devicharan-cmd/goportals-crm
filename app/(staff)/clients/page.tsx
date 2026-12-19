import { createClient } from '@/lib/supabase/server'
import { cookies } from 'next/headers'
import { requireRole } from '@/lib/auth'
import { CLIENT_PAGE_SIZE } from '@/lib/constants'
import { ClientDirectory, ClientSearchProvider } from '@/components/clients/ClientSearchList'
import { addAuthorizedClientPhones, nameMap, type ClientDirectoryPageData } from '@/lib/queries'

export const metadata = { title: 'Clients' }

export default async function ClientsPage(props: { searchParams: Promise<{ status?: string; poc?: string; view?: string }> }) {
  const [searchParams, cookieStore] = await Promise.all([props.searchParams, cookies()])
  // The directory RPC returns one role-scoped payload for both layouts.
  // Phone values are attached separately through the RLS-protected contact table.
  const mePromise = requireRole(['super_admin', 'manager', 'team_lead', 'employee'])
  const supabase = await createClient()

  const status = searchParams.status === 'active' || searchParams.status === 'pending'
    || searchParams.status === 'suspended' || searchParams.status === 'rejected'
    ? searchParams.status
    : ''
  const pocId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(searchParams.poc ?? '')
    ? searchParams.poc!
    : ''
  const [me, { data, error: clientsError }, stars] = await Promise.all([
    mePromise,
    supabase.rpc('staff_client_directory_page', {
      p_search: null,
      p_status: status || null,
      p_offset: 0,
      p_limit: CLIENT_PAGE_SIZE,
      p_poc_id: pocId || null,
    }),
    supabase.rpc('staff_client_star_ids'),
  ])
  if (clientsError) throw clientsError
  if (!data || typeof data !== 'object') throw new Error('Client directory returned an invalid response')
  const page = data as unknown as ClientDirectoryPageData
  const clients = await addAuthorizedClientPhones(supabase, page.clients)
  const people = clients.flatMap(client => client.client_handling_team.map(member => ({
    id: member.profile_id,
    full_name: member.full_name || member.email || 'Unknown teammate',
    email: member.email ?? undefined,
    avatar_url: member.avatar_url,
  })))
  const names = nameMap(people)
  const avatarUrls = Object.fromEntries(people.map(person => [person.id, person.avatar_url]))

  return (
    <ClientSearchProvider
      initialClients={clients}
      initialHasMoreClients={page.has_more}
      initialClientOffset={CLIENT_PAGE_SIZE}
      initialImageUrlByPath={{}}
      names={names}
      avatarUrls={avatarUrls}
      initialPocOptions={page.poc_options}
      initialPocId={pocId}
      status={status}
      openWorkCounts={{}}
    >
      <ClientDirectory
        key={me.id}
        profileId={me.id}
        initialStarredIds={Array.isArray(stars.data) ? stars.data as string[] : []}
        initialStarsAvailable={!stars.error && Array.isArray(stars.data)}
        canSwitchView={me.role === 'super_admin' || me.role === 'manager'}
        initialView={searchParams.view === 'list' ? 'list' : searchParams.view === 'cards' ? 'cards' : cookieStore.get('gp-client-directory-view')?.value === 'cards' ? 'cards' : 'list'}
      />
    </ClientSearchProvider>
  )
}
