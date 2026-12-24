'use client'

import { StaffRouteLoading } from '@/components/layout/StaffRouteLoading'
import { ClientPageSkeleton } from '@/components/clients/ClientPageSkeleton'
import { StaffTicketDetailSkeleton } from '@/components/tickets/StaffTicketDetailSkeleton'
import { GoChatPageSkeleton } from '@/components/messages/GoChatSkeleton'
import {
  PortalOverviewSkeleton, PortalTasksSkeleton, PortalTicketsSkeleton,
  PortalTicketFormSkeleton, PortalServicesSkeleton, PortalProfileSkeleton,
} from '@/components/portal/PortalPageSkeleton'

export function SidebarRouteLoading({ destination, isClient }: { destination: string; isClient: boolean }) {
  if (destination === '/messages' || destination === '/portal/messages') return <GoChatPageSkeleton />
  if (!isClient) {
    if (/^\/tickets\/[^/]+\/?$/.test(destination) && destination !== '/tickets/new') return <StaffTicketDetailSkeleton />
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
