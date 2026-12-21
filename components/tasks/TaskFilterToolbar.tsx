'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { addDays, format, parse, isValid } from 'date-fns'
import { CalendarDays, Check, ChevronDown, KanbanSquare, List, Network, Send, UserRound, UsersRound, X } from 'lucide-react'
import { LuBuilding2 as ClientIcon } from 'react-icons/lu'
import { AssigneeOptionContent } from '@/components/tasks/AssigneeOptionContent'
import { TaskDateField } from '@/components/tasks/TaskDateField'
import { DebouncedSearchInput } from '@/components/shared/DebouncedSearchInput'
import { SearchableSelect } from '@/components/shared/SearchableSelect'
import { CompanyAvatar } from '@/components/ui/primitives'
import { ROLE_LABELS, TASK_STATUS_OPTIONS } from '@/lib/constants'
import { rafThrottle } from '@/lib/raf-throttle'
import { cn } from '@/lib/utils'
import { useSlidingTabPill } from '@/lib/use-sliding-tab-pill'
import type { AppRole } from '@/types/database'

type Option = { value: string; label: string; avatarUrl?: string | null; role?: AppRole }

function dateDigitsToDisplay(digits: string) {
  const value = digits.replace(/\D/g, '').slice(0, 8)
  return `${value.slice(0, 2).padEnd(2, 'd')}/${value.slice(2, 4).padEnd(2, 'm')}/${value.slice(4, 8).padEnd(4, 'y')}`
}

