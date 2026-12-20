// Staging-only load probe. It creates real messages in the designated conversation.
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { performance } from 'node:perf_hooks'

const env = process.env
const url = new URL(env.GOCHAT_STAGING_URL ?? 'https://invalid.invalid')
if (env.GOCHAT_LOAD_CONFIRM !== 'staging' || url.hostname !== env.GOCHAT_STAGING_HOST ||
    url.hostname === 'invalid.invalid' || !env.GOCHAT_SENDER_TOKEN || !env.GOCHAT_RECIPIENT_TOKEN ||
    !env.GOCHAT_RECIPIENT_ID || !env.GOCHAT_CONVERSATION_ID || !env.GOCHAT_ANON_KEY) {
  throw new Error('Provide explicit staging configuration described in docs/gochat-operations.md.')
}
const count = Number(env.GOCHAT_LOAD_COUNT ?? 20)
const concurrency = Number(env.GOCHAT_LOAD_CONCURRENCY ?? 4)
if (!Number.isInteger(count) || count < 1 || count > 1000 ||
    !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 20) throw new Error('Invalid load limits')

async function client(token) {
  const c = createClient(url.origin, env.GOCHAT_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: 'Bearer ' + token } },
  })
  await c.realtime.setAuth(token)
  return c
}
const sender = await client(env.GOCHAT_SENDER_TOKEN)
const recipient = await client(env.GOCHAT_RECIPIENT_TOKEN)
const observed = new Map()
const waiting = new Map()
const channel = recipient.channel('gochat-staging-load-' + randomUUID()).on('postgres_changes', {
  event: '*', schema: 'public', table: 'chat_events', filter: 'profile_id=eq.' + env.GOCHAT_RECIPIENT_ID,
}, payload => {
  const id = payload.new?.message_id
  if (id) {
    observed.set(id, performance.now())
    waiting.get(id)?.()
  }
})
await new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error('Realtime subscription timed out')), 15000)
  channel.subscribe(status => {
    if (status === 'SUBSCRIBED') { clearTimeout(timeout); resolve() }
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { clearTimeout(timeout); reject(new Error(status)) }
  })
})
const sends = []
const live = []
let failures = 0
let missed = 0
let next = 0
try {
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < count) {
      const n = next++
      const id = randomUUID()
      const start = performance.now()
      const result = await sender.rpc('chat_send_message', {
        p_conversation_id: env.GOCHAT_CONVERSATION_ID, p_body: '[staging load] ' + n,
        p_reply_to: null, p_message_id: id,
      })
      sends.push(performance.now() - start)
      if (result.error) { failures++; continue }
      if (!observed.has(id)) await new Promise(resolve => {
        const timer = setTimeout(() => { waiting.delete(id); resolve() }, 10000)
        waiting.set(id, () => { clearTimeout(timer); waiting.delete(id); resolve() })
      })
      const at = observed.get(id)
      if (at !== undefined) live.push(at - start)
      else missed++
    }
  }))
} finally { await recipient.removeChannel(channel) }
function stats(values) {
  values.sort((a, b) => a - b)
  const percentile = p => values.length ? Math.round(values[Math.ceil(p * values.length) - 1]) : null
  return { samples: values.length, p50_ms: percentile(.5), p95_ms: percentile(.95), p99_ms: percentile(.99) }
}
console.log(JSON.stringify({ count, concurrency, failures, missed_realtime_signals: missed, send: stats(sends), realtime: stats(live) }, null, 2))
if (failures || missed) process.exitCode = 1
