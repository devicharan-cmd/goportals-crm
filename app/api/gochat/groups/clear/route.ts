import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { cleanGoChatFiles } from '@/lib/gochat-file-cleanup'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const client = await createClient()
  const { data: { user }, error: authError } = await client.auth.getUser()
  if (authError || !user) return NextResponse.json({ error: 'Sign in to clear the group.' }, { status: 401 })
  let id: unknown
  try { id = (await request.json()).id } catch { return NextResponse.json({ error: 'Invalid group.' }, { status: 400 }) }
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid group.' }, { status: 400 })
  }
  const result = await client.rpc('chat_clear_group_for_everyone', { p_conversation_id: id })
  if (result.error) return NextResponse.json({ error: result.error.message }, { status: 400 })
  // Failed Storage API calls remain queued for the maintenance job.
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try { await cleanGoChatFiles(id) } catch (error) { console.error('GoChat file cleanup deferred', error) }
  }
  return NextResponse.json({ ok: true })
}
