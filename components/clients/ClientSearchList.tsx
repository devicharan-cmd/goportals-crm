'use client'

import Link from 'next/link'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertTriangle, Building2, ChevronDown, ChevronLeft, ChevronRight, LayoutGrid, List, Mail, MapPin, Phone, Star, X } from 'lucide-react'
import { searchClients } from '@/app/actions/search'
import { createClient } from '@/lib/supabase/client'
import { DebouncedSearchInput } from '@/components/shared/DebouncedSearchInput'
import { SearchableSelect } from '@/components/shared/SearchableSelect'
import { Alert, Avatar, CompanyAvatar, EmptyState } from '@/components/ui/primitives'
import { Card } from '@/components/ui/primitives'
import { AccountStatusBadge } from '@/components/ui/badges'
import { ClientFormModal } from '@/components/clients/ClientFormModal'
import { ReferenceTabStage } from '@/components/layout/ReferenceTabStage'
import { errorMessage, formatDate, ticketCode } from '@/lib/utils'
import { formatMobilePhoneForDisplay, getMobilePhoneDisplayParts } from '@/lib/phone-display'
import { getClientProfileImageUrls } from '@/lib/client-profile-image-cache'
import { useSlidingTabPill } from '@/lib/use-sliding-tab-pill'
import { showErrorToast } from '@/lib/ui-toast'
import type { ClientDirectoryPocOption, ClientDirectoryRow } from '@/lib/queries'

type ClientRow = ClientDirectoryRow
const CLIENT_VIEW_ORDER = ['list', 'cards'] as const
type ClientStatus = '' | 'active' | 'pending' | 'suspended' | 'rejected'
type ClientOpenWorkCount = { tasks: number; tickets: number }
type ClientOpenTicket = { id: string; ticket_number: number }
type ClientOpenTicketResult = { tickets: ClientOpenTicket[]; error: boolean }
type ClientStarAnimation = { clientId: string; added: boolean; token: number }
type ClientSearchContextValue = {
  clients: ClientRow[]
  imageUrlByPath: Record<string, string>
  names: Record<string, string>
  avatarUrls: Record<string, string | null>
  pocOptions: ClientDirectoryPocOption[]
  status: ClientStatus
  pocId: string
  query: string
  openWorkCounts: Record<string, ClientOpenWorkCount>
  error: string
  searching: boolean
  hasMoreClients: boolean
  loadingMoreClients: boolean
  starredOnly: boolean
  setStarredOnly: (value: boolean) => void
  refreshStarredPage: () => void
  setQuery: (query: string) => void
  setStatus: (status: ClientStatus) => void
  setPocId: (pocId: string) => void
  loadMoreClients: () => Promise<boolean>
}

const ClientSearchContext = createContext<ClientSearchContextValue | null>(null)

export function ClientSearchProvider({
  initialClients,
  initialHasMoreClients,
  initialClientOffset,
  initialImageUrlByPath,
  names,
  avatarUrls,
  initialPocOptions,
  initialPocId,
  status,
  openWorkCounts: initialOpenWorkCounts,
  children,
}: {
  initialClients: ClientRow[]
  initialHasMoreClients: boolean
  initialClientOffset: number
  initialImageUrlByPath: Record<string, string>
  names: Record<string, string>
  avatarUrls: Record<string, string | null>
  initialPocOptions: ClientDirectoryPocOption[]
  initialPocId: string
  status: ClientStatus
  openWorkCounts: Record<string, ClientOpenWorkCount>
  children: React.ReactNode
}) {
  const searchParams = useSearchParams()
  const statusParam = searchParams.get('status')
  const statusFromUrl: ClientStatus = statusParam === 'active' || statusParam === 'pending'
    || statusParam === 'suspended' || statusParam === 'rejected' ? statusParam : ''
  const pocParam = searchParams.get('poc') ?? ''
  const pocFromUrl = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pocParam) ? pocParam : ''
  const setUrlFilter = useCallback((key: 'status' | 'poc', value: string) => {
    const params = new URLSearchParams(window.location.search)
    if (value) params.set(key, value)
    else params.delete(key)
    const queryString = params.toString()
    window.history.replaceState(window.history.state, '', queryString ? `${window.location.pathname}?${queryString}` : window.location.pathname)
  }, [])
  const setStatus = useCallback((value: ClientStatus) => setUrlFilter('status', value), [setUrlFilter])
  const setPocId = useCallback((value: string) => setUrlFilter('poc', value), [setUrlFilter])
  const [query, setQuery] = useState('')
  const [starredOnly, setStarredOnly] = useState(false)
  const [starredRevision, setStarredRevision] = useState(0)
  const refreshStarredPage = useCallback(() => setStarredRevision(value => value + 1), [])
  const [clients, setClients] = useState(initialClients)
  const [pocOptions, setPocOptions] = useState(initialPocOptions)
  const [imageUrlByPath, setImageUrlByPath] = useState(initialImageUrlByPath)
  const [openWorkCounts, setOpenWorkCounts] = useState<Record<string, ClientOpenWorkCount>>(initialOpenWorkCounts)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const [hasMoreClients, setHasMoreClients] = useState(initialHasMoreClients)
  const [nextOffset, setNextOffset] = useState<number | null>(initialHasMoreClients ? initialClientOffset : null)
  const [loadingMoreClients, setLoadingMoreClients] = useState(false)
  const requestId = useRef(0)

  const setSearch = useCallback((value: string) => setQuery(value), [])

  useEffect(() => {
    const imagePaths = Array.from(new Set(clients.flatMap(client =>
      client.company_profile_image_path ? [client.company_profile_image_path] : [],
    )))
    if (!imagePaths.length) return
    let active = true
    void getClientProfileImageUrls(imagePaths).then(urls => {
      if (active) setImageUrlByPath(current => ({ ...current, ...urls }))
    })
    return () => { active = false }
  }, [clients])

  useEffect(() => {
    const clientIds = clients.map(client => client.id).filter(id => !openWorkCounts[id])
    if (!clientIds.length) return
    let active = true
    void createClient().rpc('client_open_work_counts_for', { p_client_ids: clientIds })
      .then(({ data, error }) => {
        if (!active || error) return
        const counts = Object.fromEntries((data ?? []).map((row: {
          client_id: string
          open_task_count: number | string
          open_ticket_count: number | string
        }) => [row.client_id, {
          tasks: Number(row.open_task_count),
          tickets: Number(row.open_ticket_count),
        }]))
        setOpenWorkCounts(current => ({ ...current, ...counts }))
      })
    return () => { active = false }
  }, [clients, openWorkCounts])

  useEffect(() => {
    const currentRequestId = ++requestId.current
    let active = true
    setLoadingMoreClients(false)
    if (!starredOnly && !query && statusFromUrl === status && pocFromUrl === initialPocId) {
      setClients(initialClients)
      setPocOptions(initialPocOptions)
      setImageUrlByPath(initialImageUrlByPath)
      setOpenWorkCounts(current => ({ ...current, ...initialOpenWorkCounts }))
      setHasMoreClients(initialHasMoreClients)
      setNextOffset(initialHasMoreClients ? initialClientOffset : null)
      setSearching(false)
      setError('')
      return () => { active = false }
    }

    setSearching(true)
    setError('')
    void searchClients(query, statusFromUrl, 0, pocFromUrl, starredOnly)
      .then(result => {
        if (!active) return
        setClients(result.clients)
        setPocOptions(result.pocOptions)
        setImageUrlByPath(result.imageUrlByPath)
        setHasMoreClients(result.hasMore)
        setNextOffset(result.nextOffset)
      })
      .catch(searchError => {
        if (active) setError(errorMessage(searchError))
      })
      .finally(() => {
        if (active) setSearching(false)
      })

    return () => { active = false }
  }, [initialClientOffset, initialClients, initialHasMoreClients, initialImageUrlByPath, initialOpenWorkCounts, initialPocId, initialPocOptions, pocFromUrl, query, starredOnly, starredRevision, status, statusFromUrl])

  const loadMoreClients = useCallback(async () => {
    if (loadingMoreClients || searching || !hasMoreClients || nextOffset === null) return false
    const currentRequestId = requestId.current
    setLoadingMoreClients(true)
    setError('')
    try {
      const result = await searchClients(query, statusFromUrl, nextOffset, pocFromUrl, starredOnly)
      if (requestId.current !== currentRequestId) return false
      setClients(current => {
        const existingIds = new Set(current.map(client => client.id))
        return [...current, ...result.clients.filter(client => !existingIds.has(client.id))]
      })
      setImageUrlByPath(current => ({ ...current, ...result.imageUrlByPath }))
      setPocOptions(result.pocOptions)
      setHasMoreClients(result.hasMore)
      setNextOffset(result.nextOffset)
      return true
    } catch (loadError) {
      if (requestId.current === currentRequestId) setError(errorMessage(loadError))
      return false
    } finally {
      if (requestId.current === currentRequestId) setLoadingMoreClients(false)
    }
  }, [hasMoreClients, loadingMoreClients, nextOffset, pocFromUrl, query, searching, starredOnly, statusFromUrl])

  const pageTeamMembers = clients.flatMap(client => client.client_handling_team)
  const currentNames = {
    ...names,
    ...Object.fromEntries(pageTeamMembers.map(member => [member.profile_id, member.full_name || member.email || 'Unknown teammate'])),
  }
  const currentAvatarUrls = {
    ...avatarUrls,
    ...Object.fromEntries(pageTeamMembers.map(member => [member.profile_id, member.avatar_url])),
  }

  return (
    <ClientSearchContext.Provider value={{
      clients, imageUrlByPath, names: currentNames, avatarUrls: currentAvatarUrls, pocOptions, openWorkCounts, error, searching,
      status: statusFromUrl, pocId: pocFromUrl, query, hasMoreClients, loadingMoreClients, starredOnly, setStarredOnly, refreshStarredPage,
      setQuery: setSearch, setStatus, setPocId, loadMoreClients,
    }}>
      {children}
    </ClientSearchContext.Provider>
  )
}

