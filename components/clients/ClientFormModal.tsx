'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Modal } from '@/components/ui/modal'
import { Button } from '@/components/ui/button'
import { Alert, Field } from '@/components/ui/primitives'
import { HealthBar } from '@/components/clients/HealthBar'
import { MarketplacePlatformSelect } from '@/components/shared/Marketplace'
import { AddressPicker, EMPTY_ADDRESS, type AddressValue } from '@/components/shared/AddressPicker'
import { SearchableSelect } from '@/components/shared/SearchableSelect'
import { errorMessage } from '@/lib/utils'
import type { BillingType, Client, ClientInternal, Platform, Service } from '@/types/database'
import { InternationalPhoneField } from '@/components/shared/InternationalPhoneField'
import { isValidPhoneNumber } from 'react-phone-number-input'
import { TimezoneSelect } from '@/components/shared/TimezoneSelect'
import { isValidTimeZone } from '@/lib/contact'
import { useSingleFlight } from '@/components/shared/useSingleFlight'

let draftKeySeq = 0
const newDraftKey = () => `d${++draftKeySeq}`

type AccountDraft = { key: string; platform_id: string; account_name: string; seller_id: string }
type ServiceDraft = { key: string; service_id: string; custom_name: string; account_key: string; price: string; billing_type: BillingType }
type ClientField = 'company_name' | 'contact_name' | 'contact_email' | 'contact_phone' | 'timezone' | 'gstin' | 'whatsapp_group_link' | 'address_line' | 'city' | 'state' | 'postal_code' | 'country'
type ClientFieldErrors = Partial<Record<ClientField, string>>

const EMAIL_PATTERN = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i
const PERSON_NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M} .’'-]*$/u
const COMPANY_NAME_PATTERN = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} &+.,'’()/#-]*$/u
const LOCATION_PATTERN = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .,'’()/-]*$/u
const POSTAL_CODE_PATTERN = /^[A-Z0-9](?:[A-Z0-9 -]{0,10}[A-Z0-9])?$/i
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i

