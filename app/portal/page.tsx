import Link from 'next/link'
import { CheckCircle2, Clock, Loader, Plus, Sparkles } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireClient } from '@/lib/auth'
import { ButtonLink } from '@/components/ui/button'
import { Card, CardHeader, StatCard } from '@/components/ui/primitives'
import { Badge } from '@/components/ui/badges'
import { TicketTable } from '@/components/shared/TicketTable'
import { MarketplaceAccountLabel } from '@/components/shared/Marketplace'
import type { TicketListItem } from '@/components/shared/TicketTable'

export const metadata = { title: 'Overview' }

export default async function PortalHome() {
  const me = await requireClient()
  const supabase = await createClient()
  const { data: client } = await supabase.from('clients').select('id, company_name').eq('owner_id', me.id).single()

  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0)
  const [{ data }, { data: ticketCounts, error: ticketCountsError }, { data: accounts }, { data: services }] = await Promise.all([
    // The overview shows only the eight latest rows; the remaining summary
    // values come from a database aggregate instead of a 200-row download.
    supabase.from('tickets').select('id, ticket_number, client_id, category, subject, priority, is_urgent, status, created_at')
      .eq('client_id', client!.id).order('updated_at', { ascending: false }).limit(8),
    supabase.rpc('client_portal_ticket_overview_counts', { p_month_start: monthStart.toISOString() }),
    supabase.from('ecommerce_accounts').select('account_name, platform:platforms(name)').eq('client_id', client!.id).eq('status', 'active'),
    supabase.from('client_services').select('status, custom_name, service:services(name)').eq('client_id', client!.id).neq('status', 'stopped'),
  ])
  if (ticketCountsError) throw ticketCountsError
  const tickets = (data ?? []) as TicketListItem[]
  const myAccounts = (accounts ?? []) as unknown as { account_name: string; platform: { name: string } | null }[]
  const myServices = (services ?? []) as unknown as { status: string; custom_name: string | null; service: { name: string } | null }[]
  const summary = ticketCounts?.[0]
  const openCount = Number(summary?.open_count ?? 0)
  const assignedCount = Number(summary?.assigned_count ?? 0)
  const doneThisMonthCount = Number(summary?.closed_this_month_count ?? 0)

  return (
    <>
      <div className="relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-[#045E80] via-[#034C68] to-[#022B3B] p-6 text-white sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[#A5CD3F]/25 blur-3xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-[#BADA5E]">Welcome back{me.full_name ? `, ${me.full_name.split(' ')[0]}` : ''}</p>
            <h1 className="portal-hero-title mt-1 text-2xl font-bold text-white sm:text-3xl">{client?.company_name}</h1>
            <p className="mt-1 text-sm text-[#CFE6EF]">Track every ticket your GoPortals team is working on.</p>
          </div>
          <ButtonLink href="/portal/tickets/new" variant="lime" size="lg"><Plus className="h-4 w-4" /> New ticket</ButtonLink>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Open tickets" value={openCount} icon={<Clock className="h-5 w-5" />} href="/portal/tickets" />
        <StatCard label="Assigned tickets" value={assignedCount} icon={<Loader className="h-5 w-5" />} tone="amber" href="/portal/tickets?status=assigned" />
        <StatCard label="Closed this month" value={doneThisMonthCount} icon={<CheckCircle2 className="h-5 w-5" />} tone="lime" href="/portal/tickets?status=closed" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] 2xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="overflow-hidden">
          <CardHeader title="Recent activity" action={<Link href="/portal/tickets" className="text-xs font-semibold text-[#045E80]">View all</Link>} />
          <TicketTable
            tickets={tickets}
            audience="client"
            empty={{
              title: 'No tickets yet',
              description: 'Raise your first ticket and our team will pick it up.',
              action: <ButtonLink href="/portal/tickets/new"><Plus className="h-4 w-4" /> New ticket</ButtonLink>,
            }}
          />
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Your accounts" />
            <div className="flex flex-wrap gap-1.5 p-5">
              {myAccounts.map((a, i) => <Badge key={i}><MarketplaceAccountLabel platformName={a.platform?.name ?? null} accountName={a.account_name} /></Badge>)}
              {!accounts?.length && <span className="text-sm text-slate-400">None yet</span>}
            </div>
          </Card>
          <Card>
            <CardHeader title={<span className="flex items-center gap-1.5"><Sparkles className="h-4 w-4 text-[#789C20]" /> Your services</span>} />
            <ul className="divide-y divide-slate-100">
              {myServices.map((s, i) => (
                <li key={i} className="flex items-center justify-between px-5 py-2.5 text-sm">
                  <span className="text-slate-700">{s.service?.name ?? s.custom_name}</span>
                  <Badge className={s.status === 'active' ? 'bg-[#F5FAE8] text-[#5B771A] ring-[#D3E896]' : 'bg-amber-50 text-amber-700 ring-amber-200'}>
                    {s.status === 'active' ? 'Active' : 'Requested'}
                  </Badge>
                </li>
              ))}
              {!services?.length && <li className="px-5 py-3 text-sm text-slate-400">None yet</li>}
            </ul>
          </Card>
        </div>
      </div>
    </>
  )
}
