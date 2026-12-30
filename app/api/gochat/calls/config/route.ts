import { NextResponse } from 'next/server'
import { AccessToken } from 'livekit-server-sdk'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'

const fallbackIce: RTCIceServer[] = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:443'] }]

export async function POST(request: Request) {
  const client = await createClient()
  const { data: auth } = await client.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Sign in to start or join a call.' }, { status: 401 })
  let body: { callId?: string }
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }) }
  if (!body.callId || !/^[0-9a-f-]{36}$/i.test(body.callId)) return NextResponse.json({ error: 'Invalid call.' }, { status: 400 })
  const { data: allowed, error } = await client.rpc('chat_call_access', { p_call_id: body.callId })
  if (error || !allowed) return NextResponse.json({ error: 'Call unavailable.' }, { status: 403 })

  const { data: calls } = await client.rpc('chat_call_snapshot')
  const call = (calls as { id: string; transport: 'room' | 'mesh' }[] | null)?.find(row => row.id === body.callId)
  if (!call) return NextResponse.json({ error: 'Call unavailable.' }, { status: 404 })

  if (call.transport === 'room') {
    const url = process.env.LIVEKIT_URL
    const key = process.env.LIVEKIT_API_KEY
    const secret = process.env.LIVEKIT_API_SECRET
    if (!url || !key || !secret) return NextResponse.json({ error: 'Group calling is temporarily unavailable.' }, { status: 503 })
    const token = new AccessToken(key, secret, { identity: auth.user.id, ttl: '15m' })
    token.addGrant({ roomJoin: true, room: `gochat-${call.id}`, canPublish: true, canSubscribe: true, canPublishData: false })
    return NextResponse.json({ transport: 'room', url, token: await token.toJwt() }, { headers: { 'Cache-Control': 'no-store' } })
  }

  const id = process.env.CLOUDFLARE_TURN_KEY_ID
  const secret = process.env.CLOUDFLARE_TURN_KEY_SECRET
  if (!id || !secret) return NextResponse.json({ transport: 'mesh', iceServers: fallbackIce, relayAvailable: false }, { headers: { 'Cache-Control': 'no-store' } })
  try {
    const response = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`, {
      method: 'POST', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 86400 }), cache: 'no-store', signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) throw new Error('TURN unavailable')
    const result = await response.json() as { iceServers?: RTCIceServer[] }
    if (!result.iceServers?.length) throw new Error('TURN unavailable')
    return NextResponse.json({ transport: 'mesh', iceServers: result.iceServers, relayAvailable: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ transport: 'mesh', iceServers: fallbackIce, relayAvailable: false }, { headers: { 'Cache-Control': 'no-store' } })
  }
}
