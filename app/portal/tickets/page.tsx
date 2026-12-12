import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireClient } from '@/lib/auth'
import { TICKET_PAGE_SIZE } from '@/lib/constants'
import { ButtonLink } from '@/components/ui/button'
import { TicketSearchField, TicketSearchProvider, TicketSearchResults } from '@/components/shared/TicketSearch'
import type { TicketListItem } from '@/components/shared/TicketTable'
import { PortalTicketTabs } from '@/components/portal/PortalTicketTabs'

export const metadata = { title: 'My tickets' }

const TABS = ['open', 'done'] as const

export default async function PortalTicketsPage(props: { searchParams: Promise<{ status?: string }> }) {
  const searchParams = await props.searchParams
  await requireClient()
  const supabase = await createClient()
  const tab = TABS.find(item => item === searchParams.status) ?? 'open'

  // The list renders only these fields. Avoid transferring descriptions and
  // JSON detail payloads for every row on the Tickets tabs.
  let query = supabase.from('tickets').select('id, ticket_number, client_id, category, subject, priority, is_urgent, status, created_at')
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(0, TICKET_PAGE_SIZE)
  if (tab === 'open') query = query.neq('status', 'closed')
  if (tab === 'done') query = query.eq('status', 'closed')
  const ticketResult = await query
  if (ticketResult.error) throw ticketResult.error
  const hasMoreTickets = (ticketResult.data?.length ?? 0) > TICKET_PAGE_SIZE
  const tickets = (ticketResult.data ?? []).slice(0, TICKET_PAGE_SIZE) as TicketListItem[]
  const lastTicket = tickets[tickets.length - 1]
  const initialTicketCursor = hasMoreTickets && lastTicket
    ? { id: lastTicket.id, created_at: lastTicket.created_at }
    : null
  return (
    <TicketSearchProvider
      initialTickets={tickets}
      initialHasMoreTickets={hasMoreTickets}
      initialTicketCursor={initialTicketCursor}
      audience="client"
      status={tab}
    >
      <div className="ticket-filters-toolbar mb-3 flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-[var(--crm-sidebar-bg)] p-3 sm:mb-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <PortalTicketTabs activeStatus={tab} />
          <ButtonLink href="/portal/tickets/new" size="sm" className="shrink-0"><Plus className="h-3.5 w-3.5" /> New ticket</ButtonLink>
        </div>
        <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto">
          <TicketSearchField className="w-60 shrink-0 max-sm:w-[min(28vw,124px)] max-sm:min-w-[104px]" />
        </div>
      </div>
      <TicketSearchResults />
    </TicketSearchProvider>
  )
}