export function TaskFilterToolbar({
  scope, onScopeChange, onScopePrefetch, scopeCounts, scopeLoading = false, showScope = true, showAssignedScope = false, view, onViewChange, onViewPrefetch, status, onStatusChange,
  scopeTabStyle = 'default',
  clients = [], client = '', onClientChange, showClientFilter = false,
  onClientFilterOpen,
  people = [], assignee = '', onAssigneeChange, showAssigneeFilter = false,
  assigners = [], assignedBy = '', onAssignedByChange, showAssignedByFilter = false,
  departments, department, onDepartmentChange, showDepartmentFilter = true, due, dateBy = 'due', onDateByChange, onDueChange, onDateFilterApply, onDateFilterClear,
  searchInput, onSearchInput, onSearch, filtered, onClearFilters, action,
}: {
  scope: 'mine' | 'assigned' | 'all'
  onScopeChange: (scope: 'mine' | 'assigned' | 'all') => void
  onScopePrefetch?: (scope: 'mine' | 'assigned' | 'all') => void
  scopeCounts: { mine: number | null; assigned: number | null; all: number | null }
  scopeLoading?: boolean
  showScope?: boolean
  showAssignedScope?: boolean
  scopeTabStyle?: 'default' | 'portal'
  view: 'board' | 'list'
  onViewChange: (view: 'board' | 'list') => void
  onViewPrefetch?: (view: 'board' | 'list') => void
  status: string
  onStatusChange: (status: string) => void
  clients?: Option[]
  client?: string
  onClientChange?: (client: string) => void
  onClientFilterOpen?: () => void
  showClientFilter?: boolean
  people?: Option[]
  assignee?: string
  onAssigneeChange?: (assignee: string) => void
  showAssigneeFilter?: boolean
  assigners?: Option[]
  assignedBy?: string
  onAssignedByChange?: (assignedBy: string) => void
  showAssignedByFilter?: boolean
  departments: Option[]
  department: string
  onDepartmentChange: (department: string) => void
  showDepartmentFilter?: boolean
  due: string
  onDueChange: (due: string) => void
  dateBy?: 'due' | 'assigned' | 'completed'
  onDateByChange?: (dateBy: 'due' | 'assigned' | 'completed') => void
  onDateFilterApply?: (dateBy: 'due' | 'assigned' | 'completed', due: string) => void
  onDateFilterClear?: () => void
  searchInput: string
  onSearchInput: (value: string) => void
  onSearch: (value: string) => void
  filtered: boolean
  onClearFilters: () => void
  action?: React.ReactNode
}) {
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [calendarClosing, setCalendarClosing] = useState(false)
  const [calendarPosition, setCalendarPosition] = useState<{ top: number; left: number } | null>(null)
  const [draftDateBy, setDraftDateBy] = useState<'' | 'due' | 'assigned' | 'completed'>(due ? dateBy : '')
  const [draftRange, setDraftRange] = useState('')
  const [draftDate, setDraftDate] = useState(due ? format(new Date(`${due}T00:00:00`), 'ddMMyyyy') : '')
  const [dateTypeOpen, setDateTypeOpen] = useState(false)
  const calendarRef = useRef<HTMLDivElement | null>(null)
  const datePanelRef = useRef<HTMLDivElement | null>(null)
  const calendarCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const toolbarRef = useRef<HTMLDivElement | null>(null)
  const scopeTabsRef = useRef<HTMLDivElement | null>(null)
  const [scopePill, setScopePill] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const { containerRef: viewTabsRef, pill: viewPill } = useSlidingTabPill(view)

  const closeCalendar = useCallback(() => {
    if (!calendarOpen) return
    setCalendarClosing(true)
    if (calendarCloseTimerRef.current) clearTimeout(calendarCloseTimerRef.current)
    calendarCloseTimerRef.current = setTimeout(() => {
      setCalendarOpen(false)
      setCalendarClosing(false)
      calendarCloseTimerRef.current = null
    }, 200)
  }, [calendarOpen])

  useEffect(() => () => {
    if (calendarCloseTimerRef.current) clearTimeout(calendarCloseTimerRef.current)
  }, [])

  useLayoutEffect(() => {
    const toolbar = toolbarRef.current
    const scrollRoot = toolbar?.closest<HTMLElement>('.app-main')
    if (!toolbar || !scrollRoot) return
    const syncStickyOffset = () => {
      scrollRoot.style.setProperty('--task-board-sticky-top', `${toolbar.offsetHeight}px`)
    }
    syncStickyOffset()
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncStickyOffset)
    resizeObserver?.observe(toolbar)
    window.addEventListener('resize', syncStickyOffset)
    return () => {
      resizeObserver?.disconnect()
      window.removeEventListener('resize', syncStickyOffset)
      scrollRoot.style.removeProperty('--task-board-sticky-top')
    }
  }, [])

  useLayoutEffect(() => {
    const panel = datePanelRef.current as (HTMLElement & { showPopover?: () => void; hidePopover?: () => void }) | null
    if (!panel) return
    if (calendarOpen || calendarClosing) panel.showPopover?.()
    else panel.hidePopover?.()
  }, [calendarOpen, calendarClosing, calendarPosition])

  useEffect(() => {
    if (!calendarOpen) {
      setCalendarPosition(null)
      setDateTypeOpen(false)
      return
    }
    const positionCalendar = () => {
      const button = calendarRef.current?.querySelector('button')
      if (!button) return
      const rect = button.getBoundingClientRect()
      const width = Math.min(360, window.innerWidth - 32)
      setCalendarPosition({
        top: rect.bottom + 8,
        left: Math.max(16, Math.min(rect.left, window.innerWidth - width - 16)),
      })
    }
    positionCalendar()
    const scheduleCalendarPosition = rafThrottle(positionCalendar)
    window.addEventListener('resize', scheduleCalendarPosition)
    window.addEventListener('scroll', scheduleCalendarPosition, true)
    function handleOutside(event: PointerEvent) {
      if (event.target instanceof Node && !calendarRef.current?.contains(event.target)) closeCalendar()
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') closeCalendar()
    }
    document.addEventListener('pointerdown', handleOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      scheduleCalendarPosition.cancel()
      window.removeEventListener('resize', scheduleCalendarPosition)
      window.removeEventListener('scroll', scheduleCalendarPosition, true)
      document.removeEventListener('pointerdown', handleOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [calendarOpen, closeCalendar])

  useEffect(() => {
    if (!calendarOpen) return
    setDraftDateBy(due ? dateBy : '')
    setDraftRange(due ? 'custom' : '')
    setDraftDate(due ? format(new Date(`${due}T00:00:00`), 'ddMMyyyy') : '')
  }, [calendarOpen, dateBy, due])

  const draftDateDisplay = dateDigitsToDisplay(draftDate)
  const parsedDraftDate = parse(draftDateDisplay, 'dd/MM/yyyy', new Date())
  const validDraftDate = draftDate.length === 8 && isValid(parsedDraftDate) && format(parsedDraftDate, 'dd/MM/yyyy') === draftDateDisplay
  const canApplyDateFilter = Boolean(draftDateBy && draftRange && validDraftDate)

  useLayoutEffect(() => {
    const syncScopePill = () => {
      const tabs = scopeTabsRef.current
      const selected = tabs?.querySelector<HTMLElement>('[aria-pressed="true"]')
      if (!tabs || !selected) return
      setScopePill({ x: selected.offsetLeft, y: selected.offsetTop, width: selected.offsetWidth, height: selected.offsetHeight })
    }
    syncScopePill()
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncScopePill)
    if (resizeObserver && scopeTabsRef.current) {
      resizeObserver.observe(scopeTabsRef.current)
      const selected = scopeTabsRef.current.querySelector<HTMLElement>('[aria-pressed="true"]')
      if (selected) resizeObserver.observe(selected)
    }
    window.addEventListener('resize', syncScopePill)
    return () => {
      resizeObserver?.disconnect()
      window.removeEventListener('resize', syncScopePill)
    }
  }, [scope, showAssignedScope, scopeCounts.mine, scopeCounts.assigned, scopeCounts.all])

  const toggle = 'task-filter-toggle inline-flex h-9 items-center gap-0.5 rounded-[12px] border border-[#e5e8e0] bg-[var(--crm-panel)] p-[3px]'
  const scopeToggle = scopeTabStyle === 'portal'
    ? 'task-filter-scope-toggle relative inline-grid h-9 min-w-0 grid-cols-3 gap-px rounded-xl border border-slate-200 !bg-white p-0.5 [box-shadow:0_1px_2px_0_rgb(2_43_59_/_0.04),0_1px_3px_0_rgb(2_43_59_/_0.06)] sm:max-lg:h-8 max-sm:h-8 max-sm:min-w-0 max-sm:flex-1'
    : 'task-filter-scope-toggle relative inline-flex h-9 gap-px rounded-lg border border-slate-200 bg-white p-0 sm:max-lg:h-8 max-sm:h-8 max-sm:min-w-0 max-sm:flex-1 max-sm:rounded-lg'
  const select = 'task-filter-select h-9 w-full !justify-start rounded-xl px-2.5 pr-2 py-1 !text-xs [&>span]:!flex-none sm:max-lg:h-8 sm:max-lg:px-2 sm:max-lg:!text-[11px] max-sm:h-8 max-sm:rounded-xl max-sm:px-1.5 max-sm:!text-[10px]'
  const selectedOptionClassName = 'bg-[var(--crm-panel)] text-[var(--crm-ink)]'
  const selectedCheckClassName = 'text-[var(--crm-review)]'
  const staffOptions = (label: string, staff: Option[], StaffIcon?: typeof UserRound) => [
    {
      value: '',
      text: label,
      label: (
        <span className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center">
            {StaffIcon ? <StaffIcon className="h-4 w-4 text-slate-500" /> : null}
          </span>
          <span>{label}</span>
        </span>
      ),
      selectedLabel: label,
    },
    ...staff.map(person => ({
      value: person.value,
      text: `${person.label} ${person.role ? ROLE_LABELS[person.role] : ''}`,
      label: (
        <AssigneeOptionContent
          name={person.label}
          avatarUrl={person.avatarUrl}
          avatarRole={person.role}
          roleLabel={person.role ? ROLE_LABELS[person.role] : undefined}
          compact
          filterOption
        />
      ),
      selectedLabel: person.label,
    })),
  ]
  const clientOptions = [
    {
      value: '',
      text: 'All clients',
      label: (
        <span className="relative -left-1.5 flex min-w-0 items-center gap-1.5">
          <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-start">
            <ClientIcon className="h-4 w-4 text-slate-500" />
          </span>
          <span className="truncate text-xs leading-4">All clients</span>
        </span>
      ),
      selectedLabel: 'All clients',
    },
    ...clients.map(option => ({
      value: option.value,
      text: option.label,
      label: (
        <span className="relative -left-1.5 flex min-w-0 items-center gap-1.5">
          <CompanyAvatar name={option.label} src={option.avatarUrl} size="sm" className="h-6 w-6 text-xs" />
          <span className="truncate text-xs leading-4">{option.label}</span>
        </span>
      ),
      selectedLabel: option.label,
    })),
  ]
  const departmentOptions = [
    {
      value: '',
      text: 'All departments',
      label: (
        <span className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center">
            <Network className="h-4 w-4 text-slate-500" />
          </span>
          <span>All departments</span>
        </span>
      ),
      selectedLabel: 'All departments',
    },
    ...departments.map(option => ({
      value: option.value,
      text: option.label,
      label: <span className="flex h-6 min-w-0 items-center truncate text-xs leading-4">{option.label}</span>,
      selectedLabel: option.label,
    })),
  ]

  return (
    <div ref={toolbarRef} className="task-filters-toolbar sticky top-0 z-50 mb-4 space-y-3 rounded-xl border border-slate-200 bg-[var(--crm-sidebar-bg)] p-3 max-sm:mb-2 max-sm:space-y-2 max-sm:rounded-lg max-sm:p-2">
      <div className="flex flex-wrap items-center gap-2 max-sm:gap-1.5">
        {showScope && <div ref={scopeTabsRef} aria-busy={scopeLoading || undefined} className={scopeToggle}>
          {scopePill && scopeTabStyle !== 'portal' && <span aria-hidden="true" className="task-scope-active-pill" style={{ transform: `translate(${scopePill.x}px, ${scopePill.y}px)`, width: scopePill.width, height: scopePill.height }} />}
          {([
            { value: 'mine', label: 'My tasks', icon: UserRound },
            { value: 'assigned', label: 'Assigned by me', icon: Send },
            { value: 'all', label: 'All tasks', icon: UsersRound },
          ] as const).filter(option => showAssignedScope || option.value !== 'assigned').map(option => (
            <button
              key={option.value}
              type="button"
              aria-pressed={scope === option.value}
              onPointerEnter={() => onScopePrefetch?.(option.value)}
              onFocus={() => onScopePrefetch?.(option.value)}
              onClick={() => onScopeChange(option.value)}
              className={cn(
                scopeTabStyle === 'portal'
                  ? 'relative z-[1] flex h-full min-w-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 pr-7 text-xs transition-[background-color,color,box-shadow] duration-200 ease-out motion-reduce:transition-none sm:max-lg:px-3 sm:max-lg:pr-7 sm:max-lg:text-[11px] max-sm:gap-1 max-sm:px-1.5 max-sm:pr-6 max-sm:text-[10px]'
                  : 'relative z-[1] flex h-full min-w-max shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs transition-[background-color,color,box-shadow] duration-200 ease-out motion-reduce:transition-none sm:max-lg:gap-1 sm:max-lg:px-2 sm:max-lg:text-[11px] max-sm:gap-1 max-sm:px-1.5 max-sm:text-[10px]',
                scopeTabStyle === 'portal'
                  ? scope === option.value
                    ? 'bg-[#034C68] font-semibold text-white shadow-[0_2px_5px_rgba(2,43,59,0.2)]'
                  : '!bg-white font-medium text-slate-800 hover:!bg-slate-50'
                  : scope === option.value
                    ? cn('font-semibold text-white', !scopePill && 'bg-[#034C68]')
                    : 'bg-transparent font-medium text-slate-800',
              )}
            >
              <option.icon aria-hidden="true" className={cn('h-3.5 w-3.5 shrink-0 max-sm:h-3 max-sm:w-3', scope === option.value ? 'text-white' : 'text-slate-800')} />
              <span className={scopeTabStyle === 'portal' ? 'min-w-0 truncate' : 'shrink-0'}>{option.label}</span>
              <span className={cn(
                scopeTabStyle === 'portal'
                  ? 'absolute right-1 top-1/2 inline-grid aspect-square min-w-5 -translate-y-1/2 place-items-center rounded-full p-0.5 text-center text-[10px] font-semibold leading-none tabular-nums'
                  : 'ml-1 inline-flex aspect-square min-w-5 shrink-0 items-center justify-center rounded-full p-0.5 text-[9px] font-semibold leading-none tabular-nums',
                (scopeCounts[option.value] ?? 0) > 0 ? 'bg-[#C9EC5E] text-white' : 'bg-slate-200 text-[#0F172A]',
              )}>
                {scopeCounts[option.value] ?? '…'}
              </span>
            </button>
          ))}
        </div>}
        <div ref={viewTabsRef} className={cn(toggle, 'relative')}>
          {viewPill && <span aria-hidden="true" className="sliding-tab-pill sliding-tab-pill-light" style={{ transform: `translate(${viewPill.x}px, ${viewPill.y}px)`, width: viewPill.width, height: viewPill.height }} />}
          {([
            { value: 'board', icon: KanbanSquare, label: 'Kanban' },
            { value: 'list', icon: List, label: 'List' },
          ] as const).map(option => (
            <button
              key={option.value}
              type="button"
              data-pill-value={option.value}
              onPointerEnter={() => onViewPrefetch?.(option.value)}
              onFocus={() => onViewPrefetch?.(option.value)}
              onClick={() => onViewChange(option.value)}
              aria-label={`${option.label} view`}
              title={`${option.label} view`}
              className={cn(
                'relative z-[1] flex h-7 w-auto items-center justify-center gap-[7px] rounded-[9px] border border-transparent px-3 text-[13px] leading-[19.5px]',
                view === option.value
                  ? cn('text-[#15201c]', !viewPill && 'bg-[#fdfdfa] shadow-[0_1px_2px_#15201c1a,0_0_0_1px_#d6dad0]')
                  : 'bg-transparent text-[#66726c]',
              )}
            >
              <option.icon className="h-4 w-4 shrink-0 max-sm:h-3.5 max-sm:w-3.5" />
              <span className="shrink-0">{option.label}</span>
            </button>
          ))}
        </div>
        {action && <div className="ml-auto">{action}</div>}
      </div>

      <div className="task-filters-panel relative z-30 flex flex-nowrap items-center gap-2 overflow-x-auto sm:flex-wrap lg:flex-nowrap max-sm:overflow-visible max-sm:gap-1 max-sm:pb-1">
        <div className="w-full shrink-0 max-sm:w-[min(28vw,124px)] max-sm:min-w-[104px] sm:w-60 sm:max-lg:w-44">
          <DebouncedSearchInput
            placeholder="Search title or GP-1024…"
            className="w-full"
            inputClassName="w-full !text-[13px] !leading-[19.5px] max-sm:h-8 max-sm:pl-7 max-sm:pr-1.5 max-sm:!text-[10px]"
            ariaLabel="Search tasks"
            value={searchInput}
            onValueChange={onSearchInput}
            onSearch={onSearch}
          />
        </div>
        <div className="contents sm:flex sm:min-w-0 sm:flex-1 sm:flex-wrap sm:items-center sm:justify-end sm:gap-2 lg:flex-nowrap">
          {filtered && (
            <button
              type="button"
              onClick={onClearFilters}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 max-sm:h-8 max-sm:px-1.5 max-sm:text-[10px]"
            >
              <X className="h-4 w-4" /> Clear filters
            </button>
          )}
          {view === 'list' && (
            <div className="inline-block w-fit">
              <SearchableSelect
                id="task-status-filter"
                filterDropdown
                compactOptions
                optionTextClassName="!w-[calc(100%-10px)] !text-xs !pl-2"
                optionListClassName="w-[calc(100%+10px)]"
                searchInputClassName="!h-8 !text-xs"
                dropdownMinWidth={190}
                className={`${select} !w-fit whitespace-nowrap`}
                selectedOptionClassName={selectedOptionClassName}
                selectedCheckClassName={selectedCheckClassName}
                aria-label="Status"
                value={status}
                onChange={event => onStatusChange(event.target.value)}
              >
                <option value="active">Not completed</option>
                <option value="all">All statuses</option>
                {TASK_STATUS_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </SearchableSelect>
            </div>
          )}
          {showClientFilter && onClientChange && (
            <div className="inline-block w-fit">
              <SearchableSelect
                id="task-client-filter"
                filterDropdown
                optionTextClassName="!text-xs"
                optionListClassName="space-y-1"
                searchInputClassName="!h-8 !text-xs"
                className={`${select} !w-fit whitespace-nowrap`}
                aria-label="Client"
                searchable
                compactOptions
                searchPlaceholder="Search clients..."
                dropdownMinWidth={260}
                dropdownMaxHeight={240}
                value={client}
                selectedOptionClassName={selectedOptionClassName}
                selectedCheckClassName={selectedCheckClassName}
                options={clientOptions}
                onOpen={onClientFilterOpen}
                onChange={event => onClientChange(event.target.value)}
              />
            </div>
          )}
          {showAssigneeFilter && scope !== 'mine' && onAssigneeChange && (
            <div className="inline-block w-fit">
              <SearchableSelect
                id="task-assignee-filter"
                filterDropdown
                optionTextClassName="!text-xs"
                searchInputClassName="!h-8 !text-xs"
                className={`${select} !w-fit whitespace-nowrap`}
                aria-label="Assignee"
                searchable
                denseOptions
                searchPlaceholder="Search assignees..."
                dropdownMinWidth={190}
                dropdownMaxHeight={240}
                dropdownHeading="Assigned to"
                dropdownHeadingClassName="!px-0"
                value={assignee}
                selectedOptionClassName={selectedOptionClassName}
                selectedCheckClassName={selectedCheckClassName}
                options={staffOptions('Any assignee', people.filter(person =>
                  person.value !== 'none'
                  && person.value !== 'unassigned'
                  && person.label.trim().toLowerCase() !== 'unassigned',
                ), UserRound)}
                onChange={event => onAssigneeChange(event.target.value)}
              />
            </div>
          )}
          {showAssignedByFilter && scope === 'all' && onAssignedByChange && (
            <div className="inline-block w-fit">
              <SearchableSelect
                id="task-assigner-filter"
                filterDropdown
                optionTextClassName="!text-xs"
                searchInputClassName="!h-8 !text-xs"
                className={`${select} !w-fit whitespace-nowrap`}
                aria-label="Assigned by"
                searchable
                denseOptions
                searchPlaceholder="Search assigners..."
                dropdownMinWidth={230}
                dropdownMaxHeight={240}
                dropdownHeading="Assigned by"
                value={assignedBy}
                selectedOptionClassName={selectedOptionClassName}
                selectedCheckClassName={selectedCheckClassName}
                options={staffOptions('Any assigner', assigners, UserRound)}
                onChange={event => onAssignedByChange(event.target.value)}
              />
            </div>
          )}
          {showDepartmentFilter && <div className="inline-block w-fit">
            <SearchableSelect
              id="task-department-filter"
              filterDropdown
              compactOptions
              optionTextClassName="!text-xs"
              optionListClassName="space-y-1"
              searchInputClassName="!h-8 !text-xs"
              dropdownMinWidth={220}
              className={`${select} !w-fit whitespace-nowrap`}
              selectedOptionClassName={selectedOptionClassName}
              selectedCheckClassName={selectedCheckClassName}
              aria-label="Department"
              searchable
              searchPlaceholder="Search departments..."
              value={department}
              options={departmentOptions}
              onChange={event => onDepartmentChange(event.target.value)}
            />
          </div>}
          <div className="inline-block w-fit">
            <div className="relative z-40" ref={calendarRef}>
              <button
                type="button"
                aria-label={due ? `Filter by ${dateBy === 'assigned' ? 'assigned' : dateBy === 'completed' ? 'completion' : 'due'} date: ${format(new Date(`${due}T00:00:00`), 'dd MMM yyyy')}` : 'Filter by date'}
                aria-haspopup="dialog"
                aria-expanded={calendarOpen}
                onClick={() => {
                  if (calendarOpen) closeCalendar()
                  else {
                    if (calendarCloseTimerRef.current) clearTimeout(calendarCloseTimerRef.current)
                    setCalendarClosing(false)
                    setCalendarOpen(true)
                  }
                }}
                className="form-field task-filter-select flex h-9 w-fit whitespace-nowrap !justify-start items-center gap-2 rounded-xl px-2.5 py-1 text-left !text-xs text-slate-700 [&>.task-filter-date-label]:!flex-none max-sm:h-8 max-sm:gap-1 max-sm:rounded-xl max-sm:px-2 max-sm:!text-[10px]"
              >
                <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-700" />
                 <span className="task-filter-date-label min-w-0 flex-1 truncate"><span className="max-sm:hidden">{due ? format(new Date(`${due}T00:00:00`), 'dd MMM yyyy') : 'Date'}</span><span className="hidden max-sm:inline">{due ? format(new Date(`${due}T00:00:00`), 'dd MMM') : 'Date'}</span></span>
                <ChevronDown aria-hidden="true" className={cn('h-3.5 w-3.5 shrink-0 text-slate-700 transition-transform duration-200 ease-out motion-reduce:transition-none max-sm:h-3 max-sm:w-3', calendarOpen && !calendarClosing && 'rotate-180')} />
              </button>
              {(calendarOpen || calendarClosing) && calendarPosition && (
                <div ref={datePanelRef} role="dialog" aria-label="Choose task date" popover="manual" style={{ position: 'fixed', top: calendarPosition.top, left: calendarPosition.left }} className="date-filter-dropdown-panel filter-dropdown-panel fixed z-[100] w-[360px] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-[var(--crm-surface)] p-4">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A]">Date filter</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">Choose the field, range, and date</p>
                    </div>
                    <CalendarDays aria-hidden="true" className="h-5 w-5 text-[#045E80]" />
                  </div>
                  <div className="space-y-3">
                    <label className="form-field-label !text-xs">
                      Date type
                      <span className={cn('relative mt-1.5 block rounded-lg bg-[#FDFDFA]', (!draftRange || draftRange !== 'custom') && 'bg-[#F6F7F3]')}>
                        <button type="button" aria-haspopup="listbox" aria-expanded={dateTypeOpen} onClick={() => setDateTypeOpen(open => !open)} className="form-field flex h-9 w-full items-center justify-between rounded-lg px-2.5 text-left text-xs font-normal">
                          <span className={cn(!draftDateBy && 'text-slate-500')}>{draftDateBy === 'due' ? 'Due date' : draftDateBy === 'assigned' ? 'Assigned date' : draftDateBy === 'completed' ? 'Completion date' : 'Select type'}</span>
                          <ChevronDown aria-hidden="true" className="h-4 w-4 text-slate-500" />
                        </button>
                        {dateTypeOpen && (
                          <div role="listbox" aria-label="Date type" className="filter-dropdown-panel absolute left-0 right-0 top-10 z-20 overflow-hidden rounded-lg border border-slate-200 bg-[var(--crm-surface)] p-1 shadow-lg">
                            {[
                              { value: '', label: 'Select type' },
                              { value: 'due', label: 'Due date' },
                              { value: 'assigned', label: 'Assigned date' },
                              { value: 'completed', label: 'Completion date' },
                            ].map(option => (
                              <button key={option.value || 'empty'} type="button" role="option" aria-selected={draftDateBy === option.value} onClick={() => { setDraftDateBy(option.value as '' | 'due' | 'assigned' | 'completed'); setDateTypeOpen(false) }} className={cn('flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors', draftDateBy === option.value ? 'bg-[var(--crm-panel)] font-normal text-[var(--crm-ink)]' : 'bg-[var(--crm-surface)] text-[var(--crm-ink)] hover:bg-[var(--crm-app-bg)]')}>
                                <span>{option.label}</span>
                                {draftDateBy === option.value && <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--crm-review)]" />}
                              </button>
                            ))}
                          </div>
                        )}
                      </span>
                    </label>
                    <fieldset>
                      <legend className="form-field-label !mb-0 !text-xs">Select date range</legend>
                      <div className="mt-1.5 grid grid-cols-4 gap-2 max-sm:grid-cols-2">
                        {[
                          { value: 'today', label: 'Today' },
                          { value: 'tomorrow', label: 'Tomorrow' },
                          { value: 'week', label: 'This week' },
                          { value: 'custom', label: 'Custom date' },
                        ].map(option => (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={draftRange === option.value}
                            onClick={() => {
                              setDraftRange(option.value)
                              if (option.value === 'today') setDraftDate(format(new Date(), 'ddMMyyyy'))
                              else if (option.value === 'tomorrow') setDraftDate(format(addDays(new Date(), 1), 'ddMMyyyy'))
                              else if (option.value === 'week') setDraftDate(format(new Date(), 'ddMMyyyy'))
                              else setDraftDate('')
                            }}
                            className={cn(
                              'h-8 rounded-lg border px-1 text-[10px] font-medium transition-colors',
                              draftRange === option.value
                                ? 'border-[#045E80] bg-[#045E80] text-white'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-[#7DB4C7] hover:text-[#034C68]',
                            )}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                    <label className="form-field-label !text-xs">
                      Date
                      <TaskDateField
                        value={draftDate}
                        onChange={setDraftDate}
                        disabled={!draftRange}
                        readOnly={draftRange !== 'custom'}
                      />
                    </label>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <button type="button" disabled={!due} onClick={() => { onDateFilterClear?.(); closeCalendar() }} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40">Clear</button>
                    <button type="button" disabled={!canApplyDateFilter} onClick={() => { const iso = format(parsedDraftDate, 'yyyy-MM-dd'); (onDateFilterApply ? onDateFilterApply(draftDateBy as 'due' | 'assigned' | 'completed', iso) : (onDateByChange?.(draftDateBy as 'due' | 'assigned' | 'completed'), onDueChange(iso))); closeCalendar() }} className="rounded-lg bg-[#045E80] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#034C68] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400">Apply</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
