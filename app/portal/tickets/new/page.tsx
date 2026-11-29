import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireClient } from '@/lib/auth'
import { PageHeader } from '@/components/ui/primitives'
import { PortalTicketForm } from '@/components/portal/PortalTicketForm'

export const metadata = { title: 'New ticket' }

export default async function NewPortalTicketPage() {
  const me = await requireClient()
  const supabase = await createClient()
  const { data: client } = await supabase.from('clients').select('id').eq('owner_id', me.id).single()
  return (
    <div className="mx-auto max-w-3xl 2xl:max-w-5xl">
      <PageHeader
        back={<Link href="/portal/tickets" className="-ml-2 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"><ArrowLeft className="h-4 w-4" /> My tickets</Link>}
      />
      <PortalTicketForm
        accounts={[]}
        platforms={[]}
        accountClientId={client!.id}
        loadAccountsForSelectedClient
        loadPlatformsOnDemand
        meId={me.id}
      />
    </div>
  )
}
