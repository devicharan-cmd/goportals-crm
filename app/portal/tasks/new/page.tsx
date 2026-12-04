import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireClient } from '@/lib/auth'
import { PageHeader } from '@/components/ui/primitives'
import { PortalTaskForm } from '@/components/portal/PortalTaskForm'

export const metadata = { title: 'New request' }

export default async function NewPortalTaskPage() {
  await requireClient()
  const supabase = await createClient()
  const [{ data: platforms, error: platformError }, { data: services, error: serviceError }] = await Promise.all([
    supabase.from('platforms').select('id, name').eq('is_active', true).order('sort_order'),
    supabase.from('services').select('id, name').eq('is_active', true).order('sort_order'),
  ])
  if (platformError) throw new Error(platformError.message)
  if (serviceError) throw new Error(serviceError.message)

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="New request"
        description="Tell us what you need. Our team is notified straight away."
        back={<Link href="/portal/tasks" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" /> My tasks</Link>}
      />
      <PortalTaskForm platforms={(platforms ?? []) as { id: string; name: string }[]} services={(services ?? []) as { id: string; name: string }[]} />
    </div>
  )
}
