'use client'

import { Upload } from 'tus-js-client'
import { sha256 } from '@noble/hashes/sha2.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { describeGoChatSelection, GOCHAT_FILE_LIMITS, type GoChatUploadMode } from './files'

export type FileProgress = { name: string; phase: 'hashing' | 'uploading' | 'verifying'; percent: number }
const UPLOAD_IDLE_TIMEOUT = 120_000
const VERIFY_TIMEOUT = 330_000 // The verification route allows up to 300 seconds.

async function fingerprint(file: File, signal: AbortSignal, progress: (value: number) => void) {
  const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  if (file.size <= 16 * 1024 * 1024 && globalThis.crypto?.subtle) {
    const data = await file.arrayBuffer()
    signal.throwIfAborted()
    const digest = await crypto.subtle.digest('SHA-256', data)
    progress(100)
    return hex(new Uint8Array(digest))
  }
  const hash = sha256.create()
  const chunk = 4 * 1024 * 1024
  for (let offset = 0; offset < file.size; offset += chunk) {
    signal.throwIfAborted()
    hash.update(new Uint8Array(await file.slice(offset, offset + chunk).arrayBuffer()))
    progress(Math.min(100, Math.round((offset + chunk) / file.size * 100)))
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  return hex(hash.digest())
}

// A small still image represents the video in the conversation. The original stays untouched.
async function videoThumbnail(file: File): Promise<string | null> {
  return new Promise(resolve => {
    const video = document.createElement('video')
    const url = URL.createObjectURL(file)
    let finished = false
    const finish = (value: string | null) => {
      if (finished) return
      finished = true
      window.clearTimeout(timer)
      video.removeAttribute('src'); video.load()
      URL.revokeObjectURL(url)
      resolve(value)
    }
    const timer = window.setTimeout(() => finish(null), 5000)
    video.muted = true
    video.preload = 'auto'
    video.onerror = () => finish(null)
    video.onloadeddata = () => {
      try {
        if (!video.videoWidth || !video.videoHeight) return finish(null)
        const canvas = document.createElement('canvas')
        const scale = Math.min(1, 320 / video.videoWidth, 240 / video.videoHeight)
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
        canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
        const image = canvas.toDataURL('image/jpeg', 0.65)
        finish(image.length <= 65536 ? image : null)
      } catch { finish(null) }
    }
    video.src = url
  })
}

export async function sendGoChatFile(client: SupabaseClient, conversationId: string, profileId: string,
  file: File, mode: GoChatUploadMode, signal: AbortSignal, onProgress: (progress: FileProgress) => void,
  messageId = crypto.randomUUID(), caption = '', uploadedPath?: string,
  onUploaded?: (path: string) => Promise<void>) {
  const info = describeGoChatSelection(file.name, file.type, mode)
  if (!info) throw new Error(mode === 'document' ? 'Choose photos and videos from Photos & videos.' : 'Choose a supported photo or video.')
  if (!info || file.size < 1 || file.size > GOCHAT_FILE_LIMITS[info.kind])
    throw new Error('Unsupported file or size. Images up to 25 MB, videos up to 100 MB, documents up to 2 GB.')
  const report = (phase: FileProgress['phase'], percent: number) => onProgress({ name: file.name, phase, percent })
  report('hashing', 0)
  const [digest, card] = await Promise.all([
    fingerprint(file, signal, percent => report('hashing', percent)),
    info.kind === 'video' ? videoThumbnail(file).then(thumbnail => ({ thumbnail, pageCount: null }))
      : info.type === 'application/pdf' ? import('./pdf-card').then(({ createPdfCard }) => createPdfCard(file, signal))
      : Promise.resolve({ thumbnail: null, pageCount: null }),
  ])
  signal.throwIfAborted()
  const projectUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!)
  if (/^[^.]+\.supabase\.co$/.test(projectUrl.hostname))
    projectUrl.hostname = projectUrl.hostname.replace('.supabase.co', '.storage.supabase.co')
  const endpoint = new URL('/storage/v1/upload/resumable', projectUrl).toString()
  const prefix = `${conversationId}/${profileId}/`
  let path = uploadedPath ?? prefix + crypto.randomUUID()
  if (uploadedPath && (!uploadedPath.startsWith(prefix) || !/^[0-9a-f-]{36}$/i.test(uploadedPath.slice(prefix.length))))
    throw new Error('Invalid saved upload path.')
  if (!uploadedPath) {
  report('uploading', 0)
  let complete: () => void = () => {}
  let fail: (error: Error) => void = () => {}
  let lastSent = 0
  let onBytes: () => void = () => {}
  const upload = new Upload(file, {
    endpoint, chunkSize: 6 * 1024 * 1024, retryDelays: [0, 1000, 3000, 5000, 10000, 20000],
    removeFingerprintOnSuccess: true,
    fingerprint: async () => `gochat:${profileId}:${conversationId}:${messageId}:${digest}`,
    metadata: { bucketName: 'chat-files', objectName: path, contentType: info.type, cacheControl: '3600' },
    onBeforeRequest: async request => {
      const { data, error } = await client.auth.getSession()
      if (error || !data.session) throw new Error('Sign in again to upload files.')
      request.setHeader('authorization', `Bearer ${data.session.access_token}`)
    },
    onProgress: (sent, total) => {
      if (sent > lastSent) { lastSent = sent; onBytes() }
      report('uploading', total ? Math.round(sent / total * 100) : 0)
    },
    onSuccess: () => complete(),
    onError: error => fail(error),
  })
  // Some browsers disable localStorage even when the current file can still be sent.
  const previous = (await upload.findPreviousUploads().catch(() => [])).find(item =>
    item.metadata.objectName?.startsWith(prefix) &&
    /^[0-9a-f-]{36}$/i.test(item.metadata.objectName.slice(prefix.length)) && item.size === file.size)
  if (previous) { path = previous.metadata.objectName; upload.resumeFromPreviousUpload(previous) }
  signal.throwIfAborted()
  await new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>
    const clear = () => { clearTimeout(timer); signal.removeEventListener('abort', cancel) }
    const cancel = () => { clear(); void upload.abort(); reject(new DOMException('Cancelled', 'AbortError')) }
    const arm = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        clear(); void upload.abort()
        reject(new Error('Upload stalled. Please retry this file.'))
      }, UPLOAD_IDLE_TIMEOUT)
    }
    onBytes = arm
    arm()
    signal.addEventListener('abort', cancel, { once: true })
    complete = () => { clear(); resolve() }
    fail = error => { clear(); reject(error) }
    upload.start()
  })
  signal.throwIfAborted()
  await onUploaded?.(path)
  }
  signal.throwIfAborted()
  report('verifying', 100)
  const payload = JSON.stringify({ conversationId, messageId, path, name: file.name, type: info.type, mode,
    size: file.size, sha256: digest, thumbnail: card.thumbnail, pageCount: card.pageCount, caption })
  // The same message ID makes a retry safe if the response was lost.
  for (let attempt = 0; ; attempt++) {
    let response: Response
    const verification = new AbortController()
    const cancelVerification = () => verification.abort()
    const timeout = setTimeout(cancelVerification, VERIFY_TIMEOUT)
    signal.addEventListener('abort', cancelVerification, { once: true })
    if (signal.aborted) verification.abort()
    try {
      response = await fetch('/api/gochat/files/finalize', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, signal: verification.signal,
      })
    } catch (error) {
      if (attempt === 0 && !signal.aborted) continue
      throw error
    } finally {
      clearTimeout(timeout)
      signal.removeEventListener('abort', cancelVerification)
    }
    const result = await response.json().catch(() => ({})) as { error?: string }
    if (response.ok) return
    if (response.status === 503 && attempt === 0) continue
    throw new Error(result.error || 'Could not send the file.')
  }
}
