import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/auth'
import { TICKET_PAGE_SIZE } from '@/lib/constants'
import { ButtonLink } from '@/components/ui/button'
import { TicketSearchField, TicketSearchProvider, TicketSearchResults } from '@/components/shared/TicketSearch'
import type { TicketListItem } from '@/components/shared/TicketTable'
import { STAFF_TICKET_LIST_SELECT } from '@/lib/queries'
import { StaffTicketTabs } from '@/components/tickets/StaffTicketTabs'
import { StaffTicketFilters, type StaffTicketFilterOption } from '@/components/tickets/StaffTicketFilters'

export const metadata = { title: 'Tickets' }

type StaffTicketStatus = 'unassigned' | 'assigned' | 'closed'
const TABS: { key: StaffTicketStatus; label: string }[] = [
  { key: 'unassigned', label: 'Unassigned' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'closed', label: 'Closed' },
]

type TicketClientSummary = { id: string; company_name: string; company_profile_image_path: string | null }

function ticketClientSummary(ticket: { client?: unknown }): TicketClientSummary | null {
  const embedded = ticket.client as TicketClientSummary | TicketClientSummary[] | null | undefined
  return Array.isArray(embedded) ? embedded[0] ?? null : embedded ?? null
}

export default async function StaffTicketsPage(props: { searchParams: Promise<{ status?: string; client?: string; poc?: string }> }) {
  const searchParams = await props.searchParams
  const supabase = await createClient()
  const tab = TABS.find(t => t.key === searchParams.status)?.key ?? 'unassigned'
  const [filterResult, bundleResult] = await Promise.all([
    supabase.rpc('staff_ticket_filter_options'),
    supabase.rpc('staff_ticket_page_bundle', { p_status: tab, p_page_size: TICKET_PAGE_SIZE }),
  ])
  const { data: filterData, error: filterError } = filterResult
  if (filterError) throw filterError
  const options = (filterData ?? []) as StaffTicketFilterOption[]
  const clientId = options.some(option => option.client_id === searchParams.client) ? searchParams.client! : ''
  const pocId = options.some(option => option.poc_id === searchParams.poc) ? searchParams.poc! : ''
  type TicketPageBundle = {
    actor_role: 'super_admin' | 'manager' | 'team_lead' | 'employee'
    tickets: unknown
    unassigned_count: number | string
    assigned_count: number | string
    closed_count: number | string
  }
  let role: TicketPageBundle['actor_role']
  let rows: TicketListItem[]
  let initialCounts: { unassigned: number; assigned: number; closed: number } | undefined
  const missingBundle = bundleResult.error?.code === 'PGRST202'
    || bundleResult.error?.code === '42883'
    || Boolean(bundleResult.error?.message?.includes('staff_ticket_page_bundle') && bundleResult.error.message.includes('schema cache'))
  const bundle = bundleResult.data?.[0] as TicketPageBundle | undefined
  if (!bundleResult.error && bundle) {
    role = bundle.actor_role
    rows = (Array.isArray(bundle.tickets) ? bundle.tickets : []) as TicketListItem[]
    initialCounts = {
      unassigned: Number(bundle.unassigned_count) || 0,
      assigned: Number(bundle.assigned_count) || 0,
      closed: Number(bundle.closed_count) || 0,
    }
  } else if (missingBundle || (!bundleResult.error && !bundle)) {
    // Deployment-order fallback until the employee-aware bundle is applied.
    const ticketQueryPromise = supabase.from('tickets')
      .select(STAFF_TICKET_LIST_SELECT)
      .eq('status', tab)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(0, TICKET_PAGE_SIZE)
    const [me, ticketResult] = await Promise.all([
      requireRole(['super_admin', 'manager', 'team_lead', 'employee']),
      ticketQueryPromise,
    ])
    if (ticketResult.error) throw ticketResult.error
    role = me.role as TicketPageBundle['actor_role']
    rows = (ticketResult.data ?? []) as unknown as TicketListItem[]
  } else {
    throw bundleResult.error
  }
  if (clientId || pocId) {
    const pocClientIds = pocId
      ? [...new Set(options.filter(option => option.poc_id === pocId).map(option => option.client_id))]
      : []
    const matchingClients = pocId
      ? clientId ? pocClientIds.includes(clientId) ? [clientId] : [] : pocClientIds
      : clientId ? [clientId] : []
    if (!matchingClients.length) rows = []
    else {
      const { data, error } = await supabase.from('tickets')
        .select(STAFF_TICKET_LIST_SELECT)
        .eq('status', tab)
        .in('client_id', matchingClients)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(0, TICKET_PAGE_SIZE)
      if (error) throw error
      rows = (data ?? []) as unknown as TicketListItem[]
    }
  }
  const hasMoreTickets = rows.length > TICKET_PAGE_SIZE
  const pageTickets = rows.slice(0, TICKET_PAGE_SIZE)
  const lastTicket = pageTickets[pageTickets.length - 1]
  const initialTicketCursor = hasMoreTickets && lastTicket
    ? { id: lastTicket.id, created_at: lastTicket.created_at }
    : null
  const ticketsWithClientImages = pageTickets.map(ticket => {
    const client = ticketClientSummary(ticket)
    return {
      ...ticket,
      client: client ? {
        ...client,
        company_profile_image_signed_url: null,
      } : null,
    }
  }) as TicketListItem[]

  return (
    <TicketSearchProvider
      initialTickets={ticketsWithClientImages}
      initialHasMoreTickets={hasMoreTickets}
      initialTicketCursor={initialTicketCursor}
      audience="staff"
      status={tab}
      clientId={clientId}
      pocId={pocId}
    >
      <div className="ticket-search-page ticket-page-entrance">
        <div className="ticket-filters-toolbar mb-3 flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-[var(--crm-sidebar-bg)] p-3 sm:mb-4">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="min-w-0 overflow-x-auto"><StaffTicketTabs activeStatus={tab} initialCounts={initialCounts} clientId={clientId} pocId={pocId} /></div>
            {(role === 'super_admin' || role === 'manager') && (
              <ButtonLink href="/tickets/new" prefetch={false} size="sm" className="shrink-0 whitespace-nowrap"><Plus className="h-3.5 w-3.5" /> New ticket</ButtonLink>
            )}
          </div>
          <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto">
            <TicketSearchField className="w-60 shrink-0 max-sm:w-[min(28vw,124px)]" />
            <StaffTicketFilters options={options} clientId={clientId} pocId={pocId} />
          </div>
        </div>
        <TicketSearchResults />
      </div>
    </TicketSearchProvider>
  )
}
