'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { SearchableSelect } from '@/components/shared/SearchableSelect'

export type StaffTicketFilterOption = {
  client_id: string
  client_name: string
  poc_id: string | null
  poc_name: string | null
}

export function StaffTicketFilters({ options, clientId, pocId }: {
  options: StaffTicketFilterOption[]
  clientId: string
  pocId: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const clients = Array.from(new Map(options.map(option => [option.client_id, option.client_name])).entries())
  const pocs = Array.from(new Map(options.filter(option => option.poc_id).map(option => [option.poc_id!, option.poc_name ?? 'Unknown POC'])).entries())

  function setFilter(key: 'client' | 'poc', value: string) {
    const params = new URLSearchParams(searchParams.toString())
    if (value) params.set(key, value)
    else params.delete(key)
    router.push(`${pathname}${params.size ? `?${params}` : ''}`, { scroll: false })
  }

  const selectClass = 'form-field h-9 w-auto min-w-[128px] rounded-xl px-3 py-1 text-xs'
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
      <SearchableSelect id="ticket-client-filter" className={selectClass} aria-label="Client" searchable searchPlaceholder="Search clients..." dropdownMinWidth={190} value={clientId} onChange={event => setFilter('client', event.target.value)}>
        <option value="">All clients</option>
        {clients.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </SearchableSelect>
      <SearchableSelect id="ticket-poc-filter" className={selectClass} aria-label="Point of contact" searchable searchPlaceholder="Search POCs..." dropdownMinWidth={190} value={pocId} onChange={event => setFilter('poc', event.target.value)}>
        <option value="">All POCs</option>
        {pocs.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </SearchableSelect>
    </div>
  )
}
