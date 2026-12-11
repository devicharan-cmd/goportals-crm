import { cookies } from 'next/headers'
import { ClientPageSkeleton } from '@/components/clients/ClientPageSkeleton'

export default async function ClientsLoading() {
  const cookieStore = await cookies()
  const initialView = cookieStore.get('gp-client-directory-view')?.value === 'cards' ? 'cards' : 'list'

  return <ClientPageSkeleton initialView={initialView} />
}
