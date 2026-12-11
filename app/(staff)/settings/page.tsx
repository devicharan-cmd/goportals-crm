import { requireStaff } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { StaffProfileSettings } from '@/components/settings/StaffProfileSettings'
import type { Department, Profile } from '@/types/database'

export const metadata = { title: 'Settings' }

export default async function SettingsPage() {
  const supabasePromise = createClient()
  // This RLS-protected lookup does not depend on the current profile. Start
  // it while the staff guard loads the profile instead of serializing them.
  const deptsPromise = supabasePromise.then(supabase =>
    supabase.from('departments').select('id, name, slug, sort_order').order('sort_order')
  )
  const mePromise = requireStaff()
  const [me, supabase] = await Promise.all([mePromise, supabasePromise])

  const [addressRes, deptsRes, deptMembersRes] = await Promise.all([
    supabase.from('staff_profile_details').select('current_address, permanent_address, responsibilities').eq('profile_id', me.id).maybeSingle(),
    deptsPromise,
    supabase.from('department_members').select('department_id').eq('profile_id', me.id),
  ])

  if (addressRes.error) throw new Error(`Could not load your profile addresses: ${addressRes.error.message}`)
  if (deptsRes.error) throw new Error(`Could not load departments: ${deptsRes.error.message}`)
  if (deptMembersRes.error) throw new Error(`Could not load your department memberships: ${deptMembersRes.error.message}`)
  // requireStaff() already loaded the full profile for this request.
  const profile = me as Profile
  const initialAddress = {
    current_address: addressRes.data?.current_address ?? null,
    permanent_address: addressRes.data?.permanent_address ?? null,
    responsibilities: addressRes.data?.responsibilities ?? null,
  }
  const departments = (deptsRes.data as Department[]) ?? []
  const initialDepartmentIds = (deptMembersRes.data ?? []).map(m => m.department_id)

  return (
    <div className="mx-auto w-full max-w-7xl pb-12 2xl:max-w-[1440px]">
      <StaffProfileSettings
        profile={profile}
        initialAddress={initialAddress}
        departments={departments}
        initialDepartmentIds={initialDepartmentIds}
        actorRole={me.role}
        actorId={me.id}
        reportingPeople={[]}
      />
    </div>
  )
}
