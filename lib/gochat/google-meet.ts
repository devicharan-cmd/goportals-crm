import 'server-only'

const base = 'https://meet.googleapis.com/v2/'
let cached: { token: string; expires: number } | undefined

async function accessToken() {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token
  const client_id = process.env.GOOGLE_MEET_CLIENT_ID
  const client_secret = process.env.GOOGLE_MEET_CLIENT_SECRET
  const refresh_token = process.env.GOOGLE_MEET_REFRESH_TOKEN
  if (!client_id || !client_secret || !refresh_token) throw new Error('Google Meet organizer is not configured.')
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', cache: 'no-store',
    body: new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: 'refresh_token' }),
  })
  const data = await response.json() as { access_token?: string; expires_in?: number }
  if (!response.ok || !data.access_token) throw new Error('Google Meet organizer authorization needs attention.')
  cached = { token: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 }
  return cached.token
}

async function request(path: string, method: string, body?: unknown) {
  const response = await fetch(base + path, {
    method, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + await accessToken(), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) throw new Error('Google Meet could not update meeting access. Check organizer permissions and Workspace settings.')
  return response.status === 204 ? {} : await response.json()
}

export async function createMeetSpace(): Promise<{ name: string; meetingUri: string }> {
  const space = await request('spaces', 'POST', { config: { accessType: 'RESTRICTED' } })
  if (space.config?.accessType !== 'RESTRICTED') throw new Error('This Google organizer cannot enable Restricted meeting access.')
  if (!/^spaces\/[a-zA-Z0-9_-]+$/.test(space.name ?? '') || !/^https:\/\/meet\.google\.com\/[a-z-]+$/.test(space.meetingUri ?? '')) {
    throw new Error('Google Meet returned an invalid meeting.')
  }
  return space
}

export async function addMeetMember(space: string, email: string): Promise<string> {
  const member = await request(space + '/members', 'POST', { email })
  if (!/^spaces\/[a-zA-Z0-9_-]+\/members\/[a-zA-Z0-9_-]+$/.test(member.name ?? '')) throw new Error('Google Meet did not return a member.')
  return member.name
}

export async function endMeetSpace(space: string) {
  await request(space + ':endActiveConference', 'POST', {})
}

export async function removeMeetMember(name: string) {
  if (!/^spaces\/[a-zA-Z0-9_-]+\/members\/[a-zA-Z0-9_-]+$/.test(name)) throw new Error('Invalid meeting member.')
  await request(name, 'DELETE')
}

export async function addMeetMembers(space: string, profiles: { id: string; email: string }[]) {
  const members: Record<string, string> = {}
  try {
    for (let i = 0; i < profiles.length; i += 5) {
      const results = await Promise.allSettled(profiles.slice(i, i + 5).map(async profile => {
        members[profile.id] = await addMeetMember(space, profile.email)
      }))
      if (results.some(result => result.status === 'rejected')) throw new Error('Could not grant all meeting members access.')
    }
    return members
  } catch (error) {
    await Promise.allSettled(Object.values(members).map(removeMeetMember))
    throw error
  }
}
