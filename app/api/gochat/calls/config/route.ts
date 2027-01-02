import { NextResponse } from 'next/server'
import { AccessToken } from 'livekit-server-sdk'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'

const fallbackIce: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:443'] },
]

export async function POST(request: Request) {
  const client = await createClient()
  const { data: auth } = await client.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Sign in to start or join a call.' }, { status: 401 })
  let body: { callId?: string; handoffGeneration?: string }
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }) }
  if (!body.callId || !/^[0-9a-f-]{36}$/i.test(body.callId)) return NextResponse.json({ error: 'Invalid call.' }, { status: 400 })
  const { data: allowed, error } = await client.rpc('chat_call_access', { p_call_id: body.callId })
  if (error || !allowed) return NextResponse.json({ error: 'Call unavailable.' }, { status: 403 })

  const { data: calls } = await client.rpc('chat_call_snapshot')
  const call = (calls as { id: string; transport: 'room' | 'mesh'; mediaType: string }[] | null)?.find(row => row.id === body.callId)
  if (!call) return NextResponse.json({ error: 'Call unavailable.' }, { status: 404 })
  if (call.mediaType !== 'voice') return NextResponse.json({ error: 'Video calls use Google Meet.' }, { status: 403 })

  let prepareRoom = false
  if (body.handoffGeneration && call.transport === 'mesh') {
    const { data: handoff, error: handoffError } = await client.rpc('chat_call_handoff', { p_call_id: body.callId })
    const state = handoff as { state?: string; generation?: string } | null
    if (handoffError || state?.state !== 'pending' || state.generation !== body.handoffGeneration) {
      return NextResponse.json({ error: 'Call handoff unavailable.' }, { status: 409 })
    }
    prepareRoom = true
  }
  if (call.transport === 'room' || prepareRoom) {
    const url = process.env.LIVEKIT_URL
    const key = process.env.LIVEKIT_API_KEY
    const secret = process.env.LIVEKIT_API_SECRET
    if (!url || !key || !secret) return NextResponse.json({ error: 'Group calling is temporarily unavailable.' }, { status: 503 })
    const token = new AccessToken(key, secret, { identity: auth.user.id, ttl: '15m' })
    token.addGrant({ roomJoin: true, room: `gochat-${call.id}`, canPublish: true, canSubscribe: true, canPublishData: false })
    return NextResponse.json({ transport: 'room', url, token: await token.toJwt() }, { headers: { 'Cache-Control': 'no-store' } })
  }

  return NextResponse.json({ transport: 'mesh', iceServers: fallbackIce }, { headers: { 'Cache-Control': 'no-store' } })
}