function validateClientForm(form: {
  company_name: string; contact_name: string; contact_email: string; contact_phone: string
  timezone: string; gstin: string; whatsapp_group_link: string; send_invite: boolean
}, address: AddressValue, isEdit: boolean): ClientFieldErrors {
  const errors: ClientFieldErrors = {}
  const companyName = form.company_name.trim()
  const contactName = form.contact_name.trim()
  const email = form.contact_email.trim()
  const phone = form.contact_phone.trim()
  const addressLine = address.address_line.trim()
  const city = address.city.trim()
  const state = address.state.trim()
  const postalCode = address.postal_code.trim()
  const country = address.country.trim()

  if (!companyName) errors.company_name = 'Enter the company or brand name.'
  else if (companyName.length > 160 || !COMPANY_NAME_PATTERN.test(companyName)) errors.company_name = 'Enter a valid company or brand name.'

  if (!contactName) errors.contact_name = 'Enter the contact name.'
  else if (contactName.length > 100 || !PERSON_NAME_PATTERN.test(contactName)) errors.contact_name = 'Use letters, spaces, apostrophes, periods, or hyphens for the contact name.'

  if (!email && !isEdit && form.send_invite) errors.contact_email = 'Enter an email address to send the portal invite.'
  else if (email && (email.length > 254 || !EMAIL_PATTERN.test(email))) errors.contact_email = 'Enter a valid email address.'

  if (!phone) errors.contact_phone = 'Enter the mobile number and select its country calling code.'
  else if (!phone.startsWith('+')) errors.contact_phone = 'Select a country calling code, then enter the mobile number.'
  else if (!isValidPhoneNumber(phone)) errors.contact_phone = 'Enter a valid mobile number for the selected country code.'

  if (!form.timezone.trim() || !isValidTimeZone(form.timezone)) errors.timezone = 'Select a valid timezone.'

  const gstin = form.gstin.trim()
  if (gstin && !GSTIN_PATTERN.test(gstin)) errors.gstin = 'Enter a valid 15-character GSTIN.'
  const whatsappLink = form.whatsapp_group_link.trim()
  if (whatsappLink) {
    try {
      const parsed = new URL(whatsappLink)
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid protocol')
    } catch {
      errors.whatsapp_group_link = 'Enter a valid WhatsApp group URL starting with https://.'
    }
  }

  if (!addressLine) errors.address_line = 'Enter the company address.'
  else if (addressLine.length > 200 || !/[\p{L}\p{M}\p{N}]/u.test(addressLine) || !/^[\p{L}\p{M}\p{N} .,#'’()/-]+$/u.test(addressLine)) errors.address_line = 'Enter a valid address line.'
  if (!city) errors.city = 'Enter the city.'
  else if (city.length > 80 || !LOCATION_PATTERN.test(city)) errors.city = 'Enter a valid city.'
  if (!state) errors.state = 'Enter the state or region.'
  else if (state.length > 80 || !LOCATION_PATTERN.test(state)) errors.state = 'Enter a valid state or region.'
  if (!postalCode) errors.postal_code = 'Enter the postal code.'
  else if (postalCode.length > 12 || !POSTAL_CODE_PATTERN.test(postalCode)) errors.postal_code = 'Enter a valid postal code (up to 12 letters, numbers, spaces, or hyphens).'
  if (!country) errors.country = 'Enter the country.'
  else if (country.length > 80 || !LOCATION_PATTERN.test(country)) errors.country = 'Enter a valid country.'
  return errors
}

/**
 * Create or edit a client as a Super Admin or Manager. Creating also lets the manager decide the
 * e-commerce accounts, services and price right away — the client only ever sees
 * these as read-only, in the agreement they accept at onboarding (never a picker).
 * Editing existing accounts/services/pricing happens on the client detail page instead.
 */
export function ClientFormModal({
  client, internal, canEditInternal, platforms: initialPlatforms, services: initialServices,
}: { client?: Client; internal?: ClientInternal | null; canEditInternal: boolean; platforms?: Platform[]; services?: Service[] }) {
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  const runOnce = useSingleFlight()
  const isEdit = !!client
  const [open, setOpen] = useState(false)
  const [platforms, setPlatforms] = useState<Platform[]>(initialPlatforms ?? [])
  const [services, setServices] = useState<Service[]>(initialServices ?? [])
  const [loadingOptions, setLoadingOptions] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<ClientFieldErrors>({})
  const [serviceError, setServiceError] = useState('')
  const [form, setForm] = useState({
    company_name:        client?.company_name ?? '',
    gstin:               client?.gstin ?? '',
    contact_name:        client?.contact_name ?? '',
    contact_email:       client?.contact_email ?? '',
    contact_phone:       client?.contact_phone ?? '',
    timezone:            client?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'Asia/Kolkata',
    whatsapp_group_link: client?.whatsapp_group_link ?? '',
    health_score:        String(internal?.health_score ?? 70),
    contract_start:      internal?.contract_start ?? '',
    contract_end:        internal?.contract_end ?? '',
    monthly_retainer:    internal?.monthly_retainer != null ? String(internal.monthly_retainer) : '',
    notes:               internal?.notes ?? '',
    send_invite:         true,
  })
  const [accountDrafts, setAccountDrafts] = useState<AccountDraft[]>([])
  const [serviceDrafts, setServiceDrafts] = useState<ServiceDraft[]>([])
  const [address, setAddress] = useState<AddressValue>({
    address_line: client?.address_line ?? '',
    city: client?.city ?? '',
    state: client?.state ?? '',
    postal_code: client?.postal_code ?? '',
    country: client?.country ?? EMPTY_ADDRESS.country,
    latitude: client?.latitude ?? null,
    longitude: client?.longitude ?? null,
    place_id: client?.place_id ?? null,
    address_source: client?.address_source ?? null,
  })
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => {
    setForm(f => ({ ...f, [k]: v }))
    setFieldErrors(current => {
      const next = { ...current }
      delete next[k as ClientField]
      return next
    })
  }

  const addAccount = () => setAccountDrafts(d => [...d, { key: newDraftKey(), platform_id: '', account_name: '', seller_id: '' }])
  const updateAccount = (key: string, patch: Partial<AccountDraft>) => {
    setServiceError('')
    setAccountDrafts(d => d.map(a => a.key === key ? { ...a, ...patch } : a))
  }
  const removeAccount = (key: string) => {
    setAccountDrafts(d => d.filter(a => a.key !== key))
    setServiceDrafts(d => d.map(s => s.account_key === key ? { ...s, account_key: '' } : s))
  }

  const addService = () => {
    setServiceError('')
    setServiceDrafts(d => [...d, { key: newDraftKey(), service_id: '', custom_name: '', account_key: '', price: '', billing_type: 'monthly' }])
  }
  const updateService = (key: string, patch: Partial<ServiceDraft>) => {
    setServiceError('')
    setServiceDrafts(d => d.map(s => s.key === key ? { ...s, ...patch } : s))
  }
  const removeService = (key: string) => {
    setServiceError('')
    setServiceDrafts(d => d.filter(s => s.key !== key))
  }

  function openModal() {
    setOpen(true)
    // Editing an existing client does not render accounts or services. For a
    // new client, defer these master-data reads until the form is actually used.
    if (isEdit || initialPlatforms || initialServices || loadingOptions || (platforms.length > 0 && services.length > 0)) return
    setLoadingOptions(true)
    setError('')
    const supabase = createClient()
    void Promise.all([
      supabase.from('platforms').select('*').order('sort_order'),
      supabase.from('services').select('*').order('sort_order'),
    ]).then(([platformResult, serviceResult]) => {
      if (platformResult.error) throw platformResult.error
      if (serviceResult.error) throw serviceResult.error
      setPlatforms((platformResult.data ?? []) as Platform[])
      setServices((serviceResult.data ?? []) as Service[])
    }).catch(optionError => {
      setError(errorMessage(optionError))
    }).finally(() => {
      setLoadingOptions(false)
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    const nextFieldErrors = validateClientForm(form, address, isEdit)
    setFieldErrors(nextFieldErrors)
    setServiceError('')
    const firstInvalid = (['company_name', 'contact_name', 'contact_email', 'contact_phone', 'timezone', 'gstin', 'whatsapp_group_link', 'address_line', 'city', 'state', 'postal_code', 'country'] as const)
      .find(field => nextFieldErrors[field])
    if (firstInvalid) {
      const target = formRef.current?.querySelector<HTMLElement>(`[data-client-field="${firstInvalid}"]`)
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      requestAnimationFrame(() => {
        const focusTarget = firstInvalid === 'contact_phone'
          ? target?.querySelector<HTMLElement>(form.contact_phone.trim().startsWith('+') ? 'input[aria-label="Mobile number"]' : 'button[aria-label="Select phone country"]')
          : target?.matches('input, select, textarea, button') ? target : target?.querySelector<HTMLElement>('input, select, textarea, button')
        focusTarget?.focus({ preventScroll: true })
      })
      return
    }

    if (!isEdit) {
      const seen = new Set<string>()
      for (const s of serviceDrafts) {
        const svcKey = s.service_id || s.custom_name.trim().toLowerCase()
        if (!svcKey) continue
        const comboKey = `${svcKey}::${s.account_key}`
        if (seen.has(comboKey)) {
          return setServiceError('The same service is added twice for the same account (or both "whole client") — remove one before saving.')
        }
        seen.add(comboKey)
      }
    }

    setSaving(true)
    const supabase = createClient()

    const clientPayload = {
      company_name:        form.company_name.trim(),
      gstin:               form.gstin.trim() || null,
      contact_name:        form.contact_name.trim() || null,
      contact_email:       form.contact_email.trim() || null,
      contact_phone:       form.contact_phone.trim() || null,
      timezone:            form.timezone,
      whatsapp_group_link: form.whatsapp_group_link.trim() || null,
      address_line:        address.address_line.trim() || null,
      city:                address.city.trim() || null,
      state:               address.state.trim() || null,
      postal_code:         address.postal_code.trim() || null,
      country:             address.country.trim() || null,
      latitude:            address.latitude,
      longitude:           address.longitude,
      place_id:            address.place_id,
      address_source:      address.address_source,
    }

    let clientId = client?.id
    if (isEdit) {
      const { error } = await supabase.from('clients').update(clientPayload).eq('id', clientId!)
      if (error) return fail(error)
    } else {
      const { data, error } = await supabase.from('clients')
        .insert({ ...clientPayload, signup_source: 'admin_created', status: 'pending' })
        .select('id').single()
      if (error) return fail(error)
      clientId = data.id
    }

    if (canEditInternal) {
      const { error } = await supabase.from('client_internal').update({
        health_score:     Number(form.health_score) || 0,
        contract_start:   form.contract_start || null,
        contract_end:     form.contract_end || null,
        monthly_retainer: form.monthly_retainer ? Number(form.monthly_retainer) : null,
        notes:            form.notes.trim() || null,
      }).eq('client_id', clientId!)
      if (error) return fail(error)
    }

    if (!isEdit) {
      const accountIdByKey: Record<string, string> = {}
      for (const a of accountDrafts) {
        if (!a.platform_id || !a.account_name.trim()) continue
        const { data, error } = await supabase.from('ecommerce_accounts').insert({
          client_id: clientId, platform_id: a.platform_id, account_name: a.account_name.trim(), seller_id: a.seller_id.trim() || null,
        }).select('id').single()
        if (error) return fail(error)
        accountIdByKey[a.key] = data.id
      }
      for (const s of serviceDrafts) {
        if (!s.service_id && !s.custom_name.trim()) continue
        const { error } = await supabase.from('client_services').insert({
          client_id: clientId,
          service_id: s.service_id || null,
          custom_name: s.service_id ? null : s.custom_name.trim(),
          ecommerce_account_id: s.account_key ? accountIdByKey[s.account_key] ?? null : null,
          agreed_price: s.price ? Number(s.price) : null,
          billing_type: s.billing_type,
          status: 'active',
        })
        if (error) return fail(error)
      }
    }

    if (!isEdit && form.send_invite && form.contact_email.trim()) {
      const res = await fetch('/api/admin/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'client', client_id: clientId, email: form.contact_email, full_name: form.contact_name }),
      })
      if (!res.ok) {
        const data = await res.json()
        setSaving(false)
        router.push(`/clients/${clientId}`)
        router.refresh()
        return setError(`Client created, but the invite failed: ${data.error}`)
      }
    }

    setSaving(false)
    setOpen(false)
    if (!isEdit) router.push(`/clients/${clientId}`)
    router.refresh()
  }

  function fail(err: unknown) {
    setError(errorMessage(err))
    setSaving(false)
  }

  return (
    <>
      {isEdit
        ? <Button variant="secondary" size="sm" onClick={openModal}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
        : <Button size="sm" onClick={openModal}><Plus className="h-3.5 w-3.5" /> Add client</Button>}

      <Modal open={open} onClose={() => setOpen(false)} size="lg"
             title={isEdit ? 'Edit client' : 'Add a client'}
             description={isEdit ? undefined : 'Create the brand and (optionally) email its contact a portal invite.'}>
        <form ref={formRef} noValidate onSubmit={event => void runOnce('submit', () => handleSubmit(event))} className="space-y-5">
          {error && <Alert>{error}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company name" required error={fieldErrors.company_name} errorId="client-company-name-error" className="sm:col-span-2">
              <input data-client-field="company_name" className="form-field placeholder:text-[13px]" placeholder="e.g. Acme Technologies" required aria-invalid={!!fieldErrors.company_name || undefined} aria-describedby={fieldErrors.company_name ? 'client-company-name-error' : undefined} value={form.company_name} onChange={e => set('company_name', e.target.value)} />
            </Field>
            <Field label="Contact name" required error={fieldErrors.contact_name} errorId="client-contact-name-error"><input data-client-field="contact_name" className="form-field placeholder:text-[13px]" placeholder="e.g. Priya Sharma" required aria-invalid={!!fieldErrors.contact_name || undefined} aria-describedby={fieldErrors.contact_name ? 'client-contact-name-error' : undefined} value={form.contact_name} onChange={e => set('contact_name', e.target.value)} /></Field>
            <Field label="Contact email" required={!isEdit && form.send_invite} error={fieldErrors.contact_email} errorId="client-contact-email-error">
              <input data-client-field="contact_email" className="form-field placeholder:text-[13px]" type="email" placeholder="name@company.com" required={!isEdit && form.send_invite} aria-invalid={!!fieldErrors.contact_email || undefined} aria-describedby={fieldErrors.contact_email ? 'client-contact-email-error' : undefined} value={form.contact_email} onChange={e => set('contact_email', e.target.value)} />
            </Field>
            <Field label="Mobile number" required error={fieldErrors.contact_phone} errorId="client-mobile-error">
              <div data-client-field="contact_phone"><InternationalPhoneField value={form.contact_phone} onChange={value => { set('contact_phone', value); setFieldErrors(current => ({ ...current, contact_phone: undefined })) }} invalid={!!fieldErrors.contact_phone} ariaDescribedBy={fieldErrors.contact_phone ? 'client-mobile-error' : undefined} /></div>
            </Field>
            <Field label="Timezone" required error={fieldErrors.timezone} errorId="client-timezone-error">
              <div data-client-field="timezone"><TimezoneSelect value={form.timezone} onChange={value => set('timezone', value)} invalid={!!fieldErrors.timezone} ariaDescribedBy={fieldErrors.timezone ? 'client-timezone-error' : undefined} /></div>
            </Field>
            <Field label="GSTIN" error={fieldErrors.gstin} errorId="client-gstin-error"><input data-client-field="gstin" className="form-field uppercase placeholder:normal-case placeholder:text-[13px]" placeholder="15-character GSTIN" aria-invalid={!!fieldErrors.gstin || undefined} aria-describedby={fieldErrors.gstin ? 'client-gstin-error' : undefined} value={form.gstin} onChange={e => set('gstin', e.target.value)} /></Field>
            <Field label="WhatsApp group link" error={fieldErrors.whatsapp_group_link} errorId="client-whatsapp-error"><input data-client-field="whatsapp_group_link" className="form-field placeholder:text-[13px]" placeholder="Paste group invite URL" aria-invalid={!!fieldErrors.whatsapp_group_link || undefined} aria-describedby={fieldErrors.whatsapp_group_link ? 'client-whatsapp-error' : undefined} value={form.whatsapp_group_link} onChange={e => set('whatsapp_group_link', e.target.value)} /></Field>
          </div>
          <Field label="Company location">
            <AddressPicker value={address} onChange={setAddress} requiredFields errors={fieldErrors} onFieldChange={field => setFieldErrors(current => ({ ...current, [field]: undefined }))} />
          </Field>

          {!isEdit && (
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">E-commerce accounts</p>
              <p className="mb-3 text-xs text-slate-500">Shown to the client as read-only, once they accept the agreement.</p>
              {loadingOptions && <p className="mb-3 text-xs text-slate-500">Loading account options…</p>}
              {accountDrafts.map(a => (
                <div key={a.key} className="mb-2 flex flex-wrap items-center gap-2">
                  <MarketplacePlatformSelect
                    className="form-field flex h-9 w-32 items-center justify-between gap-2 py-1.5 text-sm"
                    platforms={platforms.filter(p => p.is_active)}
                    value={a.platform_id}
                    placeholder="Platform…"
                    onChange={value => updateAccount(a.key, { platform_id: value })}
                  />
                  <input className="form-field h-9 flex-1" placeholder="Account name (e.g. ABC Amazon Seller)" value={a.account_name}
                         onChange={e => updateAccount(a.key, { account_name: e.target.value })} />
                  <input className="form-field h-9 w-28" placeholder="Seller ID" value={a.seller_id} onChange={e => updateAccount(a.key, { seller_id: e.target.value })} />
                  <button type="button" onClick={() => removeAccount(a.key)} className="rounded p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-600" aria-label="Remove account">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <Button type="button" size="sm" variant="secondary" onClick={addAccount}><Plus className="h-3.5 w-3.5" /> Add account</Button>
            </div>
          )}

          {!isEdit && (
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Services & pricing</p>
              <p className="mb-3 text-xs text-slate-500">The client sees this price in the agreement — it won&apos;t change if the service&apos;s default price changes later.</p>
              {loadingOptions && <p className="mb-3 text-xs text-slate-500">Loading service options…</p>}
              {serviceError && <p role="alert" className="field-error mb-3">{serviceError}</p>}
              {serviceDrafts.map(s => (
                <div key={s.key} className="mb-2 grid grid-cols-2 items-center gap-2">
                  <div className={`col-span-2 grid gap-2 ${s.service_id ? 'grid-cols-1' : 'grid-cols-2'}`}>
                    <SearchableSelect dropdownWidth={320} className="form-field h-9 py-1.5" searchable searchPlaceholder="Search services..." value={s.service_id} onChange={e => updateService(s.key, { service_id: e.target.value })}>
                      <option value="">Service…</option>
                      {services.filter(sv => sv.is_active).map(sv => <option key={sv.id} value={sv.id}>{sv.name}</option>)}
                    </SearchableSelect>
                    {!s.service_id && (
                      <input className="form-field h-9" placeholder="…or custom name" value={s.custom_name} onChange={e => updateService(s.key, { custom_name: e.target.value })} />
                    )}
                  </div>
                  <SearchableSelect className="form-field col-span-2 h-9 py-1.5" searchable searchPlaceholder="Search accounts..." value={s.account_key} onChange={e => updateService(s.key, { account_key: e.target.value })}>
                    <option value="">Whole client</option>
                    {accountDrafts.filter(a => a.account_name.trim()).map(a => <option key={a.key} value={a.key}>{a.account_name}</option>)}
                  </SearchableSelect>
                  <input className="form-field h-9 w-24" type="number" min="0" placeholder="Price ₹" value={s.price} onChange={e => updateService(s.key, { price: e.target.value })} />
                  <SearchableSelect className="form-field h-9 w-28 py-1.5" value={s.billing_type} onChange={e => updateService(s.key, { billing_type: e.target.value as BillingType })}>
                    <option value="monthly">Monthly</option>
                    <option value="one_time">One-time</option>
                    <option value="per_task">Per task</option>
                  </SearchableSelect>
                  <button type="button" onClick={() => removeService(s.key)} className="justify-self-start rounded p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-600" aria-label="Remove service">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <Button type="button" size="sm" variant="secondary" onClick={addService}><Plus className="h-3.5 w-3.5" /> Add service</Button>
            </div>
          )}

          {canEditInternal && (
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Internal — never shown to the client</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Monthly retainer (₹)"><input className="form-field" type="number" min="0" value={form.monthly_retainer} onChange={e => set('monthly_retainer', e.target.value)} /></Field>
                <Field label="Health score" className="sm:col-span-2">
                  <HealthBar score={Number(form.health_score) || 0} />
                  <input type="range" min="0" max="100" value={form.health_score}
                         onChange={e => set('health_score', e.target.value)}
                         className="mt-2 w-full cursor-pointer" />
                </Field>
                <Field label="Contract start"><input className="form-field" type="date" value={form.contract_start} onChange={e => set('contract_start', e.target.value)} /></Field>
                <Field label="Contract end"><input className="form-field" type="date" value={form.contract_end} onChange={e => set('contract_end', e.target.value)} /></Field>
                <Field label="Notes" className="sm:col-span-2"><textarea className="form-field min-h-[70px]" value={form.notes} onChange={e => set('notes', e.target.value)} /></Field>
              </div>
            </div>
          )}

          {!isEdit && (
            <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
              <input type="checkbox" checked={form.send_invite} onChange={e => set('send_invite', e.target.checked)}
                     className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#045E80]" />
              <span className="text-sm text-slate-700">
                <span className="font-semibold">Email a portal invite to the contact</span>
                <span className="block text-slate-500">They set a password, accept the agreement, and can raise tickets — no approval step needed.</span>
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>{isEdit ? 'Save changes' : 'Create client'}</Button>
          </div>
        </form>
      </Modal>
    </>
  )
}
