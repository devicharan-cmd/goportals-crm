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

  const selectClass = 'task-filter-select h-9 !w-fit !justify-start whitespace-nowrap rounded-xl px-2.5 pr-2 py-1 !text-xs [&>span]:!flex-none sm:max-lg:h-8 sm:max-lg:px-2 sm:max-lg:!text-[11px] max-sm:h-8 max-sm:rounded-xl max-sm:px-1.5 max-sm:!text-[10px]'
  const optionStyles = {
    optionTextClassName: '!w-[calc(100%-10px)] !text-xs !pl-2',
    optionListClassName: 'w-[calc(100%+10px)]',
    searchInputClassName: '!h-8 !text-xs',
    selectedOptionClassName: 'bg-[var(--crm-panel)] text-[var(--crm-ink)]',
    selectedCheckClassName: 'text-[var(--crm-review)]',
  }
  return (
    <div className="ml-auto flex shrink-0 items-center justify-end gap-2">
      <div className="inline-block w-fit shrink-0">
        <SearchableSelect id="ticket-client-filter" filterDropdown className={selectClass} aria-label="Client" searchable compactOptions searchPlaceholder="Search clients..." dropdownMinWidth={190} dropdownMaxHeight={240} value={clientId} onChange={event => setFilter('client', event.target.value)} {...optionStyles}>
          <option value="">All clients</option>
          {clients.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </SearchableSelect>
      </div>
      <div className="inline-block w-fit shrink-0">
        <SearchableSelect id="ticket-poc-filter" filterDropdown className={selectClass} aria-label="Point of contact" searchable compactOptions searchPlaceholder="Search POCs..." dropdownMinWidth={190} dropdownMaxHeight={240} dropdownAlign="right" value={pocId} onChange={event => setFilter('poc', event.target.value)} {...optionStyles}>
          <option value="">All POCs</option>
          {pocs.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </SearchableSelect>
      </div>
    </div>
  )
}
