'use client'

import Link from 'next/link'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Building2, ChevronRight, LayoutGrid, List, Mail, MapPin, Phone, Star, X } from 'lucide-react'
import { searchClients } from '@/app/actions/search'
import { createClient } from '@/lib/supabase/client'
import { DebouncedSearchInput } from '@/components/shared/DebouncedSearchInput'
import { SearchableSelect } from '@/components/shared/SearchableSelect'
import { AccountStatusBadge } from '@/components/ui/badges'
import { Alert, Avatar, CompanyAvatar, EmptyState } from '@/components/ui/primitives'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/primitives'
import { ClientFormModal } from '@/components/clients/ClientFormModal'
import { errorMessage, formatDate } from '@/lib/utils'
import { getClientProfileImageUrls } from '@/lib/client-profile-image-cache'
import type { ClientDirectoryPocOption, ClientDirectoryRow } from '@/lib/queries'

type ClientRow = ClientDirectoryRow
type ClientStatus = '' | 'active' | 'pending' | 'suspended' | 'rejected'
type ClientOpenWorkCount = { tasks: number; tickets: number }
type ClientSearchContextValue = {
  clients: ClientRow[]
  imageUrlByPath: Record<string, string>
  names: Record<string, string>
  avatarUrls: Record<string, string | null>
  pocOptions: ClientDirectoryPocOption[]
  status: ClientStatus
  pocId: string
  openWorkCounts: Record<string, ClientOpenWorkCount>
  error: string
  searching: boolean
  hasMoreClients: boolean
  loadingMoreClients: boolean
  setQuery: (query: string) => void
  setStatus: (status: ClientStatus) => void
  setPocId: (pocId: string) => void
  loadMoreClients: () => void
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
    if (!query && statusFromUrl === status && pocFromUrl === initialPocId) {
      setClients(initialClients)
      setPocOptions(initialPocOptions)
      setImageUrlByPath(initialImageUrlByPath)
      setOpenWorkCounts(initialOpenWorkCounts)
      setHasMoreClients(initialHasMoreClients)
      setNextOffset(initialHasMoreClients ? initialClientOffset : null)
      setSearching(false)
      setError('')
      return () => { active = false }
    }

    setSearching(true)
    setError('')
    void searchClients(query, statusFromUrl, 0, pocFromUrl)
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
  }, [initialClientOffset, initialClients, initialHasMoreClients, initialImageUrlByPath, initialOpenWorkCounts, initialPocId, initialPocOptions, pocFromUrl, query, status, statusFromUrl])

  const loadMoreClients = useCallback(() => {
    if (loadingMoreClients || searching || !hasMoreClients || nextOffset === null) return
    const currentRequestId = requestId.current
    setLoadingMoreClients(true)
    setError('')
    void searchClients(query, statusFromUrl, nextOffset, pocFromUrl)
      .then(result => {
        if (requestId.current !== currentRequestId) return
        setClients(current => {
          const existingIds = new Set(current.map(client => client.id))
          return [...current, ...result.clients.filter(client => !existingIds.has(client.id))]
        })
        setImageUrlByPath(current => ({ ...current, ...result.imageUrlByPath }))
        setPocOptions(result.pocOptions)
        setHasMoreClients(result.hasMore)
        setNextOffset(result.nextOffset)
      })
      .catch(loadError => {
        if (requestId.current === currentRequestId) setError(errorMessage(loadError))
      })
      .finally(() => {
        if (requestId.current === currentRequestId) setLoadingMoreClients(false)
      })
  }, [hasMoreClients, loadingMoreClients, nextOffset, pocFromUrl, query, searching, statusFromUrl])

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
      status: statusFromUrl, pocId: pocFromUrl, hasMoreClients, loadingMoreClients,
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
        className="task-filter-select !h-9 !w-fit !min-w-0 !rounded-xl !px-2.5 !text-xs"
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
        className="task-filter-select !h-9 !w-fit !min-w-0 !rounded-xl !px-2.5 !text-xs"
        aria-label="Filter clients by point of contact"
      >
        <option value="">All POCs</option>
        {pocOptions.map(poc => <option key={poc.id} value={poc.id}>{poc.name}</option>)}
      </SearchableSelect>
    </div>
  )
}

