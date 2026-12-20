import { requireClient } from '@/lib/auth'
import { MessagesView } from '@/components/messages/MessagesView'

export const metadata = { title: 'GoChat' }

export default async function MessagesPage() {
  const me = await requireClient()
  return <MessagesView me={{ id: me.id, role: me.role, jobTitle: me.job_title }} />
}
