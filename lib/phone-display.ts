import { parsePhoneNumberFromString } from 'libphonenumber-js'

export function getMobilePhoneDisplayParts(value: string | null | undefined): { countryCallingCode: string; nationalNumber: string } | null {
  const phone = value?.trim()
  if (!phone) return null

  const parsed = parsePhoneNumberFromString(phone)
  return parsed ? { countryCallingCode: parsed.countryCallingCode, nationalNumber: parsed.nationalNumber } : null
}

/** Keep E.164 storage intact while separating the calling code in read-only UI. */
export function formatMobilePhoneForDisplay(value: string | null | undefined): string {
  const phone = value?.trim()
  if (!phone) return '—'

  const parts = getMobilePhoneDisplayParts(phone)
  return parts ? `+${parts.countryCallingCode} ${parts.nationalNumber}` : phone
}