export function ClientSearchResults({ onlyIds }: { onlyIds?: string[] } = {}) {
  const { clients, imageUrlByPath, names, avatarUrls, openWorkCounts, error, searching, hasMoreClients, loadingMoreClients, loadMoreClients } = useClientSearch()
  const displayedClients = onlyIds ? clients.filter(client => onlyIds.includes(client.id)) : clients
  return (
    <>
      {error && <Alert>{error}</Alert>}
      {searching && <span className="sr-only" role="status">Searching clients</span>}
      <div className="border-b border-slate-100 bg-[#fdfdfa] px-4 py-3 sm:px-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Client directory</h2>
            <p className="mt-0.5 text-xs text-slate-500">Brands and their current work overview</p>
          </div>
          <span className="text-xs font-medium text-slate-500">{displayedClients.length} {displayedClients.length === 1 ? 'client' : 'clients'}</span>
        </div>
        <div className="mt-3 hidden grid-cols-[minmax(0,1fr)_minmax(0,520px)] gap-6 border-t border-slate-200/80 pt-3 text-[13px] font-medium leading-[19.5px] tracking-normal text-[#66726c] lg:grid">
          <span>Client</span>
          <div className="grid grid-cols-2 gap-3"><span>Open work</span><span>Client handling team</span></div>
        </div>
      </div>
      {displayedClients.length === 0 ? (
        <div className="client-empty-state flex min-h-[240px] flex-1 items-center justify-center">
          <EmptyState
            icon={<Building2 className="h-6 w-6" />}
            title="No clients found"
            description="Clients added to the portal will appear here with their open work and client handling team."
          />
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {displayedClients.map(client => {
            const team = Array.from(new Set(client.client_handling_team.map(member => member.profile_id)))
            const work = openWorkCounts[client.id]
            const totalOpenWork = work ? work.tasks + work.tickets : null
            const locationParts = [client.address_line, client.city, client.state, client.postal_code, client.country]
              .filter((part): part is string => !!part?.trim())
              .filter((part, index, parts) => !parts.slice(0, index).some(previous => previous.toLowerCase().includes(part.toLowerCase())))
            const location = locationParts.join(', ')
            return (
              <li key={client.id}>
                <Link href={`/clients/${client.id}`} className="group flex flex-col gap-4 p-4 transition-colors hover:bg-slate-50/80 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <CompanyAvatar
                      name={client.company_name}
                      src={client.company_profile_image_path ? imageUrlByPath[client.company_profile_image_path] : null}
                      rounded
                      size="md"
                      className="h-12 w-12 text-base !bg-[#d8edc3] !text-[#1f5630]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="min-w-0 break-words font-semibold text-slate-900 group-hover:text-[#034C68]">{client.company_name}</p>
                        <AccountStatusBadge status={client.status} />
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-500">
                        {client.contact_name && <span className="font-medium text-slate-700">{client.contact_name}</span>}
                        {client.contact_email && <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(client.contact_email.trim())}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 items-center gap-1.5 hover:text-[#034C68]"><Mail className="h-3.5 w-3.5 shrink-0" /><span className="break-all">{client.contact_email}</span></a>}
                        {client.contact_phone && <span className="inline-flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 shrink-0" />{client.contact_phone}</span>}
                        {location && <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 shrink-0" />{location}</span>}
                        {client.gstin && <span>GSTIN {client.gstin}</span>}
                        {!client.contact_name && !client.contact_email && !client.contact_phone && !location && (
                          <span className="italic text-slate-400">No contact details provided</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:w-[440px] lg:flex-none 2xl:w-[520px]">
                    <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{totalOpenWork === null ? '…' : `${totalOpenWork} items`}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {work
                          ? <>{work.tasks} {work.tasks === 1 ? 'task' : 'tasks'} <span aria-hidden="true">·</span> {work.tickets} {work.tickets === 1 ? 'ticket' : 'tickets'}</>
                          : 'Loading work…'}
                      </p>
                    </div>
                    <div className="min-w-0 rounded-xl border border-slate-100 bg-white px-3 py-2.5">
                      {team.length > 0 ? (
                        <ul className="flex flex-wrap gap-1.5">
                          {team.map(id => (
                            <li key={id} className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-slate-50 py-0.5 pl-0.5 pr-2 text-xs text-slate-700 ring-1 ring-inset ring-slate-200">
                              <Avatar name={names[id] ?? 'Unknown teammate'} src={avatarUrls[id]} size="xs" />
                              <span className="break-words">{names[id] ?? 'Unknown teammate'}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1.5 text-xs text-slate-400">No client handling team assigned</p>
                      )}
                    </div>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {hasMoreClients && (
        <div className="flex justify-center border-t border-slate-100 p-4">
          <Button variant="secondary" loading={loadingMoreClients} onClick={loadMoreClients}>
            Load more clients
          </Button>
        </div>
      )}
    </>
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

export function ClientDirectory({ canSwitchView, initialView }: { canSwitchView: boolean; initialView: 'list' | 'cards' }) {
  const { clients, imageUrlByPath, names, avatarUrls, openWorkCounts, error, searching, hasMoreClients, loadingMoreClients, loadMoreClients } = useClientSearch()
  const [view, setView] = useState<'list' | 'cards'>(canSwitchView ? initialView : 'cards')
  const [starred, setStarred] = useState<string[]>([])
  const [starredOnly, setStarredOnly] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    try { setStarred(JSON.parse(localStorage.getItem('gp-starred-clients') ?? '[]')) } catch { setStarred([]) }
  }, [])
  const changeView = (nextView: 'list' | 'cards') => {
    setView(nextView)
    if (canSwitchView) {
      localStorage.setItem('gp-client-directory-view', nextView)
      document.cookie = `gp-client-directory-view=${nextView}; Path=/; Max-Age=31536000; SameSite=Lax`
    }
  }

  const toggleStar = (id: string) => {
    setStarred(current => {
      const next = current.includes(id) ? current.filter(value => value !== id) : [...current, id]
      localStorage.setItem('gp-starred-clients', JSON.stringify(next))
      return next
    })
  }
  const visible = starredOnly ? clients.filter(client => starred.includes(client.id)) : clients
  const selected = clients.find(client => client.id === selectedId)
  const selectedImage = selected?.company_profile_image_path ? imageUrlByPath[selected.company_profile_image_path] : null
  const selectedTeam = selected ? Array.from(new Set(selected.client_handling_team.map(member => member.profile_id))) : []
  const selectedWork = selected ? openWorkCounts[selected.id] : null

  return (
    <div className="client-directory-page flex min-h-full flex-col">
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--crm-border)] bg-[var(--crm-sidebar-bg)] p-3">
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <ClientSearchField />
          {canSwitchView && <div className="task-filter-toggle inline-flex h-9 shrink-0 items-center rounded-[12px] bg-[var(--crm-panel)] p-1 ring-1 ring-inset ring-[var(--crm-border-soft)]" aria-label="Client view">
            <button type="button" onClick={() => changeView('list')} aria-pressed={view === 'list'} aria-label="List view" title="List view" className={`flex h-7 items-center justify-center gap-1.5 rounded-[9px] border border-transparent px-2 text-xs ${view === 'list' ? 'border-[var(--crm-border)] bg-[var(--crm-surface)] text-[var(--crm-ink)] shadow-[0_1px_2px_#15201c1a]' : 'text-[var(--crm-muted)]'}`}><List size={16} /><span>List</span></button>
            <button type="button" onClick={() => changeView('cards')} aria-pressed={view === 'cards'} aria-label="Cards view" title="Cards view" className={`flex h-7 items-center justify-center gap-1.5 rounded-[9px] border border-transparent px-2 text-xs ${view === 'cards' ? 'border-[var(--crm-border)] bg-[var(--crm-surface)] text-[var(--crm-ink)] shadow-[0_1px_2px_#15201c1a]' : 'text-[var(--crm-muted)]'}`}><LayoutGrid size={16} /><span>Cards</span></button>
          </div>}
        </div>
        <div className="ml-auto flex items-center gap-2" role="group" aria-label="Client filters">
          <button type="button" onClick={() => setStarredOnly(false)} aria-pressed={!starredOnly} className={`h-9 rounded-xl border px-3 text-xs font-semibold transition-colors ${!starredOnly ? 'border-[#15201c] bg-[#15201c] text-[#f3f6ef]' : 'border-[#d6dad0] bg-[#fdfdfa] text-[#47534d] hover:border-[#c4c9bd] hover:text-[#15201c]'}`}>All <span className="ml-1 tabular-nums opacity-70">{clients.length}</span></button>
          <button type="button" onClick={() => setStarredOnly(true)} aria-pressed={starredOnly} className={`h-9 rounded-xl border px-3 text-xs font-semibold transition-colors ${starredOnly ? 'border-[#15201c] bg-[#15201c] text-[#f3f6ef]' : 'border-[#d6dad0] bg-[#fdfdfa] text-[#47534d] hover:border-[#c4c9bd] hover:text-[#15201c]'}`}>Starred <span className="ml-1 tabular-nums opacity-70">{clients.filter(client => starred.includes(client.id)).length}</span></button>
          {canSwitchView && <ClientPocFilter />}
          <ClientStatusFilter />
        </div>
        {canSwitchView && <div className="shrink-0"><ClientFormModal canEditInternal /></div>}
      </div>

      {view === 'list' ? <Card className="client-empty-card flex min-h-0 flex-1 flex-col overflow-hidden"><ClientSearchResults onlyIds={starredOnly ? starred : undefined} /></Card> : <>
        {error && <Alert>{error}</Alert>}
        {searching && <span role="status" className="sr-only">Searching clients</span>}
        {visible.length === 0 ? <Card className="flex min-h-[240px] flex-1 items-center justify-center"><EmptyState icon={<Building2 className="h-6 w-6" />} title="No clients found" description={starredOnly ? 'Star a client to see them here.' : 'Clients added to the portal will appear here.'} /></Card> :
          <div className="client-cards-entrance grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {visible.map(client => {
              const image = client.company_profile_image_path ? imageUrlByPath[client.company_profile_image_path] : null
              const isStarred = starred.includes(client.id)
              return <article key={client.id} onClick={canSwitchView ? () => setSelectedId(client.id) : undefined} className={`client-directory-card relative grid min-h-[278px] grid-rows-[64px_1fr_auto_auto] gap-3 rounded-2xl border border-[#e5e8e0] bg-[#fdfdfa] p-[18px] text-[#15201c] shadow-[0_1px_2px_#15201c0d] transition-[border-color,box-shadow] duration-200 hover:border-[#d6dad0] hover:shadow-[0_2px_6px_#15201c12] ${canSwitchView ? 'cursor-pointer' : ''}`}>
                <div className="flex h-16 items-start justify-between">
                  <CompanyAvatar name={client.company_name} src={image} rounded size="lg" className="!h-16 !w-16 !text-xl !bg-[#d8edc3] !text-[#1f5630]" />
                  <button type="button" aria-label={isStarred ? `Unstar ${client.company_name}` : `Star ${client.company_name}`} aria-pressed={isStarred} onClick={event => { event.stopPropagation(); toggleStar(client.id) }} className="-mr-1 -mt-1 grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-[10px] text-[#66726c] transition-colors duration-200 hover:bg-[#f2f4ee] hover:text-[#15201c]">
                    <Star size={19} strokeWidth={1.8} fill={isStarred ? '#f2b33d' : 'none'} color={isStarred ? '#f2b33d' : 'currentColor'} />
                  </button>
                </div>
                {canSwitchView ? <button type="button" onClick={() => setSelectedId(client.id)} className="flex min-w-0 cursor-pointer flex-col items-start text-left">
                  <h2 className="w-full truncate text-sm font-semibold leading-[21px] text-[#15201c]">{client.company_name}</h2>
                  <p className="mt-1 w-full truncate text-[13px] leading-5 text-[#47534d]">{client.contact_name || 'No contact name'}</p>
                  <div className="mt-3"><AccountStatusBadge status={client.status} /></div>
                </button> : <div className="flex min-w-0 flex-col items-start text-left">
                  <h2 className="w-full truncate text-sm font-semibold leading-[21px] text-[#15201c]">{client.company_name}</h2>
                  <p className="mt-1 w-full truncate text-[13px] leading-5 text-[#47534d]">{client.contact_name || 'No contact name'}</p>
                  <div className="mt-3"><AccountStatusBadge status={client.status} /></div>
                </div>}
                <div className="min-h-[26px]" />
                <div className="flex items-center justify-between gap-2 border-t border-dashed border-[#d6dad0] pt-3 text-sm text-[#66726c]">
                  <span className="truncate text-[13px] font-normal leading-[19.5px] text-[#47534d] tabular-nums">{client.status === 'rejected' || client.status === 'pending' ? '' : client.approved_at ? formatDate(client.approved_at) : ''}</span>
                  <div className="flex shrink-0 gap-1.5">
                    {client.contact_email?.trim() && <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(client.contact_email.trim())}`} target="_blank" rel="noopener noreferrer" aria-label={`Email ${client.company_name}`} title={`Email ${client.contact_email.trim()}`} onClick={event => event.stopPropagation()} className="relative z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] border border-[#d6dad0] text-[#47534d] hover:bg-[#f2f4ee]"><Mail size={16} /></a>}
                    {client.contact_phone && <a href={`tel:${client.contact_phone}`} aria-label={`Call ${client.company_name} at ${client.contact_phone}`} title={client.contact_phone} onClick={event => event.stopPropagation()} className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-[#d6dad0] text-[#47534d] hover:bg-[#f2f4ee]"><Phone size={16} /></a>}
                    {canSwitchView && <button type="button" onClick={() => setSelectedId(client.id)} aria-label={`Open ${client.company_name} details`} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] border border-[#d6dad0] text-[#47534d] hover:bg-[#f2f4ee]"><ChevronRight size={16} /></button>}
                  </div>
                </div>
              </article>
            })}
          </div>}
        {hasMoreClients && <div className="flex justify-center p-4"><Button variant="secondary" loading={loadingMoreClients} onClick={loadMoreClients}>Load more clients</Button></div>}
      </>}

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
                <p className="truncate font-semibold text-[#15201c]">{selected.company_name}</p>
                <p className="truncate text-[#47534d]">{selected.contact_name || 'No contact name'}</p>
                <p className="text-[#47534d]">{selected.approved_at ? `Approved ${formatDate(selected.approved_at)}` : 'Client'}{selected.city ? <> <span className="text-[#66726c]">· {selected.city}</span></> : null}</p>
              </div>
              <button type="button" aria-label={starred.includes(selected.id) ? `Unstar ${selected.company_name}` : `Star ${selected.company_name}`} aria-pressed={starred.includes(selected.id)} onClick={() => toggleStar(selected.id)} className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] border border-[#d6dad0] bg-[#fdfdfa] text-[#66726c] hover:bg-[#f2f4ee]">
                <Star size={19} fill={starred.includes(selected.id) ? '#f2b33d' : 'none'} color={starred.includes(selected.id) ? '#f2b33d' : 'currentColor'} />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {selected.contact_email?.trim() && <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(selected.contact_email.trim())}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-2 rounded-[9px] border border-[#d6dad0] bg-[#fdfdfa] px-2 text-xs font-semibold leading-[18px] text-[#15201c] hover:bg-[#f2f4ee]"><Mail size={14} />Email</a>}
              {selected.contact_phone && <a href={`tel:${selected.contact_phone}`} className="inline-flex h-8 items-center gap-2 rounded-[9px] border border-[#d6dad0] bg-[#fdfdfa] px-2 text-xs font-semibold leading-[18px] text-[#15201c] hover:bg-[#f2f4ee]"><Phone size={14} />Call</a>}
            </div>
            <section className="grid gap-[10px]">
              <h3 className="text-[13px] font-[650] leading-[19.5px] text-[#15201c]">Details</h3>
              <div className="grid grid-cols-1 gap-x-[14px] gap-y-3 sm:grid-cols-2">
                <ReadOnlyClientField label="Company" value={selected.company_name} />
                <ReadOnlyClientField label="Contact" value={selected.contact_name} />
                <ReadOnlyClientField label="Email" value={selected.contact_email} />
                <ReadOnlyClientField label="Phone" value={selected.contact_phone} />
                <ReadOnlyClientField label="City" value={selected.city} />
                <ReadOnlyClientField label="Status" value={selected.status[0].toUpperCase() + selected.status.slice(1)} />
                <ReadOnlyClientField label="GSTIN" value={selected.gstin} />
                <ReadOnlyClientField label="Approved" value={selected.approved_at ? formatDate(selected.approved_at) : null} />
                <label className="grid min-w-0 gap-[6px] text-xs font-semibold leading-[18px] text-[#47534d] sm:col-span-2"><span>Address</span><textarea readOnly value={[selected.address_line, selected.city, selected.state, selected.postal_code, selected.country].filter(Boolean).join(', ') || '—'} rows={2} className="form-field min-h-[64px] resize-none cursor-default !rounded-[11px] !border-[#d6dad0] !bg-[#fdfdfa] !px-3 !py-2 !text-[13px] !font-normal !leading-[19.5px] !text-[#15201c] !shadow-none" /></label>
              </div>
            </section>
            <section className="grid gap-[10px]">
              <h3 className="text-[13px] font-[650] leading-[19.5px] text-[#15201c]">Meetings</h3>
              <p className="rounded-xl border border-dashed border-[#d6dad0] px-3 py-3 text-[13px] leading-[19.5px] text-[#66726c]">Meeting history will appear here once available.</p>
            </section>
            <section className="grid gap-[10px]">
              <h3 className="text-[13px] font-[650] leading-[19.5px] text-[#15201c]">Open work</h3>
              <p className="text-[13px] leading-[19.5px] text-[#47534d]">{selectedWork ? `${selectedWork.tasks} tasks · ${selectedWork.tickets} tickets` : 'Loading work…'}</p>
            </section>
            <section className="grid gap-[10px]">
              <h3 className="text-[13px] font-[650] leading-[19.5px] text-[#15201c]">Client handling team</h3>
              <div className="flex flex-wrap gap-2 text-[13px] leading-[19.5px] text-[#66726c]">{selectedTeam.length ? selectedTeam.map(id => <span key={id} className="flex items-center gap-2 rounded-full bg-[#f2f4ee] px-2 py-1 text-[#47534d]"><Avatar name={names[id]} src={avatarUrls[id]} size="xs" />{names[id] || 'Unknown teammate'}</span>) : 'No team assigned'}</div>
            </section>
          </div>
        </>}
      </aside>
      </>}
    </div>
  )
}
