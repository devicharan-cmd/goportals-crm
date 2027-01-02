// Explicit live smoke check. Creates one Google Meet space for the configured organizer.
require('@next/env').loadEnvConfig(process.cwd())

async function main() {
  const { GOOGLE_MEET_CLIENT_ID: client_id, GOOGLE_MEET_CLIENT_SECRET: client_secret,
    GOOGLE_MEET_REFRESH_TOKEN: refresh_token } = process.env
  if (!client_id || !client_secret || !refresh_token) throw new Error('Google Meet configuration is incomplete.')
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', body: new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: 'refresh_token' }),
  })
  const token = await tokenResponse.json()
  if (!tokenResponse.ok || !token.access_token) throw new Error(`OAuth refresh failed (${tokenResponse.status}).`)
  console.log('OAuth refresh succeeded.')
  const headers = { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' }
  const response = await fetch('https://meet.googleapis.com/v2/spaces', {
    method: 'POST', headers, body: JSON.stringify({ config: { accessType: 'RESTRICTED' } }),
  })
  const space = await response.json()
  if (!response.ok) throw new Error(`Meeting creation failed (${response.status}): ${space.error?.status ?? 'unknown'}`)
  if (!/^spaces\/[a-zA-Z0-9_-]+$/.test(space.name ?? '') || !space.meetingUri || space.config?.accessType !== 'RESTRICTED') {
    throw new Error('Google did not return a valid restricted meeting space.')
  }
  console.log('Restricted meeting space created successfully.')
  const read = await fetch(`https://meet.googleapis.com/v2/${space.name}`, { headers })
  if (!read.ok) throw new Error(`Meeting lookup failed (${read.status}).`)
  const current = await read.json()
  console.log('Meeting lookup succeeded.')
  const email = process.env.GOOGLE_MEET_SMOKE_MEMBER_EMAIL
  if (email) {
    const added = await fetch(`https://meet.googleapis.com/v2/${space.name}/members`, {
      method: 'POST', headers, body: JSON.stringify({ email }),
    })
    const member = await added.json()
    if (added.status === 409 && member.error?.status === 'ALREADY_EXISTS') {
      console.log('Organizer already has meeting access. Existing membership was preserved.')
    } else if (!added.ok || !/^spaces\/[a-zA-Z0-9_-]+\/members\/[a-zA-Z0-9_-]+$/.test(member.name ?? '')) {
      throw new Error(`Member creation failed (${added.status}): ${member.error?.status ?? 'unknown'}`)
    } else {
      const removed = await fetch(`https://meet.googleapis.com/v2/${member.name}`, { method: 'DELETE', headers })
      if (!removed.ok) throw new Error(`Member removal failed (${removed.status}).`)
      console.log('Meeting member creation and removal succeeded.')
    }
  }
  if (current.activeConference) {
    const ended = await fetch(`https://meet.googleapis.com/v2/${space.name}:endActiveConference`, { method: 'POST', headers, body: '{}' })
    if (!ended.ok) throw new Error(`Meeting end failed (${ended.status}).`)
    console.log('End-conference request succeeded.')
  } else console.log('Meeting is inactive. No end-conference request needed.')
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
