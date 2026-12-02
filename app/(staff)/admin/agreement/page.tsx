import { createClient } from '@/lib/supabase/server'
import { requireSuperAdmin } from '@/lib/auth'
import { Card, CardHeader } from '@/components/ui/primitives'
import { Badge } from '@/components/ui/badges'
import { AgreementEditor } from '@/components/admin/AgreementEditor'
import { formatDate } from '@/lib/utils'
import type { Agreement } from '@/types/database'

export const metadata = { title: 'Agreement' }

export default async function AgreementPage() {
  // Start the authorization lookup while the agreement reads are in flight;
  // RLS still protects both tables and the page guard is awaited before render.
  const profilePromise = requireSuperAdmin()
  const supabase = await createClient()
  const [profile, { data }, { count }] = await Promise.all([
    profilePromise,
    // The editor needs the full body, but no other columns are required.
    supabase.from('agreements').select('id, version, title, body, is_current, published_at, created_at').order('created_at', { ascending: false }),
    supabase.from('agreement_acceptances').select('id', { count: 'exact', head: true }),
  ])
  void profile
  const versions = (data ?? []) as Agreement[]
  const current = versions.find(v => v.is_current) ?? null
  const n = versions.length + 1
  const nextVersion = `v${n}`

  return (
    <>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px] 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader title="Client agreement" description={current ? `Currently live: ${current.version}` : 'No agreement is live yet'} />
          <div className="p-5"><AgreementEditor current={current} nextVersion={nextVersion} /></div>
        </Card>
        <Card className="h-fit">
          <CardHeader title="History" description={`${count ?? 0} acceptances recorded`} />
          <ul className="divide-y divide-slate-100">
            {versions.map(v => (
              <li key={v.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <span><span className="font-semibold">{v.version}</span> <span className="text-slate-500">· {formatDate(v.published_at ?? v.created_at)}</span></span>
                {v.is_current && <Badge className="bg-[#F5FAE8] text-[#5B771A] ring-[#D3E896]">Live</Badge>}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  )
}
