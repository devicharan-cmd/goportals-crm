import {
  CalendarDays, Check, CircleDot, Flag, Pencil, Plus,
  Trash2, UserMinus, Zap, X,
} from 'lucide-react'
import { LuForward } from 'react-icons/lu'
import type { ReactNode } from 'react'
import { TASK_STATUS_OPTIONS, TICKET_STATUS_OPTIONS } from '@/lib/constants'

type ActivitySymbol =
  | 'created' | 'forward' | 'moved' | 'returned' | 'completed' | 'cancelled'
  | 'status' | 'edited' | 'date' | 'priority' | 'urgent' | 'removed' | 'unassigned'

const symbols = {
  created: Plus,
  forward: LuForward,
  moved: StatusMoveIcon,
  returned: StatusReturnIcon,
  completed: Check,
  cancelled: X,
  status: CircleDot,
  edited: Pencil,
  date: CalendarDays,
  priority: Flag,
  urgent: Zap,
  removed: Trash2,
  unassigned: UserMinus,
}

function StatusMoveIcon({ size = 13, strokeWidth = 1.8, backward = false }: { size?: number; strokeWidth?: number; backward?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m14 7 5.5 5-5.5 5M19.5 12H10a5.5 5.5 0 0 0-5.5 5.5V19"
        transform={backward ? 'translate(24 0) scale(-1 1)' : undefined} />
    </svg>
  )
}

function StatusReturnIcon(props: { size?: number; strokeWidth?: number }) {
  return <StatusMoveIcon {...props} backward />
}

export function activitySymbol(action: string, next?: string | null, previous?: string | null): ActivitySymbol {
  switch (action) {
    case 'created': return 'created'
    case 'assignee_changed': return next ? 'forward' : 'unassigned'
    case 'workflow_activated': return 'forward'
    case 'internal_change_requested': return 'returned'
    case 'task_deleted': return 'removed'
    case 'due_date_changed': return 'date'
    case 'priority_changed': return 'priority'
    case 'urgent_changed': return 'urgent'
    case 'status_changed':
      if (next === 'completed' || next === 'closed') return 'completed'
      if (next === 'cancelled') return 'cancelled'
      if (next === 'changes_requested' || (previous === 'closed' && next !== 'closed')) return 'returned'
      if (!previous && next) return 'created'
      for (const statuses of [TASK_STATUS_OPTIONS, TICKET_STATUS_OPTIONS]) {
        const from = statuses.findIndex(status => status.value === previous)
        const to = statuses.findIndex(status => status.value === next)
        if (from >= 0 && to >= 0 && from !== to) return to > from ? 'moved' : 'returned'
      }
      return 'status'
    default: return 'edited'
  }
}

export function ActivityItem({ symbol, children }: { symbol: ActivitySymbol; children: ReactNode }) {
  const Icon = symbols[symbol]
  const tone = symbol === 'created' || symbol === 'completed'
    ? 'border-[#dcef9f] bg-[#f1f9d6] text-[#1d4b40]'
    : symbol === 'returned'
      ? 'border-amber-200 bg-amber-50 text-amber-800'
      : symbol === 'cancelled' || symbol === 'removed'
        ? 'border-red-200 bg-red-50 text-red-700'
        : 'border-[#e5e8e0] bg-[#f2f4ee] text-[#47534d]'

  return (
    <li className="relative flex min-w-0 gap-2.5 pb-3 last:pb-0 after:absolute after:bottom-0.5 after:left-[11px] after:top-[26px] after:w-px after:bg-[#d6dad0] last:after:hidden">
      <span aria-hidden="true" className={`relative z-[1] flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${tone}`}>
        <Icon size={13} strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  )
}
