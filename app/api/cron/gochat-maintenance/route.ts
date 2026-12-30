import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { cleanGoChatFiles } from '@/lib/gochat-file-cleanup'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return NextResponse.json({ error: 'Maintenance is not configured' }, { status: 503 })
  const expected = Buffer.from('Bearer ' + secret)
  const supplied = Buffer.from(request.headers.get('authorization') ?? '')
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Maintenance is not configured' }, { status: 503 })
  }
  const admin = createAdminClient()
  let queuedRemoved: number
  try { queuedRemoved = await cleanGoChatFiles() }
  catch { return NextResponse.json({ error: 'Queued file cleanup failed' }, { status: 500 }) }
  const pruning = await admin.rpc('chat_prune_typing')
  if (pruning.error) return NextResponse.json({ error: 'Typing cleanup failed' }, { status: 500 })
  const assets = await admin.rpc('chat_prune_file_assets')
  if (assets.error) return NextResponse.json({ error: 'File reference cleanup failed' }, { status: 500 })
  const oldSignals = await admin.from('chat_call_signals').delete().lt('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
  if (oldSignals.error) return NextResponse.json({ error: 'Call signal cleanup failed' }, { status: 500 })
  const oldCalls = await admin.from('chat_calls').delete().eq('status', 'ended').lt('ended_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString())
  if (oldCalls.error) return NextResponse.json({ error: 'Call history cleanup failed' }, { status: 500 })
  let removed = 0
  for (let batch = 0; batch < 5; batch++) {
    const candidates = await admin.rpc('chat_orphan_files', { p_limit: 100 })
    if (candidates.error) return NextResponse.json({ error: 'File lookup failed' }, { status: 500 })
    const paths = ((candidates.data ?? []) as { name: string }[]).map(file => file.name)
    if (!paths.length) break
    const result = await admin.storage.from('chat-files').remove(paths)
    if (result.error) return NextResponse.json({ error: 'File cleanup failed' }, { status: 500 })
    removed += paths.length
    if (paths.length < 100) break
  }
  return NextResponse.json({ removed: removed + queuedRemoved })
}
