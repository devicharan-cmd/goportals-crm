import 'server-only'

const base = 'https://meet.googleapis.com/v2/'
export type MeetOrganizer = 'primary' | 'secondary'
const cached: Partial<Record<MeetOrganizer, { token: string; expires: number }>> = {}
const refreshing: Partial<Record<MeetOrganizer, Promise<string>>> = {}

class OrganizerAuthorizationError extends Error {}
class MeetRequestError extends Error {
  constructor(public status: number, public code?: string) { super('Google Meet could not update meeting access. Check organizer permissions and Workspace settings.') }
}

async function accessToken(organizer: MeetOrganizer) {
  const token = cached[organizer]
  if (token && token.expires > Date.now() + 60_000) return token.token
  if (refreshing[organizer]) return refreshing[organizer]!
  const pending = refreshAccessToken(organizer)
  refreshing[organizer] = pending
  try { return await pending } finally { delete refreshing[organizer] }
}

async function refreshAccessToken(organizer: MeetOrganizer) {
  const prefix = organizer === 'primary' ? 'GOOGLE_MEET_' : 'GOOGLE_MEET_SECONDARY_'
  const client_id = process.env[prefix + 'CLIENT_ID']
  const client_secret = process.env[prefix + 'CLIENT_SECRET']
  const refresh_token = process.env[prefix + 'REFRESH_TOKEN']
  if (!client_id || !client_secret || !refresh_token) throw new OrganizerAuthorizationError('Google Meet organizer is not configured.')
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', cache: 'no-store',
    body: new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: 'refresh_token' }),
  })
  const data = await response.json() as { access_token?: string; expires_in?: number; error?: string }
  if (!response.ok || !data.access_token) {
    if (data.error === 'invalid_grant' || data.error === 'invalid_client') {
      throw new OrganizerAuthorizationError('Google Meet organizer authorization needs attention.')
    }
    throw new Error('Google Meet authorization is temporarily unavailable.')
  }
  cached[organizer] = { token: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 }
  return cached[organizer]!.token
}

async function request(path: string, method: string, body?: unknown, organizer: MeetOrganizer = 'primary') {
  const response = await fetch(base + path, {
    method, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + await accessToken(organizer), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    const failure = await response.json().catch(() => null) as { error?: { status?: string } } | null
    throw new MeetRequestError(response.status, failure?.error?.status)
  }
  return response.status === 204 ? {} : await response.json()
}

export async function createMeetSpace(): Promise<{ name: string; meetingUri: string; organizer: MeetOrganizer }> {
  let organizer: MeetOrganizer = 'primary'
  // Fall back only when primary authorization is unavailable, before creating a space.
  // Do not switch accounts to bypass Google quotas or meeting restrictions.
  try { await accessToken('primary') }
  catch (error) {
    if (!(error instanceof OrganizerAuthorizationError) || !process.env.GOOGLE_MEET_SECONDARY_REFRESH_TOKEN) throw error
    organizer = 'secondary'
    await accessToken(organizer)
  }
  const space = await request('spaces', 'POST', { config: { accessType: 'RESTRICTED' } }, organizer)
  if (space.config?.accessType !== 'RESTRICTED') throw new Error('This Google organizer cannot enable Restricted meeting access.')
  if (!/^spaces\/[a-zA-Z0-9_-]+$/.test(space.name ?? '') || !/^https:\/\/meet\.google\.com\/[a-z-]+$/.test(space.meetingUri ?? '')) {
    throw new Error('Google Meet returned an invalid meeting.')
  }
  return { ...space, organizer }
}

export async function addMeetMember(space: string, email: string, organizer: MeetOrganizer = 'primary'): Promise<string | null> {
  let member
  try { member = await request(space + '/members', 'POST', { email }, organizer) }
  catch (error) {
    // The organizer and existing members already have access. Never remove their membership.
    if (error instanceof MeetRequestError && error.status === 409 && error.code === 'ALREADY_EXISTS') return null
    throw error
  }
  if (!/^spaces\/[a-zA-Z0-9_-]+\/members\/[a-zA-Z0-9_-]+$/.test(member.name ?? '')) throw new Error('Google Meet did not return a member.')
  return member.name
}

export async function endMeetSpace(space: string, organizer: MeetOrganizer = 'primary') {
  const current = await request(space, 'GET', undefined, organizer)
  if (!current.activeConference) return
  try { await request(space + ':endActiveConference', 'POST', {}, organizer) }
  catch (error) {
    // The conference may have ended between the lookup and the request.
    if (error instanceof MeetRequestError && error.status === 400) {
      const latest = await request(space, 'GET', undefined, organizer)
      if (!latest.activeConference) return
    }
    throw error
  }
}

export async function removeMeetMember(name: string, organizer: MeetOrganizer = 'primary') {
  if (!/^spaces\/[a-zA-Z0-9_-]+\/members\/[a-zA-Z0-9_-]+$/.test(name)) throw new Error('Invalid meeting member.')
  await request(name, 'DELETE', undefined, organizer)
}

export async function addMeetMembers(space: string, profiles: { id: string; email: string }[], organizer: MeetOrganizer = 'primary') {
  const members: Record<string, string> = {}
  try {
    for (let i = 0; i < profiles.length; i += 5) {
      const results = await Promise.allSettled(profiles.slice(i, i + 5).map(async profile => {
        const member = await addMeetMember(space, profile.email, organizer)
        if (member) members[profile.id] = member
      }))
      if (results.some(result => result.status === 'rejected')) throw new Error('Could not grant all meeting members access.')
    }
    return members
  } catch (error) {
    await Promise.allSettled(Object.values(members).map(member => removeMeetMember(member, organizer)))
    throw error
  }
}
