import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { addMeetMember, addMeetMembers, createMeetSpace, endMeetSpace, removeMeetMember, type MeetOrganizer } from '@/lib/gochat/google-meet'
import { initialCallTransport } from '@/lib/gochat/call-handoff'

export const runtime = 'nodejs'
type Snapshot = { id: string; callerId: string; mediaType: string; status: string; participants: { id: string; status: string }[] }
type Stored = { call_id: string; space_name: string; meeting_uri: string; members: Record<string, string>; organizer: MeetOrganizer }
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  const client = await createClient()
  const { data: auth } = await client.auth.getUser()
  if (!auth.user) return json({ error: 'Sign in to use video calling.' }, 401)
  let body: { action?: string; callId?: string; conversationId?: string; invitees?: string[]; profileId?: string }
  try { body = await request.json() } catch { return json({ error: 'Invalid request.' }, 400) }
  const admin = createAdminClient()
  const saveMember = async (callId: string, profileId: string, member: string | null) => {
    const { error } = await admin.rpc('chat_google_meet_set_member', {
      p_call_id: callId, p_profile_id: profileId, p_member: member,
    })
    if (error) throw new Error('Could not save meeting access.')
  }
  const snapshot = async (id: string) => {
    const { data, error } = await client.rpc('chat_call_snapshot')
    if (error) throw new Error('Could not load call.')
    return ((data ?? []) as Snapshot[]).find(c => c.id === id && c.mediaType === 'video')
  }
  let createdCall: string | undefined
  try {
    if (body.action === 'link') {
      if (!uuid(body.conversationId) || !Array.isArray(body.invitees) || body.invitees.length > 31 || !body.invitees.every(uuid)) {
        return json({ error: 'Invalid meeting members.' }, 400)
      }
      const { data: members, error } = await client.rpc('chat_google_meet_link_members', {
        p_conversation_id: body.conversationId, p_ids: [...new Set([...body.invitees, auth.user.id])],
      })
      if (error || !Array.isArray(members) || members.length !== new Set([...body.invitees, auth.user.id]).size) {
        return json({ error: 'Meeting members unavailable.' }, 403)
      }
      const space = await createMeetSpace()
      await addMeetMembers(space.name, members, space.organizer)
      return json({ url: space.meetingUri })
    }
    if (body.action === 'start') {
      if (!uuid(body.conversationId) || !Array.isArray(body.invitees) || !body.invitees.length ||
        body.invitees.length > 31 || !body.invitees.every(uuid)) return json({ error: 'Invalid participants.' }, 400)
      const { data, error } = await client.rpc('chat_call_start_video', {
        p_conversation_id: body.conversationId, p_invitees: body.invitees,
        p_transport: initialCallTransport(body.invitees.length),
      })
      if (error || !uuid(data)) return json({ error: error?.message ?? 'Could not start call.' }, 409)
      createdCall = data
      const space = await createMeetSpace()
      const ids = [...new Set([...body.invitees, auth.user.id])]
      const { data: profiles, error: profileError } = await admin.from('profiles').select('id,email').in('id', ids)
      if (profileError || profiles?.length !== ids.length) throw new Error('Could not resolve invited members.')
      const members = await addMeetMembers(space.name, profiles ?? [], space.organizer)
      const { error: saveError } = await admin.from('chat_google_meet_spaces').insert({
        call_id: data, space_name: space.name, meeting_uri: space.meetingUri, members, organizer: space.organizer,
      })
      if (saveError) {
        await Promise.allSettled(Object.values(members).map(member => removeMeetMember(member, space.organizer)))
        throw new Error('Could not save meeting. Apply migration 368.')
      }
      return json({ callId: data, url: space.meetingUri })
    }
    if (!uuid(body.callId)) return json({ error: 'Invalid call.' }, 400)
    const call = await snapshot(body.callId)
    const mine = call?.participants.find(p => p.id === auth.user!.id)
    if (!call || call.status === 'ended' || !mine || !['joined', 'invited'].includes(mine.status)) {
      return json({ error: 'Meeting unavailable.' }, 403)
    }
    const { data: row, error: loadError } = await admin.from('chat_google_meet_spaces')
      .select('*').eq('call_id', body.callId).single()
    if (loadError || !row) return json({ error: 'Meeting is preparing. Try again shortly.' }, 409)
    const space = row as Stored
    if (body.action === 'join') {
      if (mine.status !== 'joined') return json({ error: 'Accept the call first.' }, 403)
      if (!space.members[auth.user.id]) {
        const member = await addMeetMember(space.space_name, auth.user.email!, space.organizer)
        if (member) {
          try { await saveMember(body.callId, auth.user.id, member) }
          catch (error) { await removeMeetMember(member, space.organizer); throw error }
        }
      }
      return json({ url: space.meeting_uri })
    }
    if (body.action === 'invite') {
      if (mine.status !== 'joined' || !uuid(body.profileId)) return json({ error: 'Recipient unavailable.' }, 403)
      const { data: directory, error: directoryError } = await client.rpc('chat_call_directory', { p_call_id: body.callId })
      if (directoryError || !Array.isArray(directory) || !directory.some(p => p.id === body.profileId)
        || call.participants.some(p => p.id === body.profileId && ['joined', 'invited'].includes(p.status))) {
        return json({ error: 'Recipient unavailable or already added.' }, 403)
      }
      const { data: profile, error } = await admin.from('profiles').select('email').eq('id', body.profileId).single()
      if (error || !profile) throw new Error('Could not resolve recipient.')
      const member = await addMeetMember(space.space_name, profile.email, space.organizer)
      if (member) {
        try { await saveMember(body.callId, body.profileId, member) }
        catch (error) { await removeMeetMember(member, space.organizer); throw error }
      }
      const result = await client.rpc('chat_google_meet_invite', { p_call_id: body.callId, p_profile_id: body.profileId })
      if (result.error) {
        if (member) await removeMeetMember(member, space.organizer)
        await saveMember(body.callId, body.profileId, null)
        throw new Error(result.error.message)
      }
      return json({ ok: true })
    }
    if (body.action === 'leave' || body.action === 'decline' || body.action === 'end') {
      if (body.action === 'end' && call.callerId !== auth.user.id) return json({ error: 'Only the caller can end the call.' }, 403)
      if (body.action === 'end') await endMeetSpace(space.space_name, space.organizer)
      const result = await client.rpc('chat_call_act', { p_call_id: body.callId, p_action: body.action })
      if (result.error) throw new Error(result.error.message)
      const removed = body.action === 'end' ? Object.values(space.members) : [space.members[auth.user.id]].filter(Boolean)
      const failures = await Promise.allSettled(removed.map(member => removeMeetMember(member, space.organizer)))
      if (body.action === 'end') await admin.from('chat_google_meet_spaces').update({ members: {} }).eq('call_id', body.callId)
      else await saveMember(body.callId, auth.user.id, null)
      if (failures.some(result => result.status === 'rejected')) {
        console.error('Google Meet membership cleanup failed for call', body.callId)
      }
      return json({ ok: true })
    }
    return json({ error: 'Action unavailable.' }, 400)
  } catch (error) {
    if (createdCall) await client.rpc('chat_call_act', { p_call_id: createdCall, p_action: 'end' })
    return json({ error: error instanceof Error ? error.message : 'Google Meet is unavailable.' }, 503)
  }
}
