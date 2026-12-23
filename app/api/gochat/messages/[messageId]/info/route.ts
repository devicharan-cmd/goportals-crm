import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store' }
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers })

export async function GET(_request: Request, { params }: { params: Promise<{ messageId: string }> }) {
  const { messageId } = await params
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(messageId))
    return reply({ error: 'Message unavailable' }, 404)
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return reply({ error: 'Sign in required' }, 401)

  // The member's RLS policy checks conversation access and message history.
  // Receipt details are available only to the sender.
  const { data: message, error: messageError } = await client.from('chat_messages')
    .select('conversation_id,sender_id,created_at,deleted_at,kind')
    .eq('id', messageId).eq('sender_id', user.id).is('deleted_at', null).maybeSingle()
  if (messageError || !message || message.kind === 'system') return reply({ error: 'Message unavailable' }, 404)

  const { data, error } = await client.rpc('chat_message_info', { p_message_id: messageId })
  if (!error) return reply({ recipients: data ?? [] })
  if (error.code !== 'PGRST202' && error.code !== '42883') return reply({ error: 'Message info unavailable' }, 503)

  // Older deployments may not have the receipt-detail RPC yet. The message
  // above has already passed the caller's RLS and sender checks.
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return reply({ error: 'Message info unavailable' }, 503)
  const admin = createAdminClient()
  const [members, receipts] = await Promise.all([
    admin.from('chat_members').select('profile_id,joined_at,shared_history_ids').eq('conversation_id', message.conversation_id),
    admin.from('chat_message_receipts').select('profile_id,delivered_at,read_at').eq('message_id', messageId),
  ])
  if (members.error || receipts.error) return reply({ error: 'Message info unavailable' }, 503)
  const ids = (members.data ?? []).filter(member => member.profile_id !== user.id &&
    (Date.parse(member.joined_at) <= Date.parse(message.created_at) || member.shared_history_ids?.includes(messageId)))
    .map(member => member.profile_id as string)
  if (!ids.length) return reply({ recipients: [] })
  const profiles = await admin.from('profiles').select('id,full_name,avatar_url,role').in('id', ids)
  if (profiles.error) return reply({ error: 'Message info unavailable' }, 503)
  const byId = new Map((receipts.data ?? []).map(row => [row.profile_id, row]))
  return reply({ recipients: (profiles.data ?? []).map(profile => ({
    profile_id: profile.id, full_name: profile.full_name, avatar_url: profile.avatar_url, role: profile.role,
    delivered_at: byId.get(profile.id)?.delivered_at ?? null, read_at: byId.get(profile.id)?.read_at ?? null,
  })).sort((a, b) => (a.full_name ?? '').localeCompare(b.full_name ?? '')) })
}
