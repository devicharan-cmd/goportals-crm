import { parsePhoneNumber } from 'react-phone-number-input'

/** Keep E.164 storage intact while separating the calling code in read-only UI. */
export function formatMobilePhoneForDisplay(value: string | null | undefined): string {
  const phone = value?.trim()
  if (!phone) return '—'

  const parsed = parsePhoneNumber(phone)
  return parsed ? `+${parsed.countryCallingCode} ${parsed.nationalNumber}` : phone
}
