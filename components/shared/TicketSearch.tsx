'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Alert, Card } from '@/components/ui/primitives'
import { TicketTable, type TicketListItem } from '@/components/shared/TicketTable'
import { DebouncedSearchInput } from '@/components/shared/DebouncedSearchInput'
import { searchPortalTickets, searchStaffTickets } from '@/app/actions/search'
import { errorMessage } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { getClientProfileImageUrls } from '@/lib/client-profile-image-cache'
import type { TicketStatus } from '@/types/database'

type SearchMode = 'client' | 'staff'
type TicketStatusFilter = TicketStatus | 'open' | 'done' | null
type SearchContextValue = {
  tickets: TicketListItem[]
  query: string
  audience: SearchMode
  status: TicketStatusFilter
  searching: boolean
  error: string
  hasMoreTickets: boolean
  loadingMoreTickets: boolean
  pendingTabStatus: StaffTicketStatus | null
  setQuery: (query: string) => void
  loadMoreTickets: () => void
}

const TicketSearchContext = createContext<SearchContextValue | null>(null)
type TicketPageCursor = { id: string; created_at: string }
type StaffTicketStatus = 'unassigned' | 'assigned' | 'closed'

function isStaffTicketStatus(status: TicketStatusFilter): status is StaffTicketStatus {
  return status === 'unassigned' || status === 'assigned' || status === 'closed'
}

export function TicketSearchProvider({
  initialTickets,
  initialHasMoreTickets = false,
  initialTicketCursor = null,
  audience,
  status,
  clientId = '',
  pocId = '',
  children,
}: {
  initialTickets: TicketListItem[]
  initialHasMoreTickets?: boolean
  initialTicketCursor?: TicketPageCursor | null
  audience: SearchMode
  status: TicketStatusFilter
  clientId?: string
  pocId?: string
  children: React.ReactNode
}) {
  const [query, setQuery] = useState('')
  const [tickets, setTickets] = useState(initialTickets)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const [hasMoreTickets, setHasMoreTickets] = useState(initialHasMoreTickets)
  const [nextTicketCursor, setNextTicketCursor] = useState<TicketPageCursor | null>(initialTicketCursor)
  const [loadingMoreTickets, setLoadingMoreTickets] = useState(false)
  const [pendingTabStatus, setPendingTabStatus] = useState<StaffTicketStatus | null>(null)
  const ticketRequestId = useRef(0)

  useEffect(() => {
    setPendingTabStatus(null)
  }, [status])

  useEffect(() => {
    function onTicketTabLoading(event: Event) {
      const nextStatus = (event as CustomEvent<StaffTicketStatus>).detail
      if (isStaffTicketStatus(nextStatus)) setPendingTabStatus(nextStatus)
    }
    window.addEventListener('gp:ticket-tab-loading', onTicketTabLoading)
    return () => window.removeEventListener('gp:ticket-tab-loading', onTicketTabLoading)
  }, [])

  useEffect(() => {
    let active = true
    const imagePaths = Array.from(new Set(initialTickets.flatMap(ticket => {
      const path = ticket.client?.company_profile_image_path
      return path ? [path] : []
    })))

    if (!imagePaths.length) return () => { active = false }

    // Keep private avatar signing off the server-render critical path.
    void getClientProfileImageUrls(imagePaths)
      .then(signedUrlByPath => {
        if (!active) return
        setTickets(current => current.map(ticket => {
          const path = ticket.client?.company_profile_image_path
          const signedUrl = path ? signedUrlByPath[path] : undefined
          return ticket.client && path
            ? { ...ticket, client: { ...ticket.client, company_profile_image_signed_url: signedUrl ?? null } }
            : ticket
        }))
      })
      .catch(() => {})

    return () => { active = false }
  }, [initialTickets])

  useEffect(() => {
    ticketRequestId.current += 1
    let active = true
    setLoadingMoreTickets(false)
    if (!query) {
      setTickets(initialTickets)
      setHasMoreTickets(initialHasMoreTickets)
      setNextTicketCursor(initialTicketCursor)
      setSearching(false)
      setError('')
      return () => { active = false }
    }

    setSearching(true)
    setError('')
    const request = audience === 'client'
      ? searchPortalTickets(query, status === 'done' ? 'done' : 'open')
          .then(result => ({ ...result, tickets: result.tickets as TicketListItem[] }))
      : isStaffTicketStatus(status)
        ? searchStaffTickets(query, status, null, { clientId, pocId })
        : Promise.reject(new Error('A staff status filter is required'))
    void request
      .then(result => {
        if (!active) return
        setTickets(result.tickets)
        setHasMoreTickets(result.hasMore)
        setNextTicketCursor(result.nextCursor)
      })
      .catch(searchError => {
        if (active) setError(errorMessage(searchError))
      })
      .finally(() => {
        if (active) setSearching(false)
      })

    return () => { active = false }
  }, [audience, clientId, pocId, initialHasMoreTickets, initialTicketCursor, initialTickets, query, status])

  const handleSearch = useCallback((value: string) => setQuery(value), [])
  const loadMoreTickets = useCallback(() => {
    if (loadingMoreTickets || searching || !hasMoreTickets || !nextTicketCursor) return
    const requestId = ticketRequestId.current
    setLoadingMoreTickets(true)
    setError('')
    const request = audience === 'client'
      ? searchPortalTickets(query, status === 'done' ? 'done' : 'open', nextTicketCursor)
      : isStaffTicketStatus(status)
        ? searchStaffTickets(query, status, nextTicketCursor, { clientId, pocId })
        : Promise.reject(new Error('A staff status filter is required'))
    void request
      .then(result => {
        if (ticketRequestId.current !== requestId) return
        setTickets(current => {
          const existingIds = new Set(current.map(ticket => ticket.id))
          return [...current, ...(result.tickets as TicketListItem[]).filter(ticket => !existingIds.has(ticket.id))]
        })
        setHasMoreTickets(result.hasMore)
        setNextTicketCursor(result.nextCursor)
      })
      .catch(loadError => {
        if (ticketRequestId.current === requestId) setError(errorMessage(loadError))
      })
      .finally(() => {
        if (ticketRequestId.current === requestId) setLoadingMoreTickets(false)
      })
  }, [audience, clientId, pocId, hasMoreTickets, loadingMoreTickets, nextTicketCursor, query, searching, status])
  const contextValue: SearchContextValue = {
    tickets, query, audience, status,
    searching, error, hasMoreTickets, loadingMoreTickets, pendingTabStatus, setQuery: handleSearch, loadMoreTickets,
  }

  return <TicketSearchContext.Provider value={contextValue}>{children}</TicketSearchContext.Provider>
}

