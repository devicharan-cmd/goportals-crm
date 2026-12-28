import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getGoChatPreview } from '@/lib/gochat/link-preview-server'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = await request.json()
    if (typeof body.url !== 'string' || body.url.length > 2048) throw new Error('Invalid URL')
    const preview = await getGoChatPreview(body.url)
    return NextResponse.json(preview, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return NextResponse.json({ error: 'Preview unavailable' }, { status: 422 })
  }
}
