import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ messageId: string }> }) {
  const { messageId } = await params
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(messageId))
    return new NextResponse('File unavailable', { status: 404 })
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return new NextResponse('Sign in required', { status: 401 })
  const { data } = await client.from('chat_messages').select('attachment_path,attachment_name,deleted_at')
    .eq('id', messageId).is('deleted_at', null).maybeSingle()
  if (!data?.attachment_path || !data.attachment_name) return new NextResponse('File unavailable', { status: 404 })
  const signed = await client.storage.from('chat-files').createSignedUrl(data.attachment_path, 60)
  if (signed.error || !signed.data?.signedUrl) return new NextResponse('File unavailable', { status: 404 })
  if (new URL(request.url).searchParams.get('format') === 'view')
    return NextResponse.redirect(signed.data.signedUrl, { status: 303, headers: { 'Cache-Control': 'private, no-store' } })
  // The storage SDK applies encodeURI after serializing download names, which
  // double-encodes percent escapes. Set the original name exactly once here.
  const downloadUrl = new URL(signed.data.signedUrl)
  downloadUrl.searchParams.set('download', data.attachment_name)
  if (new URL(request.url).searchParams.get('format') === 'json')
    return NextResponse.json({ url: downloadUrl.toString(), name: data.attachment_name }, { headers: { 'Cache-Control': 'private, no-store' } })
  return NextResponse.redirect(downloadUrl.toString(), { status: 303, headers: { 'Cache-Control': 'private, no-store' } })
}