export function ClientSearchField() {
  const search = useClientSearch()
  return (
    <DebouncedSearchInput
      placeholder="Search clients…"
      className="min-w-0 flex-1 sm:w-60 sm:flex-none"
      inputClassName="!h-9 !text-xs"
      ariaLabel="Search clients"
      onSearch={search.setQuery}
    />
  )
}

export function ClientStatusFilter() {
  const { status, setStatus } = useClientSearch()

  return (
    <div className="w-fit">
      <SearchableSelect
        filterDropdown
        dropdownMinWidth={176}
        value={status}
        onChange={event => setStatus(event.target.value as ClientStatus)}
        className="task-filter-select !h-9 !w-fit !min-w-0 !rounded-xl !px-2.5 !text-xs !font-semibold !text-[#47534d]"
        selectedOptionClassName="bg-[var(--crm-panel)] text-[var(--crm-ink)]"
        selectedCheckClassName="text-[var(--crm-review)]"
        aria-label="Client status"
      >
        <option value="">All statuses</option>
        <option value="active">Active</option>
        <option value="pending">Pending</option>
        <option value="suspended">Suspended</option>
        <option value="rejected">Rejected</option>
      </SearchableSelect>
    </div>
  )
}

export function ClientPocFilter() {
  const { pocOptions, pocId, setPocId } = useClientSearch()

  return (
    <div className="w-fit">
      <SearchableSelect
        filterDropdown
        dropdownMinWidth={210}
        value={pocId}
        onChange={event => setPocId(event.target.value)}
        className="task-filter-select !h-9 !w-fit !min-w-0 !rounded-xl !px-2.5 !text-xs !font-semibold !text-[#47534d]"
        aria-label="Filter clients by point of contact"
      >
        <option value="">All POCs</option>
        {pocOptions.map(poc => <option key={poc.id} value={poc.id}>{poc.name}</option>)}
      </SearchableSelect>
    </div>
  )
}

function ClientStarIcon({ clientId, isStarred, animation, size, strokeWidth = 2 }: {
  clientId: string
  isStarred: boolean
  animation: ClientStarAnimation | null
  size: number
  strokeWidth?: number
}) {
  const activeAnimation = animation?.clientId === clientId ? animation : null
  const iconAnimationClass = activeAnimation ? activeAnimation.added ? 'client-star-icon--add' : 'client-star-icon--remove' : ''
  return <>
    {activeAnimation?.added && <span key={`ring-${activeAnimation.token}`} aria-hidden="true" className="client-star-ring" />}
    <Star
      key={activeAnimation?.token ?? 'idle'}
      className={`client-star-icon ${iconAnimationClass}`}
      size={size}
      strokeWidth={strokeWidth}
      fill={isStarred ? '#f2b33d' : 'none'}
      color={isStarred ? '#f2b33d' : 'currentColor'}
    />
  </>
}

