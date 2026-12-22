import { createHash } from 'node:crypto'
import { fileTypeFromBuffer } from 'file-type'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { describeGoChatSelection, GOCHAT_FILE_LIMITS } from '@/lib/gochat/files'

export const runtime = 'nodejs'
export const maxDuration = 300

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const failure = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function POST(request: Request) {
  const client = await createClient()
  const { data: { user }, error: authError } = await client.auth.getUser()
  if (authError || !user) return failure('Sign in to send files.', 401)
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return failure('File verification is not configured.', 503)
  let input: Record<string, unknown>
  try {
    const body = await request.text()
    if (body.length > 70000) return failure('Invalid attachment.', 400)
    input = JSON.parse(body) as Record<string, unknown>
  } catch { return failure('Invalid attachment.', 400) }
  const { conversationId, messageId, path, name, type, size, sha256, thumbnail, mode, pageCount, caption = '' } = input
  if (typeof caption !== 'string' || caption.length > 10000) return failure('Invalid caption.', 400)
  if (typeof conversationId !== 'string' || !uuid.test(conversationId) ||
    typeof messageId !== 'string' || !uuid.test(messageId) || typeof path !== 'string' ||
    typeof name !== 'string' || typeof type !== 'string' || typeof size !== 'number' ||
    !Number.isSafeInteger(size) || typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256) ||
    !path.startsWith(`${conversationId}/${user.id}/`) ||
    !uuid.test(path.slice(`${conversationId}/${user.id}/`.length))) return failure('Invalid attachment.', 400)
  if (mode !== 'media' && mode !== 'document') return failure('Invalid upload selection.', 400)
  const file = describeGoChatSelection(name, type, mode)
  if (!file || size < 1 || size > GOCHAT_FILE_LIMITS[file.kind] ||
    (pageCount != null && (file.type !== 'application/pdf' || typeof pageCount !== 'number' ||
      !Number.isSafeInteger(pageCount) || pageCount < 1 || pageCount > 1000000)) ||
    (thumbnail != null && file.kind !== 'video' && file.type !== 'application/pdf') ||
    (thumbnail != null && (typeof thumbnail !== 'string' || thumbnail.length > 65536 ||
      !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(thumbnail)))) return failure('Unsupported file or size.', 400)
  const access = await client.rpc('chat_can_read', { p_conversation_id: conversationId })
  if (access.error || access.data !== true) return failure('Conversation unavailable.', 403)
  const existing = await client.from('chat_messages').select('id')
    .eq('id', messageId).eq('conversation_id', conversationId).eq('sender_id', user.id).maybeSingle()
  if (existing.data) return NextResponse.json({ id: messageId })
  try {
    const admin = createAdminClient()
    const signed = await admin.storage.from('chat-files').createSignedUrl(path, 300)
    if (signed.error || !signed.data?.signedUrl) return failure('Upload unavailable.', 400)
    const response = await fetch(signed.data.signedUrl, { cache: 'no-store', signal: request.signal })
    if (!response.ok || !response.body) return failure('Upload unavailable.', 400)
    const hash = createHash('sha256')
    const reader = response.body.getReader()
    let count = 0
    const prefix: Uint8Array[] = []
    let prefixSize = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      count += value.byteLength
      if (count > size) { await reader.cancel(); return failure('File size mismatch.', 400) }
      hash.update(value)
      if (prefixSize < 8192) {
        const part = value.slice(0, 8192 - prefixSize)
        prefix.push(part); prefixSize += part.length
      }
    }
    const digest = hash.digest('hex')
    if (count !== size || digest !== sha256) return failure('File verification failed.', 400)
    const header = Buffer.concat(prefix)
    let detected: { mime: string } | undefined
    try { detected = await fileTypeFromBuffer(header) } catch { /* Short text files may have no signature. */ }
    if (!detected && header.length >= 4 &&
      ((header[0] === 0x49 && header[1] === 0x49 && header[2] === 0x2a && header[3] === 0) ||
       (header[0] === 0x4d && header[1] === 0x4d && header[2] === 0 && header[3] === 0x2a)))
      detected = { mime: 'image/tiff' }
    if (header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP' &&
      header.toString('ascii', 12, 16) === 'VP8X' && (header[20] & 2))
      return failure('Animated images are unavailable.', 400)
    if (detected && (detected.mime.startsWith('audio/') || ['image/gif', 'image/apng'].includes(detected.mime)))
      return failure('Audio and GIF files are unavailable.', 400)
    if (file.kind === 'document' && detected && /^(image|video)\//.test(detected.mime))
      return failure('The file extension does not match its contents.', 400)
    if (file.kind !== 'document' && (!detected || !detected.mime.startsWith(file.kind + '/')))
      return failure('The file contents do not match the selected media type.', 400)
    const result = await admin.rpc('chat_register_file_with_caption', {
      p_sender: user.id, p_conversation: conversationId, p_message: messageId, p_path: path,
      p_name: name, p_type: file.type, p_size: size, p_kind: file.kind, p_sha256: digest,
      p_thumbnail: thumbnail ?? null, p_page_count: pageCount ?? null,
      p_caption: caption,
    })
    if (result.error) return failure('Could not send the attachment.', 409)
    if (result.data?.reused) {
      // A failed removal is picked up by the scheduled orphan cleanup.
      await admin.storage.from('chat-files').remove([path])
    }
    return NextResponse.json({ id: result.data.id })
  } catch {
    return failure('File verification is temporarily unavailable. Please retry.', 503)
  }
}
