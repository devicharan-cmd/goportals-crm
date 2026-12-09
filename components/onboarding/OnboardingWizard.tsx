'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, Building2, Check, FileSignature, LogOut, Plus, Store, Wrench, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Logo } from '@/components/layout/Logo'
import { Button } from '@/components/ui/button'
import { Alert, Field } from '@/components/ui/primitives'
import { Markdown } from '@/components/shared/Markdown'
import { MarketplacePlatformLabel } from '@/components/shared/Marketplace'
import { AddressPicker, EMPTY_ADDRESS, type AddressValue } from '@/components/shared/AddressPicker'
import { PLATFORM_CATEGORY_LABELS } from '@/lib/constants'
import { cn, errorMessage } from '@/lib/utils'
import type { Agreement, Client, Platform, PlatformCategory, Service } from '@/types/database'
import { InternationalPhoneField } from '@/components/shared/InternationalPhoneField'
import { TimezoneSelect } from '@/components/shared/TimezoneSelect'
import { validateMobilePhone, isValidTimeZone } from '@/lib/contact'
import { useSingleFlight } from '@/components/shared/useSingleFlight'

const STEPS = [
  { key: 'company',   label: 'Company',   icon: Building2 },
  { key: 'platforms', label: 'Platforms', icon: Store },
  { key: 'services',  label: 'Services',  icon: Wrench },
  { key: 'agreement', label: 'Agreement', icon: FileSignature },
] as const

type AccountSummary = { account_name: string; platform: { name: string } | null; status: string }
type ServiceSummary = {
  agreed_price: number | null; currency: string; billing_type: string; custom_name: string | null
  service: { name: string } | null; ecommerce_account: { account_name: string } | null
}

type Props = {
  profile: { full_name: string; email: string }
  client: Client | null
  platforms: Platform[]
  services: Service[]
  agreement: Agreement | null
  agreementLoadFailed: boolean
  agreementOnly: boolean
  initialPlatformIds: string[]
  initialServiceIds: string[]
  initialCustomServices: string[]
  myAccounts: AccountSummary[]
  myClientServices: ServiceSummary[]
}

