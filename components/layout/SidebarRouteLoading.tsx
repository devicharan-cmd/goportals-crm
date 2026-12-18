'use client'

import { StaffRouteLoading } from '@/components/layout/StaffRouteLoading'
import { ClientPageSkeleton } from '@/components/clients/ClientPageSkeleton'
import {
  PortalOverviewSkeleton, PortalTasksSkeleton, PortalTicketsSkeleton,
  PortalTicketFormSkeleton, PortalServicesSkeleton, PortalProfileSkeleton,
} from '@/components/portal/PortalPageSkeleton'

export function SidebarRouteLoading({ destination, isClient }: { destination: string; isClient: boolean }) {
  if (!isClient) {
    if (destination === '/clients') return <ClientPageSkeleton initialView="list" />
    return <StaffRouteLoading destination={destination} />
  }
  switch (destination) {
    case '/portal': return <PortalOverviewSkeleton />
    case '/portal/tasks': return <PortalTasksSkeleton />
    case '/portal/tickets': return <PortalTicketsSkeleton />
    case '/portal/tickets/new': return <PortalTicketFormSkeleton />
    case '/portal/services': return <PortalServicesSkeleton />
    case '/portal/profile': return <PortalProfileSkeleton />
    default: return <PortalOverviewSkeleton />
  }
}
