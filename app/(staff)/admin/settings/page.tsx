import { requireSuperAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { Card, CardHeader } from '@/components/ui/primitives'
import { DepartmentsEditor, PlatformsEditor, ServicesEditor } from '@/components/admin/MasterData'
import type { Department, Platform, Service } from '@/types/database'

export const metadata = { title: 'Platforms & services' }

export default async function SettingsPage() {
  // Settings only needs the three master-data tables. Avoid loading the full
  // staff directory, clients, and department memberships used by other pages.
  const profilePromise = requireSuperAdmin()
  const supabase = await createClient()
  const [profile, platformsResult, servicesResult, departmentsResult] = await Promise.all([
    profilePromise,
    supabase.from('platforms').select('id, name, category, is_active, sort_order').order('sort_order'),
    supabase.from('services').select('id, name, description, department_id, is_active, sort_order, default_price, default_billing_type').order('sort_order'),
    supabase.from('departments').select('id, name, slug, sort_order').order('sort_order'),
  ])
  void profile
  if (platformsResult.error) throw platformsResult.error
  if (servicesResult.error) throw servicesResult.error
  if (departmentsResult.error) throw departmentsResult.error
  const platforms = (platformsResult.data ?? []) as Platform[]
  const services = (servicesResult.data ?? []) as Service[]
  const departments = (departmentsResult.data ?? []) as Department[]
  return (
    <>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader title="Platforms" description="Marketplaces, quick commerce and D2C channels" />
          <PlatformsEditor platforms={platforms} />
        </Card>
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <CardHeader title="Services" description="What clients can request. The department decides which managers see new requests." />
            <ServicesEditor services={services} departments={departments} />
          </Card>
          <Card className="overflow-hidden">
            <CardHeader title="Departments" />
            <DepartmentsEditor departments={departments} />
          </Card>
        </div>
      </div>
    </>
  )
}