export function OnboardingWizard(props: Props) {
  const { profile, client, platforms, services, agreement, agreementLoadFailed, agreementOnly } = props
  const router = useRouter()
  const runOnce = useSingleFlight()
  const steps = agreementOnly
    ? STEPS.filter(s => s.key === 'agreement')
    : STEPS
  const [signingOut, setSigningOut] = useState(false)
  const [step, setStep] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [company, setCompany] = useState({
    company_name:  client?.company_name ?? '',
    gstin:         client?.gstin ?? '',
    contact_name:  client?.contact_name ?? profile.full_name,
    contact_email: client?.contact_email ?? profile.email,
    contact_phone: client?.contact_phone ?? '',
    timezone: client?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'Asia/Kolkata',
  })
  const [address, setAddress] = useState<AddressValue>(client ? {
    address_line: client.address_line ?? '', city: client.city ?? '', state: client.state ?? '',
    postal_code: client.postal_code ?? '', country: client.country ?? 'India',
    latitude: client.latitude, longitude: client.longitude, place_id: client.place_id, address_source: client.address_source,
  } : EMPTY_ADDRESS)
  const [platformIds, setPlatformIds] = useState<string[]>(props.initialPlatformIds)
  const [serviceIds, setServiceIds] = useState<string[]>(props.initialServiceIds)
  const [custom, setCustom] = useState<string[]>(props.initialCustomServices)
  const [customInput, setCustomInput] = useState('')
  const [agreed, setAgreed] = useState(false)

  const byCategory = useMemo(() => {
    const groups = new Map<PlatformCategory, Platform[]>()
    platforms.forEach(p => groups.set(p.category, [...(groups.get(p.category) ?? []), p]))
    return Array.from(groups.entries())
  }, [platforms])

  const toggle = (list: string[], set: (v: string[]) => void, id: string) =>
    set(list.includes(id) ? list.filter(x => x !== id) : [...list, id])

  function addCustom() {
    const v = customInput.trim()
    if (v && !custom.includes(v)) setCustom([...custom, v])
    setCustomInput('')
  }

  function validate(): string {
    const key = steps[step].key
    if (key === 'company') {
      if (!company.company_name.trim()) return 'Please enter your company name.'
      if (!company.contact_name.trim()) return 'Please enter the contact name.'
      const phoneError = validateMobilePhone(company.contact_phone)
      if (phoneError) return phoneError
      if (!isValidTimeZone(company.timezone)) return 'Select a valid timezone.'
      if (!address.address_line.trim()) return 'Please add your business address.'
      if (!address.city.trim()) return 'Please enter the city.'
      if (!address.state.trim()) return 'Please enter the state.'
      if (!address.postal_code.trim()) return 'Please enter the postal code.'
      if (!address.country.trim()) return 'Please enter the country.'
    }
    if (key === 'platforms' && platformIds.length === 0) return 'Select at least one platform.'
    if (key === 'services' && serviceIds.length + custom.length === 0) return 'Select at least one service, or type one.'
    if (key === 'agreement' && !agreed) return 'Please read and accept the agreement to continue.'
    return ''
  }

  async function next() {
    const v = validate()
    if (v) return setError(v)
    setError('')

    // Save company/address/platforms/services on the last step before the agreement.
    const isLastBeforeAgreement = steps[step + 1]?.key === 'agreement'
    if (isLastBeforeAgreement) {
      setSaving(true)
      const { error } = await createClient().rpc('save_client_onboarding', {
        p_company: { ...company, ...address },
        p_platform_ids: platformIds,
        p_service_ids: serviceIds,
        p_custom_services: custom,
      })
      setSaving(false)
      if (error) return setError(errorMessage(error))
    }

    if (steps[step].key === 'agreement') {
      if (!agreement) return
      setSaving(true)
      const res = await fetch('/api/agreement/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agreement_id: agreement.id }),
      })
      const data = await res.json()
      setSaving(false)
      if (!res.ok) return setError(data.error ?? 'Could not save your acceptance.')
      router.replace(data.status === 'active' ? '/portal' : '/pending')
      router.refresh()
      return
    }

    setStep(s => s + 1)
  }

  async function signOut() {
    setSigningOut(true)
    await createClient().auth.signOut()
    router.push('/login')
  }

  const current = steps[step].key

  return (
    <div className="min-h-screen bg-[var(--crm-app-bg)]">
      <header className="flex h-16 items-center justify-between px-6">
        <Logo className="h-8" priority />
        <button onClick={signOut} disabled={signingOut}
                className="group inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-red-200 hover:bg-red-50 hover:text-red-600 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-red-200 active:translate-y-0 disabled:pointer-events-none disabled:opacity-60">
          <LogOut className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </header>

      <div className="mx-auto max-w-3xl px-4 pb-16 pt-6">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-bold">
            {agreementOnly ? 'Updated agreement' : `Welcome${profile.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}!`}
          </h1>
          <p className="mt-2 text-slate-500">
            {agreementOnly
              ? 'Our service agreement has been updated. Please review and accept it to continue.'
              : "Let's set up your brand. It only takes a couple of minutes."}
          </p>
        </div>

        {/* Stepper */}
        {steps.length > 1 && (
          <ol className="mb-8 flex items-center justify-center gap-2 sm:gap-4">
            {steps.map((s, i) => (
              <li key={s.key} className="flex items-center gap-2 sm:gap-4">
                <div className="flex items-center gap-2">
                  <span className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold transition',
                    i < step ? 'bg-[#95C12C] text-[#011B26]' : i === step ? 'bg-[#045E80] text-white ring-4 ring-[#CFE6EF]' : 'bg-white text-slate-400 ring-1 ring-slate-200',
                  )}>
                    {i < step ? <Check className="h-4 w-4" /> : i + 1}
                  </span>
                  <span className={cn('hidden text-sm font-medium sm:inline', i === step ? 'text-slate-900' : 'text-slate-500')}>{s.label}</span>
                </div>
                {i < steps.length - 1 && <span className="h-px w-6 bg-slate-300 sm:w-10" />}
              </li>
            ))}
          </ol>
        )}

        <div className="content-card p-6 sm:p-8">
          {error && <div className="mb-5"><Alert>{error}</Alert></div>}

          {current === 'company' && (
            <div className="space-y-5">
              <StepTitle title="About your company" subtitle="This is how our team will know your brand." />
              <Field label="Company name" required>
                <input className="form-field" value={company.company_name} autoFocus
                       onChange={e => setCompany({ ...company, company_name: e.target.value })} placeholder="e.g. Himalaya Naturals Pvt Ltd" />
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="GSTIN" hint="Optional">
                  <input className="form-field uppercase" value={company.gstin} maxLength={15}
                         onChange={e => setCompany({ ...company, gstin: e.target.value })} />
                </Field>
                <Field label="Mobile number" required>
                  <InternationalPhoneField value={company.contact_phone}
                    onChange={value => setCompany({ ...company, contact_phone: value })} />
                </Field>
                <Field label="Timezone" required>
                  <TimezoneSelect value={company.timezone}
                    onChange={value => setCompany({ ...company, timezone: value })} />
                </Field>
                <Field label="Contact name" required>
                  <input className="form-field" required value={company.contact_name}
                         onChange={e => setCompany({ ...company, contact_name: e.target.value })} />
                </Field>
                <Field label="Contact email">
                  <input className="form-field" value={company.contact_email} type="email"
                         onChange={e => setCompany({ ...company, contact_email: e.target.value })} />
                </Field>
              </div>
              <div className="border-t border-slate-100 pt-5">
                <p className="mb-3 text-sm font-semibold text-slate-800">Business address</p>
                <AddressPicker value={address} onChange={setAddress} requiredFields />
              </div>
            </div>
          )}

          {current === 'platforms' && (
            <div className="space-y-6">
              <StepTitle title="Where do you sell (or want to)?" subtitle="Select all platforms that apply." />
              {byCategory.map(([cat, list]) => (
                <div key={cat}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{PLATFORM_CATEGORY_LABELS[cat]}</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {list.map(p => (
                      <ChoiceTile key={p.id} selected={platformIds.includes(p.id)} onClick={() => toggle(platformIds, setPlatformIds, p.id)}>
                        <MarketplacePlatformLabel name={p.name} />
                      </ChoiceTile>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {current === 'services' && (
            <div className="space-y-6">
              <StepTitle title="What do you need help with?" subtitle="Pick our services — or type anything that isn't listed." />
              <div className="grid gap-2 sm:grid-cols-2">
                {services.map(s => (
                  <ChoiceTile key={s.id} selected={serviceIds.includes(s.id)} onClick={() => toggle(serviceIds, setServiceIds, s.id)}>
                    <span className="block">{s.name}</span>
                    {s.description && <span className="mt-0.5 block text-xs font-normal text-slate-500">{s.description}</span>}
                  </ChoiceTile>
                ))}
              </div>
              <div>
                <label className="form-field-label">Something else?</label>
                <div className="flex gap-2">
                  <input className="form-field" value={customInput} placeholder="e.g. Influencer marketing"
                         onChange={e => setCustomInput(e.target.value)}
                         onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustom() } }} />
                  <Button type="button" variant="secondary" onClick={addCustom}><Plus className="h-4 w-4" /> Add</Button>
                </div>
                {custom.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {custom.map(c => (
                      <span key={c} className="inline-flex items-center gap-1 rounded-full bg-[#E8F3C8] px-3 py-1 text-sm font-medium text-[#465B17]">
                        {c}
                        <button onClick={() => setCustom(custom.filter(x => x !== c))} aria-label={`Remove ${c}`}><X className="h-3.5 w-3.5" /></button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {current === 'agreement' && (
            <div className="space-y-5">
              <StepTitle title={agreement?.title ?? 'Service agreement'} subtitle={agreement ? `Version ${agreement.version}` : undefined} />

              {agreement ? (
                <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-5">
                  <Markdown text={agreement.body} />
                </div>
              ) : (
                <Alert tone={agreementLoadFailed ? 'error' : 'info'}>
                  {agreementLoadFailed
                    ? 'We couldn’t load the current agreement. Please refresh the page or contact GoPortals.'
                    : 'No current agreement has been published yet. Please contact GoPortals.'}
                </Alert>
              )}
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-4 hover:bg-slate-50">
                <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)}
                       disabled={!agreement}
                       className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#045E80] focus:ring-[#0A6F94]" />
                <span className="text-sm text-slate-700">
                  I have read and agree to the {agreement?.title ?? 'service agreement'} on behalf of{' '}
                  <strong>{company.company_name || client?.company_name || 'my company'}</strong>.
                </span>
              </label>
              {!agreementOnly && client?.signup_source !== 'admin_created' && client?.signup_source !== 'invite' && (
                <p className="text-xs text-slate-500">After you accept, our team will review your details and activate your account.</p>
              )}
            </div>
          )}

          <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-6">
            {step > 0 ? (
              <Button variant="ghost" onClick={() => { setError(''); setStep(s => s - 1) }}><ArrowLeft className="h-4 w-4" /> Back</Button>
            ) : <span />}
            <Button onClick={() => void runOnce('continue-onboarding', next)} loading={saving} disabled={current === 'agreement' && (!agreement || !agreed)} size="lg">
              {current === 'agreement' ? 'Accept & finish' : 'Continue'} {current !== 'agreement' && <ArrowRight className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function StepTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div>
      <h2 className="text-lg font-bold">{title}</h2>
      {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
    </div>
  )
}

function ChoiceTile({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative rounded-lg border px-4 py-3 text-left text-sm font-medium transition',
        selected ? 'border-[#0A6F94] bg-[#EAF4F8] text-[#033B51] ring-1 ring-[#0A6F94]' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
      )}
    >
      {selected && (
        <span className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-[#045E80] text-white">
          <Check className="h-3 w-3" />
        </span>
      )}
      {children}
    </button>
  )
}
