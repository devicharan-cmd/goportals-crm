'use client'

import { useMemo } from 'react'
import { SearchableSelect } from '@/components/shared/SearchableSelect'

const FALLBACK_TIMEZONES = [
  'Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'Europe/Paris',
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'Australia/Sydney',
]
const TIMEZONE_LABELS = new Map<string, string>()

function timezoneLabel(timezone: string) {
  const cached = TIMEZONE_LABELS.get(timezone)
  if (cached) return cached

  try {
    const now = new Date()
    const getPart = (timeZoneName: 'longOffset' | 'longGeneric') => new Intl.DateTimeFormat('en', {
      timeZone: timezone,
      timeZoneName,
    }).formatToParts(now).find(part => part.type === 'timeZoneName')?.value
    const offset = getPart('longOffset') ?? 'GMT'
    const name = getPart('longGeneric') ?? timezone.replaceAll('_', ' ')
    const label = `(${offset}) ${name} (${timezone})`
    TIMEZONE_LABELS.set(timezone, label)
    return label
  } catch {
    const label = timezone.replaceAll('_', ' ')
    TIMEZONE_LABELS.set(timezone, label)
    return label
  }
}

export function TimezoneSelect({
  value,
  onChange,
  disabled = false,
  required = true,
  invalid = false,
  ariaDescribedBy,
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  required?: boolean
  invalid?: boolean
  ariaDescribedBy?: string
}) {
  const values = useMemo(() => {
    // A read-only profile needs only its current value. Avoid building and
    // hydrating hundreds of timezone options until the field is editable.
    if (disabled) return value ? [value] : []
    const intlWithTimeZones = Intl as typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] }
    const supported = typeof intlWithTimeZones.supportedValuesOf === 'function'
      ? intlWithTimeZones.supportedValuesOf('timeZone')
      : FALLBACK_TIMEZONES
    return Array.from(new Set([value, ...FALLBACK_TIMEZONES, ...supported].filter(Boolean)))
  }, [disabled, value])

  return (
    <SearchableSelect
      searchable
      filterDropdown
      compactOptions
      initialOptionLimit={10}
      searchPlaceholder="Search all timezones..."
      aria-label="Timezone"
      dropdownMaxHeight={240}
      className={`!h-[42px] rounded-xl border-slate-200 ${invalid ? '!border-red-500 !text-slate-900' : ''}`}
      value={value}
      onChange={event => onChange(event.target.value)}
      disabled={disabled}
      required={required}
      aria-invalid={invalid || undefined}
      aria-describedby={ariaDescribedBy}
    >
      <option value="">Select timezone</option>
      {values.map(timezone => <option key={timezone} value={timezone}>{timezoneLabel(timezone)}</option>)}
    </SearchableSelect>
  )
}
