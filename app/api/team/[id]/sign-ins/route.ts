import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { signInPage, type SignInEntry } from '@/lib/team-sign-in-history'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const query = request.nextUrl.searchParams
  const period = query.get('period') ?? 'week'
  const before = query.get('before')
  const beforeId = query.get('beforeId')
  if (!uuid.test(id) || !['week', 'month', 'all'].includes(period) ||
      (before !== null && (!Number.isFinite(Date.parse(before)) || !beforeId || !uuid.test(beforeId))) ||
      (beforeId !== null && before === null)) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const { data, error } = await supabase.rpc('team_sign_in_activity', {
    p_user_id: id, p_period: period, p_before: before, p_before_id: beforeId,
  })
  if (error) return NextResponse.json({ error: 'Unable to load sign-in history.' }, { status: error.code === '42501' ? 403 : 500 })
  return NextResponse.json(signInPage((data ?? []) as SignInEntry[]), { headers: { 'Cache-Control': 'no-store' } })
}
