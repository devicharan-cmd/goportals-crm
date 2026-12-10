'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { CreateTasksModal } from '@/components/tickets/CreateTasksModal'
import { createClient } from '@/lib/supabase/client'
import { showErrorToast } from '@/lib/ui-toast'
import type { AssigneeOption } from '@/lib/queries'
import type { Department, Platform, Service, Ticket } from '@/types/database'

/** Staff ticket properties and permitted inline controls. */
export function TicketProperties({
  ticket,
  departments,
  platforms,
  services,
  assignees,
  canMarkUrgent,
  clientAssignee,
  meId,
  hasLinkedTasks,
}: {
  ticket: Ticket & { client?: { id?: string; company_name?: string; contact_name?: string | null } | null }
  departments: Department[]
  platforms: Platform[]
  services: Service[]
  assignees: AssigneeOption[]
  canMarkUrgent: boolean
  clientAssignee?: AssigneeOption
  meId: string
  hasLinkedTasks: boolean
  canChangeStatus: boolean
}) {
  const router = useRouter()
  const isClosed = ticket.status === 'closed'
  const selfDeletingRef = useRef(false)

  // Instant notification and redirect if client deletes this ticket while staff is viewing
  useEffect(() => {
    const markSelfDelete = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string }>).detail
      if (detail?.id === ticket.id) selfDeletingRef.current = true
    }
    const clearSelfDelete = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string }>).detail
      if (detail?.id === ticket.id) selfDeletingRef.current = false
    }
    window.addEventListener('gp:ticket-delete-started', markSelfDelete)
    window.addEventListener('gp:ticket-delete-failed', clearSelfDelete)
    const supabase = createClient()
    const channel = supabase
      .channel(`ticket-live-${ticket.id}`)
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'tickets',
          filter: `id=eq.${ticket.id}`,
        },
        () => {
          if (selfDeletingRef.current) return
          const clientName = ticket.client?.company_name || 'the client'
          showErrorToast(`Ticket deleted by ${clientName}.`)
          router.push('/tickets')
          router.refresh()
        }
      )
      .subscribe()

    return () => {
      window.removeEventListener('gp:ticket-delete-started', markSelfDelete)
      window.removeEventListener('gp:ticket-delete-failed', clearSelfDelete)
      supabase.removeChannel(channel)
    }
  }, [ticket.id, ticket.client?.company_name, router])

  return (
    <div className="space-y-3">
      {isClosed && (
        <p className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
          This ticket is closed.
        </p>
      )}

      {!isClosed && (
        <div className="border-t border-slate-100 pt-3">
          <CreateTasksModal
            ticket={ticket}
            assignees={assignees}
            clientAssignee={clientAssignee}
            meId={meId}
            canMarkUrgent={canMarkUrgent}
            departments={departments}
            platforms={platforms}
            services={services}
            hasLinkedTasks={hasLinkedTasks}
          />
        </div>
      )}
    </div>
  )
}
