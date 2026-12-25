'use client'

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import {
  ChevronLeft, ChevronRight, Loader2, User, WifiOff,
} from 'lucide-react'
import {
  LuBriefcase as Briefcase,
  LuBuilding2 as Building2,
  LuChartPie as PieChart,
  LuCircleUserRound as UserCircle,
  LuClipboardList as ClipboardList,
  LuFilePenLine as FileSignature,
  LuFlag as Flag,
  LuLayers as Layers,
  LuLayoutDashboard,
  LuListTodo as ListTodo,
  LuMenu as MenuIcon,
  LuMessageSquare as MessageIcon,
  LuSettings2 as Settings2,
  LuShieldCheck as ShieldCheck,
  LuUserPlus as UserPlus,
  LuUsers as Users,
  LuX as CloseIcon,
} from 'react-icons/lu'
import { IoLogOutOutline as SignOutIcon, IoSettingsOutline as Settings } from 'react-icons/io5'
import { createClient } from '@/lib/supabase/client'
import { useChatEvents } from '@/components/messages/useChatEvents'
import { useGoChatTransport } from '@/components/messages/useGoChatTransport'
import type { GoChatReadState } from '@/lib/gochat/read-state'
import { rafThrottle } from '@/lib/raf-throttle'
import { Logo } from '@/components/layout/Logo'
import { SidebarRouteLoading } from '@/components/layout/SidebarRouteLoading'
import { ReferencePageMotion } from '@/components/layout/ReferencePageMotion'
import { Avatar, CompanyAvatar } from '@/components/ui/primitives'
import { NotificationIcon as SprigNotificationIcon } from '@/components/shared/NotificationIcon'
import { ROLE_LABELS } from '@/lib/constants'
import { cn } from '@/lib/utils'
import { dismissToast, showErrorToast, showSuccessToast, type ToastId } from '@/lib/ui-toast'
import type { AppRole } from '@/types/database'

// These features are not needed to paint the shell or page content. Keep them
// out of the critical shell bundle; the drawer is loaded on demand and the
// assignment alert hydrates immediately after the first paint.
const NotificationDrawer = dynamic(() => import('@/components/shared/NotificationDrawer').then(module => module.NotificationDrawer), { ssr: false })
const TaskAssignmentAlert = dynamic(() => import('@/components/shared/TaskAssignmentAlert').then(module => module.TaskAssignmentAlert), { ssr: false })

type NavItem = { href: string; label: string; icon: React.ElementType; roles?: AppRole[]; badge?: 'urgent' | 'approvals' | 'messages' }
type NavGroup = { label?: string; items: NavItem[] }

type RealtimeWorkChange = {
  eventType?: 'INSERT' | 'UPDATE' | 'DELETE'
  eventKey?: string
  id?: string
  clientId?: string | null
  ticketId?: string | null
  previousStatus?: string | null
  nextStatus?: string | null
  previousUrgent?: boolean
  nextUrgent?: boolean
  previousUnassigned?: boolean
  nextUnassigned?: boolean
  taskGroupId?: string | null
}
type RealtimeEvent = {
  kind: 'tasks' | 'task_activity' | 'task_schedules' | 'ticket_activity' | 'tickets' | 'notifications' | 'clients'
  changedClientId?: string
  clientAssignment?: boolean
  workChange?: RealtimeWorkChange
}

const STAFF_NAV: NavGroup[] = [
  {
    items: [
      { href: '/dashboard',     label: 'Dashboard',   icon: LuLayoutDashboard },
      { href: '/tickets',       label: 'Tickets',     icon: ClipboardList },
      { href: '/tasks',         label: 'Tasks',       icon: ListTodo },
      { href: '/messages',      label: 'GoChat',      icon: MessageIcon, badge: 'messages' },
      { href: '/urgent',        label: 'Urgent pool', icon: Flag, badge: 'urgent' },
      { href: '/clients',       label: 'Clients',     icon: Building2, roles: ['super_admin', 'manager', 'team_lead', 'employee'] },
      { href: '/team',          label: 'Team',        icon: Users, roles: ['super_admin', 'manager', 'team_lead'] },
      { href: '/reports',       label: 'Reports',     icon: PieChart, roles: ['super_admin', 'manager'] },
      { href: '/settings',      label: 'Settings',    icon: Settings },
    ],
  },
  {
    label: 'Manager',
    items: [
      { href: '/admin/approvals', label: 'Approvals',  icon: ShieldCheck, roles: ['super_admin'], badge: 'approvals' },
      { href: '/admin/users',     label: 'Users & invites', icon: UserPlus, roles: ['super_admin', 'manager', 'team_lead'] },
      { href: '/admin/settings',  label: 'Platforms & services', icon: Settings2, roles: ['super_admin'] },
      { href: '/admin/agreement', label: 'Agreement',  icon: FileSignature, roles: ['super_admin'] },
    ],
  },
]

const CLIENT_NAV: NavGroup[] = [
  {
    items: [
      { href: '/portal',             label: 'Overview',    icon: LuLayoutDashboard },
      { href: '/portal/tasks',       label: 'Tasks',       icon: ListTodo },
      { href: '/portal/messages',    label: 'GoChat',      icon: MessageIcon, badge: 'messages' },
      { href: '/portal/tickets',     label: 'My tickets', icon: ClipboardList },
      { href: '/portal/tickets/new', label: 'New ticket', icon: Briefcase },
      { href: '/portal/services',    label: 'My services', icon: Layers },
      { href: '/portal/profile',     label: 'Company profile', icon: UserCircle },
    ],
  },
]

const COLLAPSE_KEY = 'gp.sidebar.collapsed'

// Spring's shared card entrance uses 60 ms between cards. Reports and
// Settings specify their own stagger in the reference.
const STAFF_PAGE_STAGGERS: Record<string, number | undefined> = {
  '/urgent': 60,
  '/team': 60,
  '/reports': 80,
  '/settings': 70,
  '/admin/approvals': 60,
  '/admin/users': 60,
  '/admin/settings': 70,
  '/admin/agreement': 70,
}

