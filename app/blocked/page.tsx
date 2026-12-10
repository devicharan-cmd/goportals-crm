import { ShieldOff } from 'lucide-react'
import { StatusScreen } from '@/components/shared/StatusScreen'
import { ClientReactivationRequest } from '@/components/clients/ClientReactivationRequest'
import { createClient } from '@/lib/supabase/server'
import { getProfile } from '@/lib/auth'

export const metadata = { title: 'Account unavailable' }

export default async function BlockedPage() {
  const profile = await getProfile()
  let reactivationRequestAt: string | null = null
  let isSuspendedClient = false

  if (profile?.role === 'client' && profile.status === 'suspended') {
    const supabase = await createClient()
    const { data: client, error: clientError } = await supabase
      .from('clients')
      .select('id, status')
      .eq('owner_id', profile.id)
      .maybeSingle()
    if (clientError) throw clientError

    if (client?.status === 'suspended') {
      isSuspendedClient = true
      const { data: request, error: requestError } = await supabase
        .from('client_reactivation_requests')
        .select('requested_at')
        .eq('client_id', client.id)
        .maybeSingle()
      if (requestError) throw requestError
      reactivationRequestAt = request?.requested_at ?? null
    }
  }

  return (
    <StatusScreen icon={ShieldOff} tone="red" title="Your account is not active">
      <p>
        {isSuspendedClient
          ? 'This account has been suspended. You can request reactivation below. Contact GoPortals at '
          : 'This account has been suspended or was not approved. Contact GoPortals at '}
        <a className="font-semibold text-[#045E80] hover:underline" href="tel:8505027350">8505027350</a>.
      </p>
      {isSuspendedClient && (
        <ClientReactivationRequest requestedAt={reactivationRequestAt} />
      )}
    </StatusScreen>
  )
}
