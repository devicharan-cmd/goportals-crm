import { MdPeople } from 'react-icons/md'
import { Avatar } from '@/components/ui/primitives'
import type { AppRole } from '@/types/database'

export function ChatAvatar({ person, large = false, group = false, list = false }: {
  person: { name: string; avatar: string | null; role?: string }
  large?: boolean
  group?: boolean
  list?: boolean
}) {
  if (group && !person.avatar) {
    return <span role="img" aria-label={`${person.name} group`} className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#e3ece8] text-[var(--crm-review)] ${large ? 'h-20 w-20' : list ? 'h-12 w-12' : 'h-10 w-10'}`}>
      <MdPeople aria-hidden="true" className={large ? 'h-10 w-10' : 'h-5 w-5'} />
    </span>
  }
  return <Avatar name={person.name} src={person.avatar} role={person.role as AppRole | undefined} size={large ? 'lg' : 'md'} className={large ? 'h-20 w-20 text-2xl' : list ? 'h-12 w-12' : 'h-10 w-10'} />
}