export type ShellUser = { id?: string; name: string; email: string; role: AppRole; jobTitle: string | null; avatarUrl?: string | null }
export type ShellCounts = { notifications: number; urgent?: number; approvals?: number }

export function AppShell({
  user, counts, companyName, companyProfileImageUrl, children,
}: { user: ShellUser; counts: ShellCounts; companyName?: string; companyProfileImageUrl?: string | null; children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)          // mobile drawer
  const [drawerMounted, setDrawerMounted] = useState(false)
  const [drawerVisible, setDrawerVisible] = useState(false)
  const [collapsed, setCollapsed] = useState(false) // desktop: icons-only sidebar
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState(false)
  const [notificationDrawerOpen, setNotificationDrawerOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [liveCounts, setLiveCounts] = useState(counts)
  const [unreadChats, setUnreadChats] = useState(0)
  const pendingChatReads = useRef(new Set<string>())
  const unreadRequest = useRef(0)
  const chatClient = useMemo(() => createClient(), [])
  const reconcileChat = useGoChatTransport(chatClient, user.id)
  const refreshUnreadChats = useCallback(() => {
    const request = ++unreadRequest.current
    void chatClient.rpc('chat_unread_count').then(({ data, error }) => {
      if (!error && request === unreadRequest.current && !pendingChatReads.current.size) setUnreadChats(Number(data ?? 0))
    })
  }, [chatClient])
  useEffect(() => {
    refreshUnreadChats()
    const onRead = (event: Event) => {
      const { conversationId, phase } = (event as CustomEvent<GoChatReadState>).detail
      if (phase === 'pending') {
        if (pendingChatReads.current.has(conversationId)) return
        pendingChatReads.current.add(conversationId)
        ++unreadRequest.current
        setUnreadChats(count => Math.max(0, count - 1))
      } else {
        pendingChatReads.current.delete(conversationId)
        refreshUnreadChats()
      }
    }
    window.addEventListener('gochat-read-state', onRead)
    return () => window.removeEventListener('gochat-read-state', onRead)
  }, [refreshUnreadChats])
  useChatEvents(chatClient, user.id, event => {
    if (event.event_kind === 'message' || event.event_kind === 'membership') void reconcileChat()
    if (event.event_kind !== 'typing' && event.event_kind !== 'receipts') refreshUnreadChats()
  }, () => { refreshUnreadChats(); void reconcileChat() })
  const [isOffline, setIsOffline] = useState(false)
  const [networkRevision, setNetworkRevision] = useState(0)
  const [navigation, setNavigation] = useState<{ from: string; to: string } | null>(null)
  const [isNavigating, startNavigation] = useTransition()
  const realtimeUnavailableRef = useRef(false)
  const realtimeConnectedRef = useRef(false)
  const realtimeRecoveryPendingRef = useRef(false)
  const realtimeToastIdRef = useRef<ToastId>()
  const isClient = user.role === 'client'
  const [liveAvatarUrl, setLiveAvatarUrl] = useState<string | null>(isClient ? null : user.avatarUrl ?? null)
  const mobileDrawerRef = useRef<HTMLDivElement>(null)
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const pathnameRef = useRef(pathname)
  pathnameRef.current = pathname
  const displayPathname = navigation?.from === pathname ? navigation.to : pathname
  const isStaffTicketDetail = /^\/tickets\/[^/]+\/?$/.test(pathname) && pathname !== '/tickets/new'
  const pageStagger = STAFF_PAGE_STAGGERS[pathname] ?? (isStaffTicketDetail ? 60 : undefined)
  useEffect(() => {
    if (isClient) return
    function navigateToTicket(event: Event) {
      const href = (event as CustomEvent<string>).detail
      if (typeof href !== 'string') return
      const url = new URL(href, window.location.origin)
      if (url.origin !== window.location.origin || !/^\/tickets\/[^/]+\/?$/.test(url.pathname)
        || url.pathname === '/tickets/new' || url.pathname === pathname) return
      event.preventDefault()
      setNavigation({ from: pathname, to: url.pathname })
      startNavigation(() => router.push(`${url.pathname}${url.search}${url.hash}`))
    }
    window.addEventListener('gp:staff-ticket-navigate', navigateToTicket)
    return () => window.removeEventListener('gp:staff-ticket-navigate', navigateToTicket)
  }, [isClient, pathname, router, startNavigation])

  useLayoutEffect(() => {
    if (navigation && (!isNavigating || pathname !== navigation.from)) setNavigation(null)
  }, [isNavigating, navigation, pathname])

  useEffect(() => {
    const onHistoryNavigation = () => {
      setNavigation(null)
    }
    window.addEventListener('popstate', onHistoryNavigation)
    return () => window.removeEventListener('popstate', onHistoryNavigation)
  }, [])

  // Move focus out of the drawer before it becomes aria-hidden. Without this,
  // Chromium reports a warning every time the drawer closes while a nav link
  // still owns focus. This does not change the drawer's visual behavior.
  const closeMobileDrawer = () => {
    const active = document.activeElement
    if (active instanceof HTMLElement && mobileDrawerRef.current?.contains(active)) active.blur()
    setOpen(false)
  }

  useEffect(() => {
    if (open) {
      setDrawerMounted(true)
      const frame = window.requestAnimationFrame(() => setDrawerVisible(true))
      return () => window.cancelAnimationFrame(frame)
    }

    setDrawerVisible(false)
    const timeout = window.setTimeout(() => setDrawerMounted(false), 450)
    return () => window.clearTimeout(timeout)
  }, [open])

  useLayoutEffect(() => {
    const syncActivePill = () => {
      document.querySelectorAll<HTMLElement>('.sidebar-nav-scroll').forEach(nav => {
        if (!nav.getClientRects().length) return
        const active = nav.querySelector<HTMLElement>('.sidebar-nav-item-active')
        const pill = nav.querySelector<HTMLElement>('.sidebar-nav-active-pill')
        if (!active || !pill) return
        const navBox = nav.getBoundingClientRect()
        const activeBox = active.getBoundingClientRect()
        const firstPosition = pill.dataset.positioned !== 'true'
        const y = activeBox.top - navBox.top + nav.scrollTop
        pill.style.height = `${activeBox.height}px`
        if (firstPosition) {
          pill.classList.remove('is-ready')
          pill.style.transform = `translateY(${y}px)`
          pill.dataset.positioned = 'true'
          pill.dataset.targetY = `${y}`
          const mobile = mobileDrawerRef.current?.contains(nav)
          if (mobile) {
            const top = activeBox.top - navBox.top + nav.scrollTop
            const bottom = top + activeBox.height
            if (top < nav.scrollTop) nav.scrollTop = top
            else if (bottom > nav.scrollTop + nav.clientHeight) nav.scrollTop = bottom - nav.clientHeight
          }
          if (mobile || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            pill.style.opacity = '1'
            pill.classList.add('is-ready')
          } else {
            pill.classList.add('is-entering')
            pill.addEventListener('animationend', () => {
              pill.style.opacity = '1'
              pill.classList.remove('is-entering')
              pill.classList.add('is-ready')
            }, { once: true })
          }
        } else {
          if (pill.classList.contains('is-entering') && pill.dataset.targetY === `${y}`) return
          pill.classList.remove('is-entering')
          pill.classList.add('is-ready')
          pill.dataset.targetY = `${y}`
          pill.style.transform = `translateY(${y}px)`
          pill.style.opacity = '1'
        }
      })
    }
    syncActivePill()
    const scheduleActivePill = rafThrottle(syncActivePill)
    window.addEventListener('resize', scheduleActivePill)
    return () => {
      scheduleActivePill.cancel()
      window.removeEventListener('resize', scheduleActivePill)
    }
  }, [displayPathname, collapsed, isClient, open, drawerMounted])

  useEffect(() => {
    if (!isClient) setLiveAvatarUrl(user.avatarUrl ?? null)
  }, [isClient, user.avatarUrl])

  useEffect(() => {
    const handleOffline = () => {
      const wasConnected = realtimeConnectedRef.current
      setIsOffline(true)
      realtimeUnavailableRef.current = true
      if (wasConnected) {
        realtimeRecoveryPendingRef.current = true
        if (realtimeToastIdRef.current === undefined) {
          realtimeToastIdRef.current = showErrorToast("You're offline. Trying to reconnect…")
        }
      }
    }
    const handleOnline = () => {
      setIsOffline(false)
      setNetworkRevision(revision => revision + 1)
    }

    const offline = !navigator.onLine
    setIsOffline(offline)
    if (offline) {
      realtimeUnavailableRef.current = true
    }
    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)
    return () => {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
    }
  }, [])

  useEffect(() => {
    if (!user.id || isClient) return
    function handleProfileAvatarChange(event: Event) {
      const avatarUrl = (event as CustomEvent<string | null>).detail
      setLiveAvatarUrl(avatarUrl)
    }
    window.addEventListener('gp:profile-avatar-change', handleProfileAvatarChange)

    return () => {
      window.removeEventListener('gp:profile-avatar-change', handleProfileAvatarChange)
    }
  }, [isClient, user.id])

  useEffect(() => {
    if (!user.id) return
    const userId = user.id
    let active = true
    let refreshTimer: ReturnType<typeof setTimeout> | null = null
    let countsTimer: ReturnType<typeof setTimeout> | null = null
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null
    let lastPageRefreshAt = 0
    let pageRefreshQueued = false
    const pendingCountRefreshes = new Set<'notifications' | 'urgent' | 'approvals'>()
    const changesWhileHidden: RealtimeEvent[] = []
    const supabase = createClient()
    let channel: ReturnType<typeof supabase.channel> | null = null

    const refreshCounts = async (kinds: Set<'notifications' | 'urgent' | 'approvals'>) => {
      if (!kinds.size) return
      try {
        const { data, error } = await supabase.rpc('staff_shell_counts', {
          p_include_notifications: kinds.has('notifications'),
          p_include_urgent: kinds.has('urgent') && !isClient,
          p_include_approvals: kinds.has('approvals') && !isClient && user.role === 'super_admin',
        })
        if (error) throw error
        const result = Array.isArray(data) ? data[0] : data
        if (!result) throw new Error('The live badge counts were empty.')
        const updates: Partial<ShellCounts> = {}
        if (kinds.has('notifications')) updates.notifications = Number(result.unread_notifications_count) || 0
        if (kinds.has('urgent') && !isClient) updates.urgent = Number(result.urgent_count) || 0
        if (kinds.has('approvals') && !isClient && user.role === 'super_admin') {
          updates.approvals = Number(result.pending_clients_count) || 0
        }
        if (!active) return
        setLiveCounts(previous => ({ ...previous, ...updates }))
      } catch {
        if (active) showErrorToast('Some notification and task badges could not be updated. Refresh the page to try again.')
      }
    }

    const schedulePageRefresh = () => {
      pageRefreshQueued = true
      if (refreshTimer) return
      const cooldown = lastPageRefreshAt ? Math.max(0, 150 - (Date.now() - lastPageRefreshAt)) : 50
      refreshTimer = setTimeout(() => {
        refreshTimer = null
        if (!active || !pageRefreshQueued) return
        pageRefreshQueued = false
        lastPageRefreshAt = Date.now()
        router.refresh()
      }, cooldown)
    }
    const scheduleCountRefresh = (kind: 'notifications' | 'urgent' | 'approvals') => {
      pendingCountRefreshes.add(kind)
      if (countsTimer) clearTimeout(countsTimer)
      countsTimer = setTimeout(() => {
        const kinds = new Set(pendingCountRefreshes)
        pendingCountRefreshes.clear()
        void refreshCounts(kinds)
      }, 350)
    }
    const routeMatches = (paths: string[]) => paths.some(path => {
      const currentPath = pathnameRef.current
      return currentPath === path || currentPath.startsWith(`${path}/`)
    })
    const isMatchingDetailRoute = (prefix: '/tasks/' | '/tickets/' | '/portal/tickets/', recordId?: string) => {
      const currentPath = pathnameRef.current
      const match = currentPath.match(new RegExp(`^${prefix.replaceAll('/', '\\/')}([^/]+)$`))
      if (!match || match[1] === 'new' || match[1].endsWith('/edit')) return false
      return !recordId || match[1] === recordId
    }
    const refreshForTaskChange = (change?: RealtimeWorkChange) => {
      const changesUrgentCount = change
        ? ([change.previousUrgent, change.nextUrgent].includes(true)
          && (change.previousUnassigned === true || change.nextUnassigned === true))
        : true
      if (changesUrgentCount) scheduleCountRefresh('urgent')
      if (pathnameRef.current === '/tasks') {
        window.dispatchEvent(new CustomEvent('gp:tasks-changed', { detail: change }))
      }
      if (routeMatches(['/dashboard', '/urgent', '/portal/tasks']) || pathnameRef.current === '/tasks') {
        schedulePageRefresh()
        return
      }
      if (isMatchingDetailRoute('/tasks/', change?.id)) {
        schedulePageRefresh()
        return
      }
      if (change?.ticketId && isMatchingDetailRoute('/tickets/', change.ticketId)) schedulePageRefresh()
    }
    const refreshForTaskActivityChange = (taskId?: string) => {
      // Summary pages already refresh from task-row changes. Activity-only
      // updates do not affect dashboard or board data, so refresh only a task
      // detail currently showing that task's activity timeline.
      if (taskId && isMatchingDetailRoute('/tasks/', taskId)) {
        schedulePageRefresh()
      }
    }
    const refreshForTaskScheduleChange = (taskId?: string) => {
      if (routeMatches(['/dashboard', '/urgent', '/portal/tasks']) || pathnameRef.current === '/tasks'
        || (taskId && isMatchingDetailRoute('/tasks/', taskId))
        || routeMatches(['/tasks/'])) {
        schedulePageRefresh()
      }
    }
    const refreshForTicketActivityChange = () => {
      if (routeMatches(['/dashboard', '/urgent', '/tickets', '/portal/tickets'])
        || routeMatches(['/tickets/', '/portal/tickets/'])) {
        schedulePageRefresh()
      }
    }
    const refreshForTicketChange = (change?: RealtimeWorkChange) => {
      if (change) {
        window.dispatchEvent(new CustomEvent('gp:ticket-count-change', { detail: change }))
      }
      const affectsUrgentCount = change
        ? ([change.previousStatus, change.nextStatus].includes('unassigned')
          && (change.previousUrgent === true || change.nextUrgent === true))
        : true
      if (affectsUrgentCount && !isClient && ['super_admin', 'manager', 'team_lead'].includes(user.role)) scheduleCountRefresh('urgent')
      const currentPath = pathnameRef.current
      if (currentPath === '/dashboard' || currentPath === '/urgent') {
        schedulePageRefresh()
        return
      }
      if (currentPath === '/tickets') {
        const selectedStatus = new URLSearchParams(window.location.search).get('status') ?? 'unassigned'
        const unknownUpdateStatus = change?.eventType === 'UPDATE'
          && (change.previousStatus == null || change.nextStatus == null)
        const affectsSelectedTab = !!change && [change.previousStatus, change.nextStatus].includes(selectedStatus)
        if (!change || unknownUpdateStatus || affectsSelectedTab) schedulePageRefresh()
        return
      }
      if (isMatchingDetailRoute('/tickets/', change?.id)) {
        schedulePageRefresh()
        return
      }
      if (currentPath === '/portal/tickets' || routeMatches(['/portal/tickets/'])) schedulePageRefresh()
    }
    const refreshForNotificationChange = (clientId?: string, isClientAssignment = false) => {
      // Notifications are user-facing and should update as soon as Realtime
      // delivers the row; do not wait for the general 350ms batching window.
      void refreshCounts(new Set(['notifications']))
      if (routeMatches(['/notifications', '/portal/notifications'])) router.refresh()
      if (!isClientAssignment || !clientId) return
      const currentPath = pathnameRef.current
      const clientDetail = currentPath.match(/^\/clients\/([^/]+)$/)
      if (currentPath === '/clients' || clientDetail?.[1] === clientId) schedulePageRefresh()
    }
    const refreshForClientChange = (changedClientId?: string) => {
      if (!isClient && user.role === 'super_admin') scheduleCountRefresh('approvals')
      const currentPath = pathnameRef.current
      const clientDetail = currentPath.match(/^\/clients\/([^/]+)$/)
      const isRelevantClientPage = currentPath === '/clients'
        || routeMatches(['/dashboard', '/admin/approvals'])
        || (!!clientDetail && (!changedClientId || clientDetail[1] === changedClientId))
      if (isRelevantClientPage) schedulePageRefresh()
    }
    const handleRealtimeChange = (
      kind: RealtimeEvent['kind'],
      changedClientId?: string,
      workChange?: RealtimeWorkChange,
      clientAssignment = false,
    ) => {
      if (document.visibilityState === 'hidden') {
        // Keep enough payload to decide whether this event affects the page
        // currently open when the user returns to the browser tab.
        if (changesWhileHidden.length < 500) changesWhileHidden.push({ kind, changedClientId, clientAssignment, workChange })
        return
      }
      if (kind === 'tasks') refreshForTaskChange(workChange)
      else if (kind === 'task_activity') refreshForTaskActivityChange(workChange?.id)
      else if (kind === 'task_schedules') refreshForTaskScheduleChange(workChange?.id)
      else if (kind === 'ticket_activity') refreshForTicketActivityChange()
      else if (kind === 'tickets') refreshForTicketChange(workChange)
      else if (kind === 'notifications') refreshForNotificationChange(changedClientId, clientAssignment)
      else refreshForClientChange(changedClientId)
    }
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible' || changesWhileHidden.length === 0) return
      const missedChanges = changesWhileHidden.splice(0)
      missedChanges.forEach(({ kind, changedClientId, clientAssignment, workChange }) =>
        handleRealtimeChange(kind, changedClientId, workChange, clientAssignment),
      )
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    void (async () => {
      try {
        const { data, error } = await supabase.auth.getSession()
        if (error) throw error
        if (!active) return
        if (data.session?.access_token) await supabase.realtime.setAuth(data.session.access_token)
        if (!active) return

        const nextChannel = supabase
          .channel(`app-live-${userId}-${crypto.randomUUID()}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, payload => {
            const newTask = payload.new as { id?: unknown; ticket_id?: unknown; is_urgent?: unknown; assignee_id?: unknown; status?: unknown; task_group_id?: unknown }
            const oldTask = payload.old as { id?: unknown; ticket_id?: unknown; is_urgent?: unknown; assignee_id?: unknown; status?: unknown }
            handleRealtimeChange('tasks', undefined, {
              id: typeof newTask.id === 'string' ? newTask.id : typeof oldTask.id === 'string' ? oldTask.id : undefined,
              ticketId: typeof newTask.ticket_id === 'string' ? newTask.ticket_id
                : typeof oldTask.ticket_id === 'string' ? oldTask.ticket_id : null,
              previousStatus: typeof oldTask.status === 'string' ? oldTask.status : null,
              nextStatus: typeof newTask.status === 'string' ? newTask.status : null,
              previousUrgent: oldTask.is_urgent === true,
              nextUrgent: newTask.is_urgent === true,
              previousUnassigned: oldTask.assignee_id === null,
              nextUnassigned: newTask.assignee_id === null,
              taskGroupId: typeof newTask.task_group_id === 'string' ? newTask.task_group_id : null,
            })
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'task_activity' }, payload => {
            const next = payload.new as { task_id?: unknown }
            const previous = payload.old as { task_id?: unknown }
            const taskId = typeof next.task_id === 'string' ? next.task_id
              : typeof previous.task_id === 'string' ? previous.task_id : undefined
            handleRealtimeChange('task_activity', undefined, taskId ? { id: taskId } : undefined)
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'task_schedules' }, payload => {
            const next = payload.new as { task_id?: unknown; current_task_id?: unknown }
            const previous = payload.old as { task_id?: unknown; current_task_id?: unknown }
            const taskId = typeof next.current_task_id === 'string' ? next.current_task_id
              : typeof next.task_id === 'string' ? next.task_id
              : typeof previous.current_task_id === 'string' ? previous.current_task_id
              : typeof previous.task_id === 'string' ? previous.task_id : undefined
            handleRealtimeChange('task_schedules', undefined, taskId ? { id: taskId } : undefined)
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_activity' }, () => {
            handleRealtimeChange('ticket_activity')
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, payload => {
            const newTicket = payload.new as { id?: unknown; client_id?: unknown; status?: unknown; is_urgent?: unknown }
            const oldTicket = payload.old as { id?: unknown; client_id?: unknown; status?: unknown; is_urgent?: unknown }
            handleRealtimeChange('tickets', undefined, {
              eventType: payload.eventType,
              eventKey: typeof payload.commit_timestamp === 'string'
                ? `${payload.commit_timestamp}:${typeof newTicket.id === 'string' ? newTicket.id : oldTicket.id}:${payload.eventType}`
                : undefined,
              id: typeof newTicket.id === 'string' ? newTicket.id : typeof oldTicket.id === 'string' ? oldTicket.id : undefined,
              clientId: typeof newTicket.client_id === 'string' ? newTicket.client_id
                : typeof oldTicket.client_id === 'string' ? oldTicket.client_id : null,
              previousStatus: typeof oldTicket.status === 'string' ? oldTicket.status : null,
              nextStatus: typeof newTicket.status === 'string' ? newTicket.status : null,
              previousUrgent: oldTicket.is_urgent === true,
              nextUrgent: newTicket.is_urgent === true,
            })
          })
          .on('postgres_changes', {
            event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}`,
          }, payload => {
            const notification = payload.new as { type?: unknown; client_id?: unknown }
            const isClientAssignment = payload.eventType === 'INSERT'
              && (notification.type === 'client_poc_assigned'
                || notification.type === 'client_handling_team_assigned'
                || notification.type === 'client_poc_removed')
            handleRealtimeChange(
              'notifications',
              typeof notification.client_id === 'string' ? notification.client_id : undefined,
              undefined,
              isClientAssignment,
            )
          })
        if (!isClient && user.role === 'super_admin') {
          nextChannel.on('postgres_changes', { event: '*', schema: 'public', table: 'clients' }, payload => {
            const newClient = payload.new as { id?: unknown }
            const oldClient = payload.old as { id?: unknown }
            const changedClientId = typeof newClient.id === 'string' ? newClient.id
              : typeof oldClient.id === 'string' ? oldClient.id : undefined
            handleRealtimeChange('clients', changedClientId)
          })
        }

        channel = nextChannel
        nextChannel.subscribe(status => {
          if (!active) return
          if (status === 'SUBSCRIBED') {
            const wasConnected = realtimeConnectedRef.current
            const shouldAnnounceRecovery = realtimeRecoveryPendingRef.current && wasConnected && navigator.onLine
            realtimeUnavailableRef.current = false
            realtimeConnectedRef.current = true
            realtimeRecoveryPendingRef.current = false
            dismissToast(realtimeToastIdRef.current)
            realtimeToastIdRef.current = undefined
            if (shouldAnnounceRecovery) {
              router.refresh()
              showSuccessToast("You're back online.")
            }
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            const shouldNotify = !realtimeUnavailableRef.current && realtimeConnectedRef.current && navigator.onLine
            realtimeUnavailableRef.current = true
            if (realtimeConnectedRef.current && navigator.onLine) realtimeRecoveryPendingRef.current = true
            if (shouldNotify && realtimeToastIdRef.current === undefined) {
              realtimeToastIdRef.current = showErrorToast("You're offline. Trying to reconnect…")
            }
            if (reconnectTimer) clearTimeout(reconnectTimer)
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null
              if (active && navigator.onLine) setNetworkRevision(revision => revision + 1)
            }, 1000)
          }
        })
        const initialCounts = new Set<'notifications' | 'urgent' | 'approvals'>(['notifications'])
        if (!isClient) initialCounts.add('urgent')
        if (!isClient && user.role === 'super_admin') initialCounts.add('approvals')
        await refreshCounts(initialCounts)
      } catch (subscriptionError) {
        if (active) {
          const shouldNotify = !realtimeUnavailableRef.current && realtimeConnectedRef.current && navigator.onLine
          realtimeUnavailableRef.current = true
          if (realtimeConnectedRef.current && navigator.onLine) realtimeRecoveryPendingRef.current = true
          if (shouldNotify && realtimeToastIdRef.current === undefined) {
            realtimeToastIdRef.current = showErrorToast('Connection issue. Retrying automatically…')
          }
        }
      }
    })()

    return () => {
      active = false
      if (refreshTimer) clearTimeout(refreshTimer)
      if (countsTimer) clearTimeout(countsTimer)
      if (reconnectTimer) clearTimeout(reconnectTimer)
      if (channel) void supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [isClient, user.id, user.role, router, networkRevision])

  const groups = (isClient ? CLIENT_NAV : STAFF_NAV)
    .map(g => ({ ...g, items: g.items.filter(i => !i.roles || i.roles.includes(user.role)) }))
    .filter(g => g.items.length > 0)
  const notificationsHref = isClient ? '/portal/notifications' : '/notifications'

  useEffect(() => {
    const previousHtmlOverflow = document.documentElement.style.overflow
    const previousBodyOverflow = document.body.style.overflow
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = previousHtmlOverflow
      document.body.style.overflow = previousBodyOverflow
    }
  }, [])

  useEffect(() => {
    closeMobileDrawer()
    setProfileMenuOpen(false)
    setNotificationDrawerOpen(false)
  }, [pathname])

  useEffect(() => {
    function handleClickOutside(event: PointerEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleClickOutside)
    return () => document.removeEventListener('pointerdown', handleClickOutside)
  }, [])

  // Remember the desktop sidebar choice per browser.
  useEffect(() => {
    try { setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1') } catch { /* storage blocked */ }
  }, [])
  function toggleCollapsed() {
    setCollapsed(c => {
      try { localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1') } catch { /* storage blocked */ }
      return !c
    })
  }
  // Ctrl/Cmd + B toggles the sidebar (not while typing).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null
      if (el?.closest?.('input, textarea, select, [contenteditable="true"]')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); toggleCollapsed() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const isActive = (href: string) =>
    href === '/portal' || href === '/dashboard'
      ? displayPathname === href
      : href === '/portal/tickets'
        ? displayPathname.startsWith(href) && displayPathname !== '/portal/tickets/new'
        : displayPathname === href || displayPathname.startsWith(href + '/')

  // Current page name for the top bar: the active nav item, longest match first.
  const activeItem = groups.flatMap(g => g.items)
    .filter(i => isActive(i.href))
    .sort((a, b) => b.href.length - a.href.length)[0]
  const pageTitle = activeItem?.label ?? (pathname.startsWith(notificationsHref) ? 'Notifications' : '')

  async function signOut() {
    if (signingOut) return
    const proceed = () => { void performSignOut() }
    if (!window.dispatchEvent(new CustomEvent('gochat-before-signout', { cancelable: true, detail: { proceed } }))) return
    await performSignOut()
  }

  async function performSignOut() {
    if (signingOut) return
    setSigningOut(true)
    setSignOutError(false)
    try {
      const { error } = await createClient().auth.signOut()
      if (error) throw error
      router.push('/login')
      router.refresh()
    } catch {
      setSigningOut(false)
      setSignOutError(true)
    }
  }

  const toggleButton = (
    <button
      onClick={toggleCollapsed}
      title={collapsed ? 'Show sidebar (Ctrl+B)' : 'Hide sidebar (Ctrl+B)'}
      aria-label={collapsed ? 'Show sidebar' : 'Hide sidebar'}
      aria-expanded={!collapsed}
      className="app-sidebar-toggle sidebar-intro-top absolute -right-3 top-5 z-40 flex h-6 w-6 items-center justify-center rounded-full [box-shadow:0_1px_2px_0_rgb(2_43_59_/_0.04),0_1px_3px_0_rgb(2_43_59_/_0.06)]"
      style={{ animationDelay: '50ms' }}
    >
      {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
    </button>
  )

  const renderSidebar = (compact: boolean, desktop: boolean) => {
    let sidebarIntroIndex = 0
    return (
    <div className="sidebar-content-clip flex h-full flex-col">
      {compact ? (
        <div className="sidebar-intro-top flex h-16 shrink-0 items-center justify-center px-2">
          <Link href={isClient ? '/portal' : '/dashboard'} prefetch={false} title="GoPortals">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#045E80] font-sans text-sm font-extrabold text-white">G<span className="text-[#A5CD3F]">P</span></span>
          </Link>
        </div>
      ) : (
        <div className="sidebar-intro-top flex h-16 shrink-0 items-center justify-between gap-2 pl-5 pr-3">
          <Link href={isClient ? '/portal' : '/dashboard'} prefetch={false} title="GoPortals"><Logo priority /></Link>
          {!desktop && <button className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-[var(--crm-panel)]" onClick={closeMobileDrawer} aria-label="Close menu"><CloseIcon className="h-[18px] w-[18px]" /></button>}
        </div>
      )}

      {companyName && !compact && (
        <div className="sidebar-intro-top mx-4 mb-2 rounded-lg bg-[#EAF4F8] px-3 py-2" style={{ animationDelay: '50ms' }}>
          <p className="text-xs font-medium uppercase tracking-wide text-[#0A6F94]">Client portal</p>
          <p className="truncate text-sm font-semibold text-[#022B3B]">{companyName}</p>
        </div>
      )}

      <nav className={cn('sidebar-nav-scroll min-h-0 flex-1 overflow-y-auto py-3', compact ? 'sidebar-nav-compact space-y-3 px-2' : 'space-y-6 px-3')}>
        <span className="sidebar-nav-active-pill" aria-hidden="true" />
        {groups.map((group, gi) => (
          <div key={gi}>
            {group.label && (compact
              ? <div className="mx-2 mb-3 border-t border-slate-100" />
              : <p className="sidebar-intro-nav mb-1.5 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400" style={{ animationDelay: `${100 + sidebarIntroIndex++ * 30}ms` }}>{group.label}</p>)}
            <ul className="space-y-0.5">
              {group.items.map(item => {
                const introDelay = 100 + sidebarIntroIndex++ * 30
                const active = isActive(item.href)
                const count = item.badge === 'urgent' ? liveCounts.urgent : item.badge === 'approvals' ? liveCounts.approvals : item.badge === 'messages' ? unreadChats : 0
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      prefetch={false}
                      onNavigate={event => {
                        event.preventDefault()
                        if (pathname === item.href && !navigation) return
                        setNavigation(pathname === item.href ? null : { from: pathname, to: item.href })
                        startNavigation(() => router.push(item.href))
                      }}
                      aria-current={active ? 'page' : undefined}
                      title={compact ? item.label + (count ? ` (${count})` : '') : undefined}
                      aria-label={compact ? item.label : undefined}
                      className={cn(
                        'sidebar-intro-nav sidebar-nav-link relative flex h-10 items-center overflow-hidden rounded-lg font-[var(--font-jakarta)] text-sm font-medium leading-6 [font-feature-settings:"cv11","ss01"] transition-[background-color,color] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--crm-ink-09)]',
                        compact ? 'sidebar-nav-link-compact justify-center px-2' : 'sidebar-nav-link-expanded gap-3 px-3',
                        active ? 'sidebar-nav-active sidebar-nav-item-active' : 'sidebar-nav-item-inactive',
                      )}
                      style={{ animationDelay: `${introDelay}ms` }}
                    >
                      <item.icon
                        aria-hidden="true"
                        className={cn('sidebar-nav-icon h-[19px] w-[19px] shrink-0 stroke-2 [stroke-linecap:round] [stroke-linejoin:round] transition-colors duration-200', active ? 'sidebar-nav-icon-active text-[var(--sidebar-active-accent,#86A83A)]' : 'sidebar-nav-icon-inactive text-[var(--crm-muted)]')}
                      />
                      {!compact && <span className="sidebar-nav-label flex-1 text-sm leading-6">{item.label}</span>}
                      {!!count && (compact
                        ? <span className={cn('absolute right-1 top-1 h-2 w-2 rounded-full', item.badge === 'urgent' ? 'bg-gradient-to-r from-red-600 to-rose-500' : 'bg-[#95C12C]')} />
                        : <span className={cn('inline-flex aspect-square min-w-5 items-center justify-center rounded-full p-0.5 text-[11px] font-bold leading-none',
                            item.badge === 'urgent'
                              ? 'shrink-0 bg-gradient-to-r from-red-600 to-rose-500 text-white'
                              : item.badge === 'messages' ? 'bg-[#95C12C] text-white'
                              : 'bg-[#95C12C] text-[#011B26]')}>{count}</span>)}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Sidebar Footer: User details (not clickable as link) */}
      <div className="sidebar-intro-bottom sidebar-profile-footer relative z-10 shrink-0 border-t border-slate-200 p-2" ref={profileMenuRef}>
        {signOutError && !compact && <p role="alert" className="mb-2 px-2 text-xs text-red-600">Could not sign out. Please try again.</p>}
        <div className={cn('flex min-w-0 items-center', compact && 'flex-col gap-2')}>
          <button
            type="button"
            onClick={() => setProfileMenuOpen(value => !value)}
            className={cn('flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[10px] border-0 bg-transparent p-1.5 text-left text-inherit transition-[background-color] duration-200 ease-[ease] hover:bg-[var(--crm-panel)] focus-visible:outline-2 focus-visible:outline-[var(--crm-review)] focus-visible:outline-offset-2 [&[aria-expanded="true"]]:bg-[var(--crm-panel)]', compact && 'flex-none justify-center p-1')}
            aria-expanded={profileMenuOpen}
            aria-haspopup="menu"
          >
            <span className="sidebar-profile-avatar" title={compact ? `${user.name || user.email} · ${ROLE_LABELS[user.role]}` : undefined}>
              {isClient
                ? <CompanyAvatar name={user.name || user.email} src={companyProfileImageUrl} size="md" rounded />
                : <Avatar name={user.name || user.email} src={liveAvatarUrl} role={user.role} size="md" />}
            </span>
            {!compact && (
              <span className="sidebar-profile-content">
                <span className="sidebar-profile-name truncate text-sm">{user.name || user.email}</span>
                <span className="sidebar-profile-meta truncate text-xs">{ROLE_LABELS[user.role]}</span>
              </span>
            )}
          </button>
          <button
            onClick={signOut}
            disabled={signingOut}
            title={signingOut ? 'Signing out…' : 'Sign out'}
            aria-label={signingOut ? 'Signing out' : 'Sign out'}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-0 bg-transparent text-[#8998B2] transition-[background-color,color,transform] duration-[180ms] ease-[ease] hover:bg-[#FEF3F2] hover:text-[#B42318] active:scale-90 focus-visible:outline-2 focus-visible:outline-[var(--crm-review)] focus-visible:outline-offset-2 disabled:cursor-wait disabled:opacity-60 [&_svg]:h-4 [&_svg]:w-4"
          >
            {signingOut ? <Loader2 className="animate-spin" /> : <SignOutIcon />}
          </button>
        </div>
        <div className={cn('sidebar-profile-menu', compact && 'sidebar-profile-menu-compact')} data-open={profileMenuOpen} role="menu" aria-hidden={!profileMenuOpen}>
          <Link
            href={isClient ? '/portal/profile' : '/settings'}
            prefetch={false}
            onClick={() => setProfileMenuOpen(false)}
            className="flex min-h-[38px] w-full cursor-pointer items-center gap-2.5 rounded-[10px] border-0 bg-transparent px-2.5 py-[7px] text-left text-[13px] font-medium leading-[1.3] text-[var(--crm-muted)] no-underline transition-[background-color,color] duration-[180ms] ease-[ease] hover:bg-[var(--crm-panel)] hover:text-[var(--crm-ink)]"
            role="menuitem"
            tabIndex={profileMenuOpen ? 0 : -1}
          >
            <User className="h-3.5 w-3.5 shrink-0" />
            {isClient ? 'Company profile' : 'Profile'}
          </Link>
          <button
            onClick={() => {
              setProfileMenuOpen(false)
              signOut()
            }}
            disabled={signingOut}
            className="mt-1 flex min-h-[38px] w-full cursor-pointer items-center gap-2.5 rounded-[10px] border-0 bg-transparent px-2.5 py-[7px] text-left text-[13px] font-medium leading-[1.3] text-[#D0442E] no-underline transition-[background-color,color] duration-[180ms] ease-[ease] hover:bg-[#FEF3F2] hover:text-[#D0442E]"
            role="menuitem"
            tabIndex={profileMenuOpen ? 0 : -1}
          >
            {signingOut ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : <SignOutIcon className="h-3.5 w-3.5 shrink-0" />}
            Sign out
          </button>
        </div>
      </div>
    </div>
    )
  }

  return (
    <div className="app-shell fixed inset-0 overflow-hidden" data-role={user.role} onClickCapture={event => {
      if (isClient || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null
      if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return
      const handled = !window.dispatchEvent(new CustomEvent('gp:staff-ticket-navigate', { detail: link.href, cancelable: true }))
      if (handled) { event.preventDefault(); event.stopPropagation() }
    }}>
      {/* Desktop sidebar */}
      <aside className={cn('app-sidebar app-sidebar-width-transition fixed inset-y-0 left-0 z-50 hidden print:hidden min-[961px]:block',
        collapsed ? 'w-16' : 'w-64')}>
        {renderSidebar(collapsed, true)}
        {toggleButton}
      </aside>

      {/* Mobile drawer */}
      {drawerMounted && (
        <div ref={mobileDrawerRef} className="fixed inset-0 z-[100] min-[961px]:hidden" aria-hidden={!open} inert={!open || undefined}>
          <div className={cn('fixed inset-0 bg-[#011B26]/40 transition-opacity duration-300 ease', drawerVisible ? 'opacity-100' : 'opacity-0')} onClick={closeMobileDrawer} />
          <aside className={cn('app-sidebar fixed inset-y-0 left-0 w-64 print:hidden [box-shadow:0_10px_30px_-10px_rgb(2_43_59_/_0.25)] transition-transform duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)]', drawerVisible ? 'translate-x-0' : '-translate-x-[104%]')}>{renderSidebar(false, false)}</aside>
        </div>
      )}

      {/* Only the area under the top bar scrolls, so the scrollbar never runs beside the top bar. */}
      <div className={cn('app-content-sidebar-transition flex h-full min-h-0 flex-col', collapsed ? 'min-[961px]:pl-16' : 'min-[961px]:pl-64')}>
        <header className="app-navbar relative z-40 flex h-16 flex-shrink-0 items-center gap-2.5 px-3 backdrop-blur print:hidden sm:gap-3 sm:px-6">
          <button className="app-mobile-menu-control min-[961px]:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <MenuIcon className="h-[18px] w-[18px]" />
          </button>
          <div className="relative top-1 inline-flex shrink-0 items-center min-[961px]:hidden sm:top-0"><Logo className="h-6 sm:h-6" priority /></div>
          {pageTitle && (
            <div className="hidden min-w-0 items-center gap-2.5 sm:flex">
              <p key={pageTitle} className="app-navbar-title truncate font-sans text-xl">
                {pageTitle.split(' ').map((word, index) => (
                  <span key={index}>{index > 0 ? ' ' : ''}<span className="app-navbar-title-word" style={{ animationDelay: `${index * 60}ms` }}>{pageTitle === 'GoChat' ? <><span className="text-[#95C12C]">Go</span><span className="text-[#045E80]">Chat</span></> : word}</span></span>
                ))}
              </p>
            </div>
          )}
          <div className="min-h-0 flex-1" />

          {/* Right Header Navigation */}
          <div className="flex items-center gap-2.5">
            {/* Notification Bell */}
            <button
              type="button"
              onClick={() => setNotificationDrawerOpen(true)}
              className="app-navbar-tool-intro app-navbar-notification relative inline-flex h-9 w-9 items-center justify-center rounded-xl shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#045E80] focus-visible:ring-offset-2"
              aria-label="Notifications"
              aria-expanded={notificationDrawerOpen}
            >
        <SprigNotificationIcon className="h-5 w-5" />
              {liveCounts.notifications > 0 && (
                <span className="absolute -right-0.5 -top-0.5 inline-grid aspect-square min-w-5 translate-x-1/4 -translate-y-1/4 place-items-center rounded-full bg-[#95C12C] p-0.5 text-center text-[9px] font-semibold leading-none tabular-nums text-white ring-2 ring-white">
                  {liveCounts.notifications > 9 ? '9+' : liveCounts.notifications}
                </span>
              )}
            </button>

          </div>
        </header>
        <NotificationDrawer
          open={notificationDrawerOpen}
          userId={user.id}
          role={user.role}
          isClient={isClient}
          onClose={() => setNotificationDrawerOpen(false)}
          onUnreadCountChange={count => setLiveCounts(current => ({ ...current, notifications: count }))}
        />
        {user.id && <TaskAssignmentAlert userId={user.id} taskHref={isClient ? '/portal/tasks' : '/tasks'} />}
        {isOffline && (
          <div role="status" aria-live="polite" className="flex flex-shrink-0 items-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-950 sm:px-6">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800">
              <WifiOff className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold">You’re offline</span>
              <span className="block text-xs text-amber-900/80">Reconnect before submitting changes. Information on this page may be out of date.</span>
            </span>
          </div>
        )}
        <div className="app-main min-h-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-color:#9aa8b8_transparent] [scrollbar-width:thin]">
          <main className={displayPathname === '/messages' || displayPathname === '/portal/messages' ? 'app-page-main w-full overflow-x-clip p-0' : 'app-page-main mx-auto w-full overflow-x-clip p-3 print:p-0 sm:p-4 lg:px-6 lg:pb-4 lg:pt-4'}>
            {navigation?.from === pathname ? (
              <Suspense fallback={<span role="status" className="sr-only">Loading page…</span>}>
                <SidebarRouteLoading destination={navigation.to} isClient={isClient} />
              </Suspense>
            ) : !isClient && pageStagger !== undefined ? (
              <ReferencePageMotion key={pathname} stagger={pageStagger} directoryDelay={pathname === '/team' ? 50 : 0}>
                {children}
              </ReferencePageMotion>
            ) : children}
          </main>
        </div>
      </div>
    </div>
  )
}