export function TicketSearchField({ className }: { className?: string }) {
  const search = useTicketSearch()

  return (
    <div className={`relative ${className ?? ''}`}>
      <DebouncedSearchInput
        placeholder="Search subject or TK-1024…"
        className="w-full"
        ariaLabel="Search tickets"
        onSearch={search.setQuery}
      />
      {search.searching && <span className="sr-only" role="status">Searching tickets</span>}
    </div>
  )
}

export function TicketSearchResults() {
  const search = useTicketSearch()
  const changingTab = search.pendingTabStatus !== null && search.pendingTabStatus !== search.status
  return (
    <div className="ticket-search-results space-y-2">
      {search.error && <Alert>{search.error}</Alert>}
      <Card className={`overflow-hidden ${search.tickets.length === 0 ? 'ticket-search-empty-card' : ''}`}>
        {changingTab ? <TicketResultsSkeleton /> : <TicketTable
          tickets={search.tickets}
          hrefBase={search.audience === 'client' ? '/portal/tickets' : '/tickets'}
          showClient={search.audience === 'staff'}
          audience={search.audience}
          empty={{ title: search.queryEmptyTitle, description: search.queryEmptyDescription }}
        />}
        {!changingTab && search.hasMoreTickets && (
          <div className="flex justify-center p-4">
            <Button variant="secondary" loading={search.loadingMoreTickets} onClick={search.loadMoreTickets}>
              Load more tickets
            </Button>
          </div>
        )}
      </Card>
    </div>
  )
}

function TicketResultsSkeleton() {
  return (
    <div role="status" aria-label="Loading tickets" aria-busy="true">
      <span className="sr-only">Loading tickets…</span>
      <div aria-hidden="true" className="hidden overflow-x-auto md:block">
        <div className="min-w-[58rem]">
          <div className="grid grid-cols-[7rem_minmax(0,1fr)_9rem_8rem_8rem_6rem_8rem] items-center gap-3 border-b border-slate-100 px-5 py-3.5">
            {["w-20", "w-24", "w-16", "w-16", "w-16", "w-12", "w-16"].map((width, index) => (
              <TicketResultPlaceholder key={index} className={`h-3 ${width}`} />
            ))}
          </div>
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 7 }, (_, index) => (
              <div key={index} className="grid min-h-[3.5rem] grid-cols-[7rem_minmax(0,1fr)_9rem_8rem_8rem_6rem_8rem] items-center gap-3 px-5 py-3.5">
                <TicketResultPlaceholder className="h-3 w-16" />
                <TicketResultPlaceholder className="h-4 w-4/5 max-w-80" />
                <div className="flex items-center gap-2"><TicketResultPlaceholder className="h-6 w-6 shrink-0 rounded-full" /><TicketResultPlaceholder className="h-3 w-16" /></div>
                <TicketResultPlaceholder className="h-3 w-20" />
                <TicketResultPlaceholder className="h-5 w-20 rounded-full" />
                <TicketResultPlaceholder className="h-5 w-10 rounded-full" />
                <TicketResultPlaceholder className="h-3 w-20" />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="divide-y divide-slate-100 md:hidden">
        {Array.from({ length: 7 }, (_, index) => (
          <div key={index} className="block px-3 py-2.5 sm:px-4 sm:py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <TicketResultPlaceholder className="h-3 w-10 shrink-0" />
                <TicketResultPlaceholder className="h-4 w-3/4" />
              </div>
              <TicketResultPlaceholder className="h-5 w-10 shrink-0 rounded-full" />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:gap-2">
              <TicketResultPlaceholder className="h-5 w-20 rounded-full" />
              <TicketResultPlaceholder className="h-3 w-16" />
              <TicketResultPlaceholder className="h-6 w-20 rounded-full" />
              <TicketResultPlaceholder className="ml-auto h-3 w-16" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function TicketResultPlaceholder({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`dashboard-skeleton-placeholder rounded-md ${className}`} />
}

function useTicketSearch() {
  const value = useContext(TicketSearchContext)
  if (!value) throw new Error('Ticket search components must be rendered inside TicketSearchProvider')
  return {
    ...value,
    queryEmptyTitle: value.query
      ? 'No tickets match this search'
      : value.status === 'done' || value.status === 'closed'
        ? 'No closed tickets'
        : value.status === 'assigned'
        ? 'No assigned tickets'
        : value.status === 'unassigned'
          ? 'No unassigned tickets'
          : 'No open tickets',
    queryEmptyDescription: value.query
      ? 'Try adjusting your search terms or clearing the filter.'
      : value.status === 'done' || value.status === 'closed'
        ? 'Closed tickets will appear here once resolved.'
        : value.audience === 'client'
          ? 'You have no open tickets right now. Raise a new request whenever you need support.'
          : undefined,
  }
}