export function ClientSearchResults({ clients, starred, onToggleStar, starAnimation, disabledStars }: { clients: ClientRow[]; starred: string[]; onToggleStar: (id: string) => void; starAnimation: ClientStarAnimation | null; disabledStars: Set<string> | null }) {
  const { error, searching, imageUrlByPath } = useClientSearch()
  const [openTeamClientId, setOpenTeamClientId] = useState<string | null>(null)
  const teamDropdownRef = useRef<HTMLDivElement>(null)
  const router = useRouter()

  useEffect(() => {
    if (!openTeamClientId) return

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!teamDropdownRef.current?.contains(event.target as Node)) setOpenTeamClientId(null)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenTeamClientId(null)
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [openTeamClientId])

  return (
    <>
      {error && <Alert>{error}</Alert>}
      {searching && <span className="sr-only" role="status">Searching clients</span>}
      {clients.length === 0 ? (
        <div className="client-empty-state flex min-h-[240px] flex-1 items-center justify-center">
          <EmptyState
            icon={<Building2 className="h-6 w-6" />}
            title="No clients found"
            description="Clients added to the portal will appear here."
          />
        </div>
      ) : (
        <div className="client-table-scroll min-w-0 flex-1 overflow-x-auto">
          <table className="client-directory-table client-table-entrance w-full min-w-[1040px] border-collapse text-[13px] leading-[19.5px] text-[#15201c] [&_th+th]:border-l [&_th+th]:border-[#e5e8e0] [&_td+td]:border-l [&_td+td]:border-[#e5e8e0]">
            <thead className="bg-[#fdfdfa] text-left text-[13px] font-medium leading-[19.5px] text-[#66726c]">
              <tr className="border-b border-[#e5e8e0]">
                <th scope="col" className="w-[26%] px-3.5 py-3.5 text-left text-[13px] font-medium leading-[19.5px] text-[#66726c]">Company</th>
                <th scope="col" className="w-[19.5%] px-3.5 py-3.5 text-left text-[13px] font-medium leading-[19.5px] text-[#66726c]">Email</th>
                <th scope="col" className="w-[11%] px-3.5 py-3.5 text-left text-[13px] font-medium leading-[19.5px] text-[#66726c]">Phone</th>
                <th scope="col" className="w-[17%] px-3.5 py-3.5 text-left text-[13px] font-medium leading-[19.5px] text-[#66726c]">Address</th>
                <th scope="col" className="w-[15%] px-3.5 py-3.5 text-left text-[13px] font-medium leading-[19.5px] text-[#66726c]">POC of client</th>
                <th scope="col" className="w-[170px] whitespace-nowrap px-3.5 py-3.5 text-left text-[13px] font-medium leading-[19.5px] text-[#66726c]">Handling team</th>
                <th scope="col" className="w-11 px-3.5 py-3.5 text-center text-[13px] font-medium leading-[19.5px] text-[#66726c]"><span className="sr-only">Starred</span></th>
              </tr>
            </thead>
            <tbody>
              {clients.map((client, index) => {
                const team = Array.from(new Map(client.client_handling_team.map(member => [member.profile_id, member])).values())
                const isStarred = starred.includes(client.id)
                const location = [client.city, client.state, client.country]
                  .filter((part): part is string => !!part?.trim())
                  .filter((part, index, parts) => !parts.slice(0, index).some(previous => previous.toLowerCase() === part.toLowerCase()))
                  .join(', ')
                const primaryPoc = client.client_pocs?.[0]
                const phoneParts = getMobilePhoneDisplayParts(client.contact_phone)
                return (
                  <tr key={client.id} style={{ animationDelay: `calc(var(--client-list-delay, 200ms) + ${index * 35}ms)` }} onClick={() => router.push(`/clients/${client.id}?view=list`)} className="group h-[51px] cursor-pointer border-b border-[#e5e8e0] bg-transparent">
                    <td className="max-w-0 px-3.5 py-[9px]">
                      <Link href={`/clients/${client.id}?view=list`} onClick={event => event.stopPropagation()} className="flex min-w-0 items-center gap-2.5 font-semibold text-[#15201c] hover:text-[#034c68]">
                        <CompanyAvatar name={client.company_name} src={client.company_profile_image_path ? imageUrlByPath[client.company_profile_image_path] : null} size="sm" className="!h-[26px] !w-[26px] !shrink-0 !rounded-[8px] !text-[13px] !bg-[#d8edc3] !text-[#1f5630]" />
                        <span className="min-w-0 truncate" title={client.company_name}>{client.company_name}</span>
                      </Link>
                    </td>
                    <td className="max-w-0 px-3.5 py-[9px]">
                      {client.contact_email?.trim() ? <a onClick={event => event.stopPropagation()} href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(client.contact_email.trim())}`} target="_blank" rel="noopener noreferrer" title={client.contact_email} className="inline-flex max-w-full truncate text-[#47534d] hover:text-[#034c68]"><span className="truncate">{client.contact_email}</span></a> : <span className="text-[#9aa39e]">—</span>}
                    </td>
                    <td className="px-3.5 py-[9px]">
                      {client.contact_phone ? <a onClick={event => event.stopPropagation()} href={`tel:${client.contact_phone}`} title={formatMobilePhoneForDisplay(client.contact_phone)} className="inline-flex items-center whitespace-nowrap text-[#47534d] hover:text-[#034c68]">{phoneParts ? <><span>+{phoneParts.countryCallingCode}</span><span aria-hidden="true" className="invisible">8</span><span>{phoneParts.nationalNumber}</span></> : client.contact_phone}</a> : <span className="text-[#9aa39e]">—</span>}
                    </td>
                    <td className="max-w-0 px-3.5 py-[9px]">
                      {location ? <span className="inline-flex max-w-full text-[#47534d]" title={location}><span className="truncate">{location}</span></span> : <span className="text-[#9aa39e]">—</span>}
                    </td>
                    <td className="max-w-0 px-3.5 py-[9px]">
                      {primaryPoc ? <span className="flex min-w-0 items-center gap-2" title={client.client_pocs.map(poc => poc.full_name).filter(Boolean).join(', ')}>
                        <Avatar name={primaryPoc.full_name || 'Unknown contact'} src={primaryPoc.avatar_url} size="sm" />
                        <span className="truncate text-[#47534d]">{primaryPoc.full_name || 'Unknown contact'}</span>
                        {client.client_pocs.length > 1 && <span className="shrink-0 text-xs text-[#66726c]">+{client.client_pocs.length - 1}</span>}
                      </span> : <span className="text-[#9aa39e]">—</span>}
                    </td>
                    <td className="px-3.5 py-[9px]">
                      {team.length ? <div ref={openTeamClientId === client.id ? teamDropdownRef : null} className="relative" onClick={event => event.stopPropagation()}>
                        <button type="button" aria-expanded={openTeamClientId === client.id} onClick={() => setOpenTeamClientId(current => current === client.id ? null : client.id)} className="inline-flex h-8 max-w-full items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#e5e8e0] bg-[#fdfdfa] px-2.5 text-[12px] font-medium leading-[18px] text-[#47534d] hover:bg-[#f2f4ee]">
                          Team ({team.length}) <ChevronDown size={14} aria-hidden="true" className={`shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none ${openTeamClientId === client.id ? 'rotate-180' : ''}`} />
                        </button>
                        {openTeamClientId === client.id && <div className="filter-dropdown-panel absolute right-0 top-[calc(100%+6px)] z-30 w-max min-w-full max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[#d6dad0] bg-[#fdfdfa] py-1 shadow-[0_8px_24px_#15201c1a]">
                          {team.map(member => <Link key={member.profile_id} href={`/team/${member.profile_id}`} onClick={event => { event.stopPropagation(); setOpenTeamClientId(null) }} className="mx-1.5 flex w-[calc(100%-0.75rem)] min-w-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] leading-[19.5px] text-[#15201c] hover:bg-[#f2f4ee]">
                            <Avatar name={member.full_name || member.email || 'Unknown teammate'} src={member.avatar_url} size="xs" />
                            <span className="truncate whitespace-nowrap">{member.full_name || member.email || 'Unknown teammate'}</span>
                          </Link>)}
                        </div>}
                      </div> : <span className="text-[13px] text-[#9aa39e]">—</span>}
                    </td>
                    <td className="px-3.5 py-[9px]">
                      <button type="button" disabled={!disabledStars || disabledStars.has(client.id)} aria-label={isStarred ? `Unstar ${client.company_name}` : `Star ${client.company_name}`} aria-pressed={isStarred} onClick={event => { event.stopPropagation(); onToggleStar(client.id) }} className="relative mx-auto grid h-8 w-8 place-items-center rounded-[8px] text-[#66726c] transition-colors hover:bg-[#f2f4ee] hover:text-[#15201c]">
                        <ClientStarIcon clientId={client.id} isStarred={isStarred} animation={starAnimation} size={17} strokeWidth={1.8} />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

const CLIENTS_PER_PAGE = 10

function ClientPagination({
  page,
  itemCount,
  hasMore,
  loading,
  onPageChange,
}: {
  page: number
  itemCount: number
  hasMore: boolean
  loading: boolean
  onPageChange: (page: number) => void
}) {
  const pageCount = Math.max(1, Math.ceil(itemCount / CLIENTS_PER_PAGE))
  const canGoBack = page > 0
  const canGoForward = page < pageCount - 1 || hasMore
  const firstItem = itemCount === 0 ? 0 : page * CLIENTS_PER_PAGE + 1
  const lastItem = Math.min((page + 1) * CLIENTS_PER_PAGE, itemCount)

  if (pageCount === 1 && !hasMore) return null

  const buttonClass = 'grid h-[34px] min-w-[34px] place-items-center rounded-[10px] border px-2 text-[13px] font-semibold leading-none transition-colors disabled:cursor-not-allowed disabled:opacity-40'

  return (
    <nav aria-label="Client pages" className="flex items-center justify-end gap-1.5 border-t border-[#e5e8e0] px-4 py-3 sm:px-5">
      <span className="mr-2 text-xs leading-[18px] text-[#66726c] tabular-nums">{firstItem}–{lastItem} of {itemCount}{hasMore ? '+' : ''}</span>
      <button type="button" aria-label="Previous page" disabled={!canGoBack || loading} onClick={() => onPageChange(page - 1)} className={`${buttonClass} border-transparent bg-transparent text-[#47534d] hover:bg-[#f2f4ee]`}>
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      {Array.from({ length: pageCount }, (_, index) => {
        const current = index === page
        return <button key={index} type="button" aria-label={`Page ${index + 1}`} aria-current={current ? 'page' : undefined} disabled={loading} onClick={() => onPageChange(index)} className={`${buttonClass} ${current ? 'border-[#d6dad0] bg-[#fdfdfa] text-[#15201c]' : 'border-transparent bg-transparent text-[#47534d] hover:bg-[#f2f4ee]'}`}>{index + 1}</button>
      })}
      <button type="button" aria-label="Next page" disabled={!canGoForward || loading} onClick={() => onPageChange(page + 1)} className={`${buttonClass} border-transparent bg-transparent text-[#47534d] hover:bg-[#f2f4ee]`}>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </nav>
  )
}

function useClientSearch() {
  const value = useContext(ClientSearchContext)
  if (!value) throw new Error('Client search components must be rendered inside ClientSearchProvider')
  return value
}

function ReadOnlyClientField({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <label className="grid min-w-0 gap-[6px] text-xs font-semibold leading-[18px] text-[#47534d]">
      <span>{label}</span>
      <input readOnly value={value?.trim() || '—'} className="form-field h-[38px] cursor-default !rounded-[11px] !border-[#d6dad0] !bg-[#fdfdfa] !px-3 !py-0 !text-[13px] !font-normal !leading-[19.5px] !text-[#15201c] !shadow-none" />
    </label>
  )
}

function ClientStatusBadge({ status }: { status: string }) {
  return <AccountStatusBadge status={status} />
}

function ClientCardLocation({ client }: { client: ClientRow }) {
  const location = [client.city, client.country].filter(Boolean).join(', ')

  return (
    <span className="flex w-full min-w-0 items-center justify-between gap-2 text-xs leading-[18px] text-[#66726c]">
      <span className="inline-flex min-w-0 items-center gap-1">
        {location && <><MapPin className="h-[13px] w-[13px] shrink-0" aria-hidden="true" /><span className="truncate">{location}</span></>}
      </span>
      <ClientStatusBadge status={client.status} />
    </span>
  )
}

export function ClientDirectory({ canSwitchView, initialView, profileId, initialStarredIds, initialStarsAvailable }: {
  canSwitchView: boolean; initialView: 'list' | 'cards'; profileId: string; initialStarredIds: string[]; initialStarsAvailable: boolean
}) {
  const { clients, imageUrlByPath, names, avatarUrls, openWorkCounts, error, searching, hasMoreClients, loadingMoreClients, loadMoreClients, query, status, pocId, starredOnly, setStarredOnly, refreshStarredPage } = useClientSearch()
  const searchParams = useSearchParams()
  const urlView = searchParams.get('view')
  const [selectedView, setSelectedView] = useState<'list' | 'cards'>(urlView === 'list' || urlView === 'cards' ? urlView : initialView)
  const view: 'list' | 'cards' = canSwitchView ? selectedView : 'cards'
  const { containerRef: viewTabsRef, pill: viewPill } = useSlidingTabPill(view)
  useEffect(() => {
    setSelectedView(urlView === 'list' || urlView === 'cards' ? urlView : initialView)
  }, [urlView, initialView])
  const [starred, setStarred] = useState<string[]>(initialStarredIds)
  const [starsAvailable, setStarsAvailable] = useState(initialStarsAvailable)
  const pendingStars = useRef(new Set<string>())
  const starVersion = useRef(0)
  const [savingStars, setSavingStars] = useState<Set<string>>(new Set())
  const [starAnimation, setStarAnimation] = useState<ClientStarAnimation | null>(null)
  const [starToast, setStarToast] = useState<{ message: string; phase: 'enter' | 'exit' } | null>(null)
  const [page, setPage] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [ticketChangeVersion, setTicketChangeVersion] = useState(0)
  const handledTicketChangeVersion = useRef(0)
  const [selectedOpenTickets, setSelectedOpenTickets] = useState<{
    clientId: string
    tickets: ClientOpenTicket[]
    loading: boolean
    error: boolean
  } | null>(null)
  const openTicketsCache = useRef(new Map<string, ClientOpenTicketResult>())
  const openTicketRequests = useRef(new Map<string, Promise<ClientOpenTicketResult>>())
  const starAnimationTokenRef = useRef(0)
  const starAnimationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const starToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const starToastExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (starAnimationTimerRef.current) clearTimeout(starAnimationTimerRef.current)
    if (starToastTimerRef.current) clearTimeout(starToastTimerRef.current)
    if (starToastExitTimerRef.current) clearTimeout(starToastExitTimerRef.current)
  }, [])

  useEffect(() => { setPage(0) }, [pocId, query, starredOnly, status])

  const refreshStars = useCallback(async () => {
    if (pendingStars.current.size) return
    const version = starVersion.current
    try {
      const { data, error } = await createClient().rpc('staff_client_star_ids')
      if (pendingStars.current.size || version !== starVersion.current) return
      if (error || !Array.isArray(data)) { setStarsAvailable(false); return }
      setStarred(data as string[])
      setStarsAvailable(true)
    } catch { if (version === starVersion.current) setStarsAvailable(false) }
  }, [])
  useEffect(() => {
    if (!initialStarsAvailable) void refreshStars()
    const onFocus = () => { void refreshStars() }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [initialStarsAvailable, refreshStars])
  useEffect(() => {
    if (!canSwitchView || urlView === 'list' || urlView === 'cards') return
    const params = new URLSearchParams(window.location.search)
    params.set('view', initialView)
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params.toString()}`)
  }, [canSwitchView, initialView, urlView])
  const changeView = (nextView: 'list' | 'cards') => {
    if (canSwitchView) {
      setSelectedView(nextView)
      localStorage.setItem('gp-client-directory-view', nextView)
      document.cookie = `gp-client-directory-view=${nextView}; Path=/; Max-Age=31536000; SameSite=Lax`
      const params = new URLSearchParams(window.location.search)
      params.set('view', nextView)
      window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params.toString()}`)
    }
  }

  const toggleStar = async (id: string) => {
    if (!starsAvailable || pendingStars.current.has(id)) return
    const clientName = clients.find(client => client.id === id)?.company_name || 'Client'
    const wasStarred = starred.includes(id)
    starVersion.current += 1
    pendingStars.current.add(id)
    setSavingStars(new Set(pendingStars.current))
    try {
      const supabase = createClient()
      const { data, error } = wasStarred
        ? await supabase.from('staff_client_stars').delete().eq('profile_id', profileId).eq('client_id', id).select('client_id').maybeSingle()
        : await supabase.from('staff_client_stars').insert({ profile_id: profileId, client_id: id }).select('client_id').single()
      if (error || !data) throw error ?? new Error('The change could not be confirmed.')
      setStarred(current => wasStarred ? current.filter(value => value !== id) : [...new Set([...current, id])])
      if (starredOnly) {
        setPage(0)
        refreshStarredPage()
      }
    } catch {
      showErrorToast('Could not confirm the starred change. Check your connection and refresh before retrying.')
      return
    } finally {
      pendingStars.current.delete(id)
      setSavingStars(new Set(pendingStars.current))
      if (!pendingStars.current.size) void refreshStars()
    }
    const animationToken = ++starAnimationTokenRef.current
    setStarAnimation({ clientId: id, added: !wasStarred, token: animationToken })
    if (starAnimationTimerRef.current) clearTimeout(starAnimationTimerRef.current)
    starAnimationTimerRef.current = setTimeout(() => {
      setStarAnimation(current => current?.token === animationToken ? null : current)
    }, 600)

    setStarToast({ message: wasStarred ? `Removed ${clientName} from starred.` : `Starred ${clientName}.`, phase: 'enter' })
    if (starToastTimerRef.current) clearTimeout(starToastTimerRef.current)
    if (starToastExitTimerRef.current) clearTimeout(starToastExitTimerRef.current)
    starToastTimerRef.current = setTimeout(() => {
      setStarToast(current => current ? { ...current, phase: 'exit' } : null)
      starToastExitTimerRef.current = setTimeout(() => setStarToast(null), 300)
    }, 3000)

  }
  const visible = starredOnly ? clients.filter(client => starred.includes(client.id)) : clients
  const visiblePage = visible.slice(page * CLIENTS_PER_PAGE, (page + 1) * CLIENTS_PER_PAGE)
  const changePage = async (nextPage: number) => {
    if (nextPage < 0 || loadingMoreClients || searching) return
    if (nextPage * CLIENTS_PER_PAGE >= visible.length && hasMoreClients) {
      const loaded = await loadMoreClients()
      if (!loaded) return
    }
    setPage(nextPage)
  }
  const selected = clients.find(client => client.id === selectedId)
  const selectedImage = selected?.company_profile_image_path ? imageUrlByPath[selected.company_profile_image_path] : null
  const selectedPocs = selected?.client_pocs ?? []
  const selectedTeam = selected ? Array.from(new Map(selected.client_handling_team.map(member => [member.profile_id, member])).values()) : []
  const selectedWork = selected ? openWorkCounts[selected.id] : null

  const selectedClientId = selected?.id ?? null
  useEffect(() => {
    if (!selectedClientId) return
    let refreshTimer: ReturnType<typeof setTimeout> | null = null
    const onTicketChange = (event: Event) => {
      const changedClientId = (event as CustomEvent<{ clientId?: string | null }>).detail?.clientId
      if (changedClientId && changedClientId !== selectedClientId) return
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => {
        openTicketsCache.current.delete(selectedClientId)
        openTicketRequests.current.delete(selectedClientId)
        setTicketChangeVersion(version => version + 1)
      }, 150)
    }
    window.addEventListener('gp:ticket-count-change', onTicketChange)
    return () => {
      window.removeEventListener('gp:ticket-count-change', onTicketChange)
      if (refreshTimer) clearTimeout(refreshTimer)
    }
  }, [selectedClientId])

  useEffect(() => {
    if (!selectedClientId) return
    const refreshRequested = ticketChangeVersion !== handledTicketChangeVersion.current
    handledTicketChangeVersion.current = ticketChangeVersion
    const cached = openTicketsCache.current.get(selectedClientId)
    if (cached && !refreshRequested) {
      setSelectedOpenTickets({ clientId: selectedClientId, ...cached, loading: false })
      return
    }
    let active = true
    setSelectedOpenTickets(current => current?.clientId === selectedClientId && !current.error
      ? current
      : { clientId: selectedClientId, tickets: [], loading: true, error: false })
    let request = openTicketRequests.current.get(selectedClientId)
    if (!request) {
      request = (async () => {
        try {
          const { data, error } = await createClient()
            .from('tickets')
            .select('id, ticket_number')
            .eq('client_id', selectedClientId)
            .neq('status', 'closed')
            .order('created_at', { ascending: false })
          return {
            tickets: (data ?? []).map(ticket => ({ id: ticket.id, ticket_number: ticket.ticket_number })),
            error: !!error,
          }
        } catch {
          return { tickets: [], error: true }
        }
      })()
      openTicketRequests.current.set(selectedClientId, request)
    }
    void request.then(result => {
        if (!active) return
        if (!result.error) openTicketsCache.current.set(selectedClientId, result)
        setSelectedOpenTickets({
          clientId: selectedClientId,
          ...result,
          loading: false,
        })
      })
      .finally(() => {
        if (openTicketRequests.current.get(selectedClientId) === request) openTicketRequests.current.delete(selectedClientId)
      })

    return () => { active = false }
  }, [selectedClientId, ticketChangeVersion])

  return (
    <div className="client-directory-page flex min-h-full flex-col">
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--crm-border)] bg-[var(--crm-sidebar-bg)] p-3">
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <ClientSearchField />
          <div ref={viewTabsRef} className="client-view-toggle relative inline-flex h-9 shrink-0 items-center gap-0.5 rounded-[12px] border border-[#e5e8e0] bg-[var(--crm-panel)] p-[3px]" role="group" aria-label="Client view">
            {viewPill && <span aria-hidden="true" className="sliding-tab-pill sliding-tab-pill-light" style={{ transform: `translate(${viewPill.x}px, ${viewPill.y}px)`, width: viewPill.width, height: viewPill.height }} />}
            {canSwitchView && <button type="button" data-pill-value="list" onClick={() => changeView('list')} aria-pressed={view === 'list'} aria-label="Table view" title="Table view" className={`relative z-[1] flex h-7 w-auto items-center justify-center gap-[7px] rounded-[9px] border border-transparent px-3 text-[13px] leading-[19.5px] ${view === 'list' ? `text-[#15201c] ${viewPill ? '' : 'bg-[#fdfdfa] shadow-[0_1px_2px_#15201c1a,0_0_0_1px_#d6dad0]'}` : 'bg-transparent text-[#66726c]'}`}><List size={16} /><span>Table</span></button>}
            <button type="button" data-pill-value="cards" onClick={() => changeView('cards')} aria-pressed={view === 'cards'} aria-label="Cards view" title="Cards view" className={`relative z-[1] flex h-7 w-auto items-center justify-center gap-[7px] rounded-[9px] border border-transparent px-3 text-[13px] leading-[19.5px] ${view === 'cards' ? `text-[#15201c] ${viewPill ? '' : 'bg-[#fdfdfa] shadow-[0_1px_2px_#15201c1a,0_0_0_1px_#d6dad0]'}` : 'bg-transparent text-[#66726c]'}`}><LayoutGrid size={16} /><span>Cards</span></button>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2" role="group" aria-label="Client filters">
          <button type="button" onClick={() => setStarredOnly(false)} aria-pressed={!starredOnly} className={`h-9 rounded-xl border px-3 text-xs font-semibold transition-colors ${!starredOnly ? 'border-[#15201c] bg-[#15201c] text-[#f3f6ef]' : 'border-[#d6dad0] bg-[#fdfdfa] text-[#47534d] hover:border-[#c4c9bd] hover:text-[#15201c]'}`}>All <span className="ml-1 tabular-nums opacity-70">{clients.length}</span></button>
          <button type="button" onClick={() => setStarredOnly(true)} aria-pressed={starredOnly} className={`h-9 rounded-xl border px-3 text-xs font-semibold transition-colors ${starredOnly ? 'border-[#15201c] bg-[#15201c] text-[#f3f6ef]' : 'border-[#d6dad0] bg-[#fdfdfa] text-[#47534d] hover:border-[#c4c9bd] hover:text-[#15201c]'}`}>Starred <span className="ml-1 tabular-nums opacity-70">{starred.length}</span></button>
          {canSwitchView && <ClientPocFilter />}
          <ClientStatusFilter />
        </div>
        {canSwitchView && <div className="shrink-0"><ClientFormModal canEditInternal /></div>}
      </div>

      {!starsAvailable && <Alert>Starred clients could not be loaded. <button type="button" className="underline" onClick={() => { void refreshStars() }}>Retry</button></Alert>}
      <ReferenceTabStage active={view} order={CLIENT_VIEW_ORDER} mode="company-view">
      {view === 'list' ? <Card className="client-empty-card !rounded-[14px] flex min-h-0 flex-1 flex-col overflow-hidden"><ClientSearchResults clients={visiblePage} starred={starred} onToggleStar={toggleStar} starAnimation={starAnimation} disabledStars={starsAvailable ? savingStars : null} /><ClientPagination page={page} itemCount={visible.length} hasMore={hasMoreClients} loading={loadingMoreClients || searching} onPageChange={target => { void changePage(target) }} /></Card> : <>
        {error && <Alert>{error}</Alert>}
        {searching && <span role="status" className="sr-only">Searching clients</span>}
        {visible.length === 0 ? <Card className="flex min-h-[240px] flex-1 items-center justify-center"><EmptyState icon={<Building2 className="h-6 w-6" />} title="No clients found" description={starredOnly ? 'Star a client to see them here.' : 'Clients added to the portal will appear here.'} /></Card> :
          <div className="client-cards-entrance grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {visiblePage.map((client, index) => {
              const image = client.company_profile_image_path ? imageUrlByPath[client.company_profile_image_path] : null
              const isStarred = starred.includes(client.id)
              return <article key={client.id} style={{ animationDelay: `calc(var(--client-gallery-delay, 150ms) + ${index * 35}ms)` }} onClick={canSwitchView ? () => setSelectedId(client.id) : undefined} className={`client-directory-card relative grid min-w-0 content-start gap-3.5 rounded-2xl border border-[#e5e8e0] bg-[#fdfdfa] p-[18px] text-[#15201c] shadow-[0_1px_2px_#15201c0d] transition-[border-color,box-shadow] duration-200 hover:border-[#d6dad0] hover:shadow-[0_2px_6px_#15201c12] ${canSwitchView ? 'cursor-pointer' : ''}`}>
                <div className="flex h-14 items-start justify-between">
                  <CompanyAvatar name={client.company_name} src={image} size="md" className="!h-14 !w-14 !rounded-[15px] !text-xl !bg-[#d8edc3] !text-[#1f5630]" />
                  <button type="button" disabled={!starsAvailable || savingStars.has(client.id)} aria-label={isStarred ? `Unstar ${client.company_name}` : `Star ${client.company_name}`} aria-pressed={isStarred} onClick={event => { event.stopPropagation(); void toggleStar(client.id) }} className="relative grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-[10px] text-[#66726c] transition-colors duration-200 hover:bg-[#f2f4ee] hover:text-[#15201c]">
                    <ClientStarIcon clientId={client.id} isStarred={isStarred} animation={starAnimation} size={19} strokeWidth={1.8} />
                  </button>
                </div>
                {canSwitchView ? <button type="button" onClick={() => setSelectedId(client.id)} className="flex min-w-0 cursor-pointer flex-col items-start gap-[3px] text-left">
                  <h2 className="w-full truncate text-sm font-semibold leading-[21px] text-[#15201c]">{client.company_name}</h2>
                  <p className="w-full truncate text-[13px] leading-[19.5px] text-[#47534d]">{client.contact_name || 'No contact name'}</p>
                  <ClientCardLocation client={client} />
                </button> : <div className="flex min-w-0 flex-col items-start gap-[3px] text-left">
                  <h2 className="w-full truncate text-sm font-semibold leading-[21px] text-[#15201c]">{client.company_name}</h2>
                  <p className="w-full truncate text-[13px] leading-[19.5px] text-[#47534d]">{client.contact_name || 'No contact name'}</p>
                  <ClientCardLocation client={client} />
                </div>}
                <div className="flex items-center justify-between gap-2 border-t border-dashed border-[#d6dad0] pt-3 text-sm text-[#66726c]">
                  {client.status !== 'rejected' && client.status !== 'pending' && client.approved_at ? <span className="flex min-w-0 flex-col leading-tight"><span className="text-[11px] text-[#66726c]">Joined on</span><span className="truncate text-[13px] font-normal leading-[19.5px] text-[#47534d] tabular-nums">{formatDate(client.approved_at)}</span></span> : <span />}
                  <div className="flex shrink-0 gap-1.5">
                    {client.contact_email?.trim() && <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(client.contact_email.trim())}`} target="_blank" rel="noopener noreferrer" aria-label={`Email ${client.company_name}`} title={client.contact_email.trim()} onClick={event => event.stopPropagation()} className="relative z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] border border-[#d6dad0] text-[#47534d] hover:bg-[#f2f4ee]"><Mail size={16} /></a>}
                    {client.contact_phone
                      ? <a href={`tel:${client.contact_phone}`} aria-label={`Call ${client.company_name} at ${formatMobilePhoneForDisplay(client.contact_phone)}`} title={formatMobilePhoneForDisplay(client.contact_phone)} onClick={event => event.stopPropagation()} className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-[#d6dad0] text-[#47534d] hover:bg-[#f2f4ee]"><Phone size={16} /></a>
                      : !canSwitchView && <button type="button" disabled aria-label={`Calling ${client.company_name} is unavailable`} title={client.can_view_phone ? 'No phone number available' : "Only the client's point of contact can call"} className="flex h-8 w-8 cursor-not-allowed items-center justify-center rounded-[10px] border border-[#d6dad0] text-[#9aa39e] opacity-60"><Phone size={16} /></button>}
                    {canSwitchView && <button type="button" onClick={() => setSelectedId(client.id)} aria-label={`Open ${client.company_name} details`} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] border border-[#d6dad0] text-[#47534d] hover:bg-[#f2f4ee]"><ChevronRight size={16} /></button>}
                  </div>
                </div>
              </article>
            })}
          </div>}
        <ClientPagination page={page} itemCount={visible.length} hasMore={hasMoreClients} loading={loadingMoreClients || searching} onPageChange={target => { void changePage(target) }} />
      </>}
      </ReferenceTabStage>

      {canSwitchView && <>
      <div className={`notification-drawer-backdrop ${selected ? 'notification-drawer-backdrop-open' : ''}`} aria-hidden="true" />
      <aside className={`notification-drawer max-[520px]:w-[100vw] max-[520px]:rounded-[18px_0_0_18px] ${selected ? 'notification-drawer-open' : ''}`} role="dialog" aria-modal={!!selected} aria-label={selected ? `${selected.company_name} details` : 'Client details'} aria-hidden={!selected}>
        {selected && <>
          <header className="notification-drawer-header flex items-center justify-between">
            <h2 className="!text-[18px] !font-[650] !leading-[27px] !tracking-normal !text-[#15201c]">Client details</h2>
            <button type="button" className="notification-drawer-close" onClick={() => setSelectedId(null)} aria-label="Close client details"><X /></button>
          </header>
          <div className="notification-drawer-list space-y-[22px] !px-[22px] !pb-5 !pt-3 text-[13px] leading-[19.5px] text-[#15201c]">
            <div className="flex items-center gap-4">
              <CompanyAvatar name={selected.company_name} src={selectedImage} rounded size="lg" className="!h-20 !w-20 !shrink-0 !text-2xl !bg-[#d8edc3] !text-[#1f5630]" />
              <div className="min-w-0 flex-1 text-[13px] leading-[19.5px]">
                <p className="truncate text-[15px] font-semibold leading-[22.5px] text-[#15201c]">{selected.company_name}</p>
                <p className="truncate text-[#47534d]">{selected.contact_name || 'No contact name'}</p>
                {(selected.city || selected.country) && <p className="inline-flex items-center gap-1.5 text-[#47534d]"><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{[selected.city, selected.country].filter(Boolean).join(', ')}</p>}
              </div>
              <button type="button" disabled={!starsAvailable || savingStars.has(selected.id)} aria-label={starred.includes(selected.id) ? `Unstar ${selected.company_name}` : `Star ${selected.company_name}`} aria-pressed={starred.includes(selected.id)} onClick={() => { void toggleStar(selected.id) }} className="relative grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] border border-[#d6dad0] bg-[#fdfdfa] text-[#66726c] hover:bg-[#f2f4ee]">
                <ClientStarIcon clientId={selected.id} isStarred={starred.includes(selected.id)} animation={starAnimation} size={19} />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {selected.contact_email?.trim() && <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(selected.contact_email.trim())}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-2 rounded-[9px] border border-[#d6dad0] bg-[#fdfdfa] px-2 text-xs font-semibold leading-[18px] text-[#15201c] hover:bg-[#f2f4ee]"><Mail size={14} />Email</a>}
                {selected.contact_phone && <a href={`tel:${selected.contact_phone}`} title={formatMobilePhoneForDisplay(selected.contact_phone)} className="inline-flex h-8 items-center gap-2 rounded-[9px] border border-[#d6dad0] bg-[#fdfdfa] px-2 text-xs font-semibold leading-[18px] text-[#15201c] hover:bg-[#f2f4ee]"><Phone size={14} />Call</a>}
              </div>
              <ClientStatusBadge status={selected.status} />
            </div>
            <section className="grid gap-[10px]">
              <h3 className="text-[13px] font-[650] leading-[19.5px] text-[#15201c]">Details</h3>
              <div className="grid grid-cols-1 gap-x-[14px] gap-y-3 sm:grid-cols-2">
                <ReadOnlyClientField label="Company" value={selected.company_name} />
                <ReadOnlyClientField label="Contact" value={selected.contact_name} />
                <ReadOnlyClientField label="Email" value={selected.contact_email} />
                <ReadOnlyClientField label="Phone" value={formatMobilePhoneForDisplay(selected.contact_phone)} />
                <ReadOnlyClientField label="Status" value={selected.status[0].toUpperCase() + selected.status.slice(1)} />
                <ReadOnlyClientField label="Joined on" value={formatDate(selected.created_at)} />
                <label className="grid min-w-0 gap-[6px] text-xs font-semibold leading-[18px] text-[#47534d] sm:col-span-2"><span>Address</span><textarea readOnly value={[selected.address_line, selected.city, selected.state, selected.postal_code, selected.country].filter(Boolean).join(', ') || '—'} rows={2} className="form-field min-h-[64px] resize-none cursor-default !rounded-[11px] !border-[#d6dad0] !bg-[#fdfdfa] !px-3 !py-2 !text-[13px] !font-normal !leading-[19.5px] !text-[#15201c] !shadow-none" /></label>
              </div>
            </section>
            <section className="grid gap-[10px]">
              <h3 className="flex items-center gap-2 text-[13px] font-[650] leading-[19.5px] text-[#15201c]">Open work <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#e9ece4] px-1.5 text-[11px] font-semibold tabular-nums text-[#66726c]">{selectedOpenTickets?.clientId === selected.id && !selectedOpenTickets.loading && !selectedOpenTickets.error ? selectedOpenTickets.tickets.length : selectedWork ? selectedWork.tickets : '…'}</span></h3>
              {selectedOpenTickets?.clientId !== selected.id || selectedOpenTickets.loading ? (
                <p className="text-[13px] leading-[19.5px] text-[#66726c]">Loading tickets…</p>
              ) : selectedOpenTickets.error ? (
                <p className="text-[13px] leading-[19.5px] text-[#66726c]">Could not load tickets.</p>
              ) : selectedOpenTickets.tickets.length ? (
                <ul className="flex flex-wrap gap-2">
                  {selectedOpenTickets.tickets.map(ticket => {
                    const code = ticketCode(ticket.ticket_number)
                    return (
                      <li key={ticket.id} className="max-w-full">
                        <Link
                          href={`/tickets/${ticket.id}`}
                          aria-label={`Open ticket ${code}`}
                          className="inline-flex max-w-full items-center whitespace-nowrap rounded-lg border border-[#b8d5df] bg-[#edf6f8] px-3 py-2 font-mono text-[13px] font-semibold leading-[19.5px] text-[#045e80] transition-colors hover:border-[#045e80] hover:bg-[#e1f0f3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#045e80]"
                        >
                          {code}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              ) : <p className="text-[13px] leading-[19.5px] text-[#66726c]">No open tickets.</p>}
            </section>
            <section className="grid gap-[10px]">
              <h3 className="text-[13px] font-[650] leading-[19.5px] text-[#15201c]">Client&apos;s point of contact</h3>
              {selectedPocs.length ? (
                <ul className="grid w-full max-w-[360px] gap-1.5">
                  {selectedPocs.map(poc => {
                    return (
                      <li key={`poc-${poc.profile_id}`}>
                        <Link href={`/team/${poc.profile_id}`} className="flex w-full min-w-0 items-center gap-3 rounded-xl border border-[#e5e8e0] bg-[#fdfdfa] px-[10px] py-[9px] transition-colors hover:bg-[#f7f8f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#045e80]">
                        <Avatar name={poc.full_name || 'Unknown contact'} src={poc.avatar_url} size="sm" />
                        <span className="grid min-w-0 flex-1 leading-[18.9px]">
                          <span className="truncate text-[13px] font-semibold text-[#15201c]">{poc.full_name || 'Unknown contact'}</span>
                          <span className="truncate text-xs leading-[16.2px] text-[#66726c]">{poc.job_title || 'POC'}</span>
                        </span>
                        <ChevronRight size={15} className="shrink-0 text-[#66726c]" aria-hidden="true" />
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              ) : <p className="flex min-h-12 w-full max-w-[360px] items-center rounded-xl border border-[#e5e8e0] bg-[#fdfdfa] px-[10px] text-[13px] leading-[19.5px] text-[#66726c]">No points of contact selected yet.</p>}
            </section>
            <section className="grid gap-[10px]">
              <h3 className="text-[13px] font-[650] leading-[19.5px] text-[#15201c]">Client handling team</h3>
              {selectedTeam.length ? (
                <ul className="grid w-full max-w-[360px] gap-1.5">
                  {selectedTeam.map(member => (
                    <li key={`team-${member.profile_id}`}>
                      <Link href={`/team/${member.profile_id}`} className="flex w-full min-w-0 items-center gap-3 rounded-xl border border-[#e5e8e0] bg-[#fdfdfa] px-[10px] py-[9px] transition-colors hover:bg-[#f7f8f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#045e80]">
                      <Avatar name={member.full_name || member.email || 'Unknown teammate'} src={member.avatar_url} size="sm" />
                      <span className="grid min-w-0 flex-1 leading-[18.9px]">
                        <span className="truncate text-[13px] font-semibold text-[#15201c]">{member.full_name || member.email || 'Unknown teammate'}</span>
                        <span className="truncate text-xs leading-[16.2px] text-[#66726c]">Client handling team</span>
                      </span>
                      <ChevronRight size={15} className="shrink-0 text-[#66726c]" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="flex min-h-12 w-full max-w-[360px] items-center rounded-xl border border-[#e5e8e0] bg-[#fdfdfa] px-[10px] text-[13px] leading-[19.5px] text-[#66726c]">No team assigned</p>}
            </section>
            <section className="grid gap-[10px]">
              <h3 className="text-[13px] font-[650] leading-[19.5px] text-[#15201c]">Meetings</h3>
              <p role="note" className="flex items-center gap-2 rounded-xl border border-dashed border-[#d6dad0] bg-[#fff8e8] px-3 py-3 text-[13px] leading-[19.5px] text-[#7a5b16]"><AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-500" />Warning: The meeting scheduling feature is not implemented yet.</p>
            </section>
          </div>
        </>}
      </aside>
      </>}
      {starToast && <div key={starToast.message} role="status" aria-live="polite" aria-atomic="true" className={`client-star-toast client-star-toast--${starToast.phase}`}>{starToast.message}</div>}
    </div>
  )
}
