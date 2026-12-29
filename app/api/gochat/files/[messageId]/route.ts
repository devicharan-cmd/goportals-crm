import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 300

export async function GET(request: Request, { params }: { params: Promise<{ messageId: string }> }) {
  const { messageId } = await params
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(messageId))
    return new NextResponse('File unavailable', { status: 404 })
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return new NextResponse('Sign in required', { status: 401 })
  const { data } = await client.from('chat_messages').select('attachment_path,attachment_name,attachment_size,attachment_type,deleted_at')
    .eq('id', messageId).is('deleted_at', null).maybeSingle()
  if (!data?.attachment_path || !data.attachment_name) return new NextResponse('File unavailable', { status: 404 })
  const signed = await client.storage.from('chat-files').createSignedUrl(data.attachment_path, 60)
  if (signed.error || !signed.data?.signedUrl) return new NextResponse('File unavailable', { status: 404 })
  const format = new URL(request.url).searchParams.get('format')
  if (format === 'stream') {
    const range = request.headers.get('range')
    const match = range?.match(/^bytes=(\d+)-(\d+)$/)
    if (!match || !Number.isSafeInteger(Number(match[1])) || !Number.isSafeInteger(Number(match[2]))
      || Number(match[2]) < Number(match[1]) || Number(match[2]) - Number(match[1]) >= 8 * 1024 * 1024)
      return new NextResponse('Invalid range', { status: 416 })
    let upstream: Response
    try {
      upstream = await fetch(signed.data.signedUrl, {
        headers: { Range: range! }, cache: 'no-store', signal: request.signal,
      })
    } catch { return new NextResponse('File unavailable', { status: 502 }) }
    if (upstream.status !== 200 && upstream.status !== 206)
      return new NextResponse('File unavailable', { status: upstream.status === 416 ? 416 : 502 })
    const upstreamLength = upstream.headers.get('Content-Length')
    const upstreamRange = upstream.headers.get('Content-Range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/)
    if ((upstream.status === 200 && (!upstreamLength || Number(upstreamLength) > 8 * 1024 * 1024
      || Number(data.attachment_size) > 8 * 1024 * 1024))
      || (upstream.status === 206 && (!upstreamRange || upstreamRange[1] !== match[1]
        || upstreamRange[2] !== match[2] || (upstreamLength && Number(upstreamLength) !== Number(match[2]) - Number(match[1]) + 1)))) {
      await upstream.body?.cancel()
      return new NextResponse('Partial download unavailable', { status: 502 })
    }
    const headers = new Headers({
      'Cache-Control': 'private, no-store',
      'Content-Type': data.attachment_type || 'application/octet-stream',
      'X-GoChat-File-Size': String(data.attachment_size ?? ''),
      'X-GoChat-File-Version': data.attachment_path,
    })
    for (const key of ['Content-Length', 'Content-Range', 'ETag', 'Last-Modified', 'Accept-Ranges']) {
      const value = upstream.headers.get(key)
      if (value) headers.set(key, value)
    }
    return new NextResponse(upstream.body, { status: upstream.status, headers })
  }
  if (format === 'view')
    return NextResponse.redirect(signed.data.signedUrl, { status: 303, headers: { 'Cache-Control': 'private, no-store' } })
  // The storage SDK applies encodeURI after serializing download names, which
  // double-encodes percent escapes. Set the original name exactly once here.
  const downloadUrl = new URL(signed.data.signedUrl)
  downloadUrl.searchParams.set('download', data.attachment_name)
  if (format === 'json') {
    const asset = process.env.SUPABASE_SERVICE_ROLE_KEY
      ? await createAdminClient().from('chat_file_assets').select('sha256').eq('storage_path', data.attachment_path).maybeSingle()
      : null
    return NextResponse.json({ url: downloadUrl.toString(), name: data.attachment_name,
      size: data.attachment_size, version: data.attachment_path, sha256: asset?.data?.sha256 ?? null },
      { headers: { 'Cache-Control': 'private, no-store' } })
  }
  return NextResponse.redirect(downloadUrl.toString(), { status: 303, headers: { 'Cache-Control': 'private, no-store' } })
}
