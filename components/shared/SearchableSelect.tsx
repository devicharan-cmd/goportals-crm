'use client'

import { Children, isValidElement, useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search } from 'lucide-react'
import { rafThrottle } from '@/lib/raf-throttle'
import { cn } from '@/lib/utils'

type OptionProps = { value?: string | number; children?: ReactNode; disabled?: boolean }
type SelectOption = { value: string; label: string; disabled: boolean }
type DisplayOption = SelectOption & { content?: ReactNode; selectedContent?: ReactNode }
type SelectValueChangeEvent = { target: { value: string }; currentTarget: { value: string } }
type DropdownPosition = { left: number; top: number; width: number; maxHeight: number; openBelow: boolean }
type RichSelectOption = { value: string; label: ReactNode; text: string; selectedLabel?: ReactNode; disabled?: boolean }

function optionLabel(children: ReactNode): string {
  return Children.toArray(children).map(child => {
    if (typeof child === 'string' || typeof child === 'number') return String(child)
    return ''
  }).join('')
}

function getOptions(children: ReactNode): SelectOption[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<OptionProps>(child) || child.type !== 'option') return []
    const label = optionLabel(child.props.children)
    return [{
      value: String(child.props.value ?? label),
      label,
      disabled: !!child.props.disabled,
    }]
  })
}

