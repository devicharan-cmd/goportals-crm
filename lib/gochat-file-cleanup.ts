import { createAdminClient } from '@/lib/supabase/admin'

// Storage objects must be removed through the Storage API. Keep failed work queued.
export async function cleanGoChatFiles(conversationId?: string) {
  const admin = createAdminClient()
  let removed = 0
  for (let batch = 0; batch < 5; batch++) {
    let query = admin.from('chat_file_cleanup_queue').select('path').order('created_at').limit(100)
    if (conversationId) query = query.eq('conversation_id', conversationId)
    const queued = await query
    if (queued.error) throw queued.error
    const paths = (queued.data ?? []).map(row => row.path as string)
    if (!paths.length) break
    const [messages, chats, assets] = await Promise.all([
      admin.from('chat_messages').select('attachment_path').in('attachment_path', paths),
      admin.from('chat_conversations').select('image_path').in('image_path', paths),
      admin.from('chat_file_assets').select('storage_path').in('storage_path', paths)
    ])
    if (messages.error || chats.error || assets.error) throw new Error('File reference lookup failed')
    const used = new Set([
      ...(messages.data ?? []).map(row => row.attachment_path),
      ...(chats.data ?? []).map(row => row.image_path),
      ...(assets.data ?? []).map(row => row.storage_path)
    ])
    const unused = paths.filter(path => !used.has(path))
    if (unused.length) {
      const result = await admin.storage.from('chat-files').remove(unused)
      if (result.error) throw result.error
      removed += unused.length
    }
    const cleared = await admin.from('chat_file_cleanup_queue').delete().in('path', paths)
    if (cleared.error) throw cleared.error
    if (paths.length < 100) break
  }
  return removed
}
