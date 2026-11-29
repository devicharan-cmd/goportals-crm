import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/auth'
import { PageHeader } from '@/components/ui/primitives'
import { PortalTicketForm } from '@/components/portal/PortalTicketForm'

export const metadata = { title: 'New ticket' }

export default async function NewStaffTicketPage() {
  const supabase = await createClient()
  // Only the client picker is visible on the first paint. Account and platform
  // options load once the selected ticket type actually needs them.
  const [me, { data: clients }] = await Promise.all([
    requireRole(['super_admin', 'manager']),
    supabase.from('clients').select('id, company_name').eq('status', 'active').order('company_name'),
  ])

  return (
    <div className="mx-auto max-w-3xl 2xl:max-w-5xl">
      <PageHeader
        title="New ticket"
        description="Create a ticket on behalf of a client."
        back={<Link href="/tickets" prefetch={false} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"><ArrowLeft className="h-4 w-4" /> Back to Tickets</Link>}
      />
      <PortalTicketForm
        accounts={[]}
        platforms={[]}
        clients={clients ?? []}
        loadAccountsForSelectedClient
        loadPlatformsOnDemand
        meId={me.id}
        hrefBase="/tickets"
      />
    </div>
  )
}