export function SearchableSelect({
  children,
  value: controlledValue,
  defaultValue,
  onChange,
  name,
  className,
  placeholder,
  searchable = false,
  searchPlaceholder = 'Search options...',
  emptyMessage = 'No options found.',
  disabled = false,
  required = false,
  id,
  options: richOptions,
  dropdownMinWidth,
  dropdownWidth,
  dropdownAlign = 'left',
  dropdownMaxHeight = 320,
  dropdownHeading,
  dropdownHeadingClassName,
  dropdownHeadingDivider = false,
  dropdownFooter,
  keepOpenOnSelect,
  hideChevron = false,
  onClose,
  onOpen,
  compactOptions = false,
  denseOptions = false,
  initialOptionLimit,
  filterDropdown = false,
  optionTextClassName,
  optionListClassName,
  searchInputClassName,
  selectedOptionClassName,
  selectedCheckClassName,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}: {
  children?: ReactNode
  value?: string
  defaultValue?: string
  onChange?: (event: SelectValueChangeEvent) => void
  name?: string
  className?: string
  placeholder?: string
  searchable?: boolean
  searchPlaceholder?: string
  emptyMessage?: string
  disabled?: boolean
  required?: boolean
  id?: string
  options?: RichSelectOption[]
  dropdownMinWidth?: number
  /** Optional fixed menu width; useful when the control itself is wider than its options. */
  dropdownWidth?: number
  /** Align the opened menu with the left or right edge of its control. */
  dropdownAlign?: 'left' | 'right'
  dropdownMaxHeight?: number
  dropdownHeading?: string
  dropdownHeadingClassName?: string
  dropdownHeadingDivider?: boolean
  dropdownFooter?: ReactNode
  keepOpenOnSelect?: (value: string) => boolean
  hideChevron?: boolean
  onClose?: () => void
  onOpen?: () => void
  compactOptions?: boolean
  denseOptions?: boolean
  /** Limit the unfiltered menu while keeping every option available through search. */
  initialOptionLimit?: number
  /** Use the shared filter-menu surface and selection colors. */
  filterDropdown?: boolean
  optionTextClassName?: string
  optionListClassName?: string
  searchInputClassName?: string
  selectedOptionClassName?: string
  selectedCheckClassName?: string
  'aria-label'?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}) {
  const generatedId = useId()
  const controlId = id ?? `searchable-select-${generatedId}`
  const options = useMemo<DisplayOption[]>(() => richOptions
    ? richOptions.map(option => ({
        value: option.value,
        label: option.text,
        content: option.label,
        selectedContent: option.selectedLabel,
        disabled: !!option.disabled,
      }))
    : getOptions(children).map(option => ({ ...option, selectedContent: undefined })),
  [children, richOptions])
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue ?? options[0]?.value ?? '')
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const [search, setSearch] = useState('')
  const [validationError, setValidationError] = useState(false)
  const [position, setPosition] = useState<DropdownPosition | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const value = controlledValue ?? uncontrolledValue
  const selected = options.find(option => option.value === value)
  const filteredOptions = useMemo(() => {
    const query = search.trim().toLowerCase()
    return query ? options.filter(option => `${option.label} ${option.value}`.toLowerCase().includes(query)) : options
  }, [options, search])
  const visibleOptions = initialOptionLimit !== undefined && !search.trim()
    ? filteredOptions.slice(0, initialOptionLimit)
    : filteredOptions

  const closeDropdown = useCallback(() => {
    if (!open) return
    setClosing(true)
    onClose?.()
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    closeTimerRef.current = setTimeout(() => {
      setOpen(false)
      setClosing(false)
      setPosition(null)
      closeTimerRef.current = null
    }, 200)
  }, [onClose, open])

  useLayoutEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
  }, [])

  useLayoutEffect(() => {
    if (!open) {
      setSearch('')
      return
    }

    const updatePosition = () => {
      const button = buttonRef.current
      if (!button) return
      const dialog = button.closest<HTMLElement>('[role="dialog"]')
      const dialogRect = dialog?.getBoundingClientRect()
      const buttonRect = button.getBoundingClientRect()
      const boundsTop = Math.max(8, dialogRect?.top ?? 0) + 8
      const boundsBottom = Math.min(window.innerHeight - 8, dialogRect?.bottom ?? window.innerHeight) - 8
      const preferredWidth = dropdownWidth ?? Math.max(buttonRect.width, dropdownMinWidth ?? 0)
      const width = Math.min(preferredWidth, window.innerWidth - 16)
      const preferredLeft = dropdownAlign === 'right' ? buttonRect.right - width : buttonRect.left
      const left = Math.min(Math.max(preferredLeft, 8), window.innerWidth - width - 8)
      const availableBelow = Math.max(0, boundsBottom - buttonRect.bottom - 8)
      const availableAbove = Math.max(0, buttonRect.top - boundsTop - 8)
      const openBelow = availableBelow >= availableAbove
      const maxHeight = Math.min(dropdownMaxHeight, openBelow ? availableBelow : availableAbove)
      setPosition({ left, top: openBelow ? buttonRect.bottom + 8 : buttonRect.top - maxHeight - 8, width, maxHeight, openBelow })
    }

    updatePosition()
    const schedulePosition = rafThrottle(updatePosition)
    const frame = searchable ? window.requestAnimationFrame(() => searchRef.current?.focus()) : undefined
    window.addEventListener('resize', schedulePosition)
    window.addEventListener('scroll', schedulePosition, true)
    return () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame)
      schedulePosition.cancel()
      window.removeEventListener('resize', schedulePosition)
      window.removeEventListener('scroll', schedulePosition, true)
    }
  }, [dropdownAlign, dropdownMaxHeight, dropdownMinWidth, dropdownWidth, open, searchable])

  useLayoutEffect(() => {
    if (!open || !position || position.openBelow) return
    const button = buttonRef.current
    const dropdown = dropdownRef.current
    if (!button || !dropdown) return
    const top = button.getBoundingClientRect().top - dropdown.getBoundingClientRect().height - 8
    setPosition(current => current && current.top !== top ? { ...current, top } : current)
  }, [open, position])

  useLayoutEffect(() => {
    const dropdown = dropdownRef.current as (HTMLElement & { showPopover?: () => void; hidePopover?: () => void }) | null
    if (!dropdown) return
    if (open && position) dropdown.showPopover?.()
    else dropdown.hidePopover?.()
  }, [open, position])

  useLayoutEffect(() => {
    if (!open) return
    function closeOnOutsideClick(event: MouseEvent) {
      const target = event.target
      if (!(target instanceof Node)) return
      if (buttonRef.current?.contains(target) || dropdownRef.current?.contains(target)) return
      closeDropdown()
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        closeDropdown()
        onClose?.()
      }
    }
    document.addEventListener('mousedown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [closeDropdown, onClose, open])

  function choose(nextValue: string) {
    if (controlledValue === undefined) setUncontrolledValue(nextValue)
    setValidationError(false)
    onChange?.({ target: { value: nextValue }, currentTarget: { value: nextValue } })
    if (!keepOpenOnSelect?.(nextValue)) closeDropdown()
  }

  return (
    <>
      {name && <input type="hidden" name={name} value={value} />}
      {required && (
        <select
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          disabled={disabled}
          onChange={() => undefined}
          onInvalid={event => {
            event.preventDefault()
            setValidationError(true)
            buttonRef.current?.focus()
          }}
          className="pointer-events-none absolute h-px w-px opacity-0"
        >
          {children}
        </select>
      )}
      <button
        ref={buttonRef}
        id={controlId}
        type="button"
        role="combobox"
        disabled={disabled}
        className={cn(
          'form-field flex h-9 w-full items-center justify-between gap-2 rounded-xl text-left text-sm focus:!shadow-none focus:!ring-0 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-50',
          (ariaInvalid || validationError) && 'border-red-500 focus:border-red-500 focus:ring-red-100',
          className,
        )}
        aria-label={ariaLabel}
        aria-controls={`${controlId}-options`}
        aria-invalid={ariaInvalid || validationError}
        aria-describedby={ariaDescribedBy}
        aria-required={required}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (open) {
            closeDropdown()
          } else {
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
            setClosing(false)
            setOpen(true)
            onOpen?.()
          }
        }}
      >
        <span className="min-w-0 flex-1 truncate">{selected ? (selected.selectedContent ?? selected.content ?? selected.label) : placeholder || ''}</span>
        {!hideChevron && <ChevronDown aria-hidden="true" className={cn('h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ease-out motion-reduce:transition-none', open && !closing && 'rotate-180')} />}
      </button>
      {validationError && <span className="sr-only">Please select an option.</span>}
      {(open || closing) && position && typeof document !== 'undefined' && createPortal(
        <div
          ref={dropdownRef}
          popover="manual"
          data-closing={closing || undefined}
          className={cn('filter-dropdown-panel fixed z-[1200] flex flex-col overflow-hidden rounded-xl border border-slate-200 p-2 shadow-xl', filterDropdown ? 'bg-[var(--crm-surface)]' : 'bg-white')}
          style={{ left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight }}
        >
          {dropdownHeading && (
            <p className={cn('px-3 pb-2 pt-1 text-sm font-medium text-slate-600', dropdownHeadingClassName, dropdownHeadingDivider && 'mb-1 border-b border-slate-100 pb-2')}>{dropdownHeading}</p>
          )}
          {searchable && (
            <div className="relative mb-2">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchRef}
                type="search"
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder={searchPlaceholder}
                aria-label={ariaLabel ? `${ariaLabel} search` : searchPlaceholder}
                className={cn('search-input-with-icon h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 text-sm text-slate-800 outline-none transition focus:border-[#0A6F94] focus:bg-white focus:shadow-none focus:ring-0', searchInputClassName)}
              />
            </div>
          )}
          <div
            id={`${controlId}-options`}
            role="listbox"
            aria-label={ariaLabel}
            className={cn(compactOptions ? 'space-y-2' : 'space-y-1', 'overflow-y-auto', optionListClassName)}
            style={{ maxHeight: Math.max(0, position.maxHeight - (searchable ? 60 : 8) - (dropdownHeading ? 28 : 0) - (dropdownFooter ? 72 : 0)) }}
          >
            {visibleOptions.map(option => {
              const active = option.value === value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  disabled={option.disabled}
                  onClick={() => choose(option.value)}
                  className={cn(
                    cn('flex w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50', filterDropdown && 'cursor-pointer disabled:cursor-not-allowed', optionTextClassName, compactOptions || denseOptions ? 'py-1' : 'py-2'),
                    active
                      ? cn(
                          filterDropdown ? 'font-normal' : 'font-medium',
                          selectedOptionClassName ?? (filterDropdown
                            ? 'bg-[var(--crm-panel)] text-[var(--crm-ink)]'
                            : 'bg-[#EAF4F8] text-[#034C68]'),
                        )
                      : filterDropdown
                        ? 'bg-[var(--crm-surface)] text-[var(--crm-ink)] hover:bg-[var(--crm-app-bg)] hover:text-[var(--crm-ink)]'
                        : 'text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <span className="min-w-0 flex-1 text-left whitespace-nowrap">{option.content ?? <span className="block whitespace-nowrap">{option.label}</span>}</span>
                  {active && <Check className={cn('h-4 w-4 shrink-0', selectedCheckClassName ?? (filterDropdown ? 'text-[var(--crm-review)]' : 'text-[#045E80]'))} />}
                </button>
              )
            })}
            {filteredOptions.length === 0 && <p className="px-3 py-4 text-center text-sm text-slate-500">{emptyMessage}</p>}
          </div>
          {dropdownFooter && <div className="mt-2 shrink-0 border-t border-slate-100 pt-2">{dropdownFooter}</div>}
        </div>,
        document.body,
      )}
    </>
  )
}
