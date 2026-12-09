'use client'

import { Field } from '@/components/ui/primitives'
import type { AddressInputMethod } from '@/types/database'

export type AddressValue = {
  address_line: string
  city: string
  state: string
  postal_code: string
  country: string
  latitude: number | null
  longitude: number | null
  place_id: string | null
  address_source: AddressInputMethod | null
}

export const EMPTY_ADDRESS: AddressValue = {
  address_line: '', city: '', state: '', postal_code: '', country: 'India',
  latitude: null, longitude: null, place_id: null, address_source: null,
}

type AddressField = 'address_line' | 'city' | 'state' | 'postal_code' | 'country'

export function AddressPicker({ value, onChange, requiredFields = false, errors, onFieldChange }: {
  value: AddressValue
  onChange: (v: AddressValue) => void
  requiredFields?: boolean
  errors?: Partial<Record<AddressField, string>>
  onFieldChange?: (field: AddressField) => void
}) {
  function update(field: AddressField, nextValue: string) {
    onChange({ ...value, [field]: nextValue, address_source: 'manual' })
    onFieldChange?.(field)
  }

  return (
    <div className="space-y-3">
      <Field label="Street address" required error={errors?.address_line} errorId="client-address-line-error">
        <input data-client-field="address_line" className="form-field placeholder:text-[13px]" placeholder="Office no., building, street, or area" required aria-invalid={!!errors?.address_line || undefined} aria-describedby={errors?.address_line ? 'client-address-line-error' : undefined} value={value.address_line}
               onChange={e => update('address_line', e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="City" required={requiredFields} error={errors?.city} errorId="client-city-error"><input data-client-field="city" className="form-field placeholder:text-[13px]" placeholder="e.g. Mumbai" required={requiredFields} aria-invalid={!!errors?.city || undefined} aria-describedby={errors?.city ? 'client-city-error' : undefined} value={value.city} onChange={e => update('city', e.target.value)} /></Field>
        <Field label="State" required={requiredFields} error={errors?.state} errorId="client-state-error"><input data-client-field="state" className="form-field placeholder:text-[13px]" placeholder="e.g. Maharashtra" required={requiredFields} aria-invalid={!!errors?.state || undefined} aria-describedby={errors?.state ? 'client-state-error' : undefined} value={value.state} onChange={e => update('state', e.target.value)} /></Field>
        <Field label="Postal code" required={requiredFields} error={errors?.postal_code} errorId="client-postal-code-error"><input data-client-field="postal_code" className="form-field placeholder:text-[13px]" placeholder="e.g. 400001" required={requiredFields} aria-invalid={!!errors?.postal_code || undefined} aria-describedby={errors?.postal_code ? 'client-postal-code-error' : undefined} value={value.postal_code} onChange={e => update('postal_code', e.target.value)} /></Field>
        <Field label="Country" required={requiredFields} error={errors?.country} errorId="client-country-error"><input data-client-field="country" className="form-field placeholder:text-[13px]" placeholder="e.g. India" required={requiredFields} aria-invalid={!!errors?.country || undefined} aria-describedby={errors?.country ? 'client-country-error' : undefined} value={value.country} onChange={e => update('country', e.target.value)} /></Field>
      </div>
    </div>
  )
}
