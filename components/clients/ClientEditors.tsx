'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, ChevronDown, Mail, Plus, Search, Trash2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Avatar } from '@/components/ui/primitives'
import { Badge } from '@/components/ui/badges'
import { Modal } from '@/components/ui/modal'
import { MarketplacePlatformLabel } from '@/components/shared/Marketplace'
import { SearchableSelect } from '@/components/shared/SearchableSelect'
import { BILLING_LABELS, ROLE_LABELS, SERVICE_STATUS_STYLES } from '@/lib/constants'
import { cn, errorMessage, formatINR } from '@/lib/utils'
import type { AppRole, BillingType, ClientServiceStatus, Department, EcommerceAccountStatus, Platform, Service } from '@/types/database'
import { useSingleFlight } from '@/components/shared/useSingleFlight'

function useMutation() {
  const router = useRouter()
  const runOnce = useSingleFlight()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(fn: () => PromiseLike<{ error: unknown }>) {
    return runOnce('client-editor-mutation', async () => {
      setBusy(true)
      setError('')
      const { error } = await fn()
      setBusy(false)
      if (error) setError(errorMessage(error))
      else router.refresh()
      return !error
    })
  }
  return { busy, error, run }
}

const ErrorLine = ({ error }: { error: string }) => (error ? <p className="px-5 pb-3 text-xs text-red-600">{error}</p> : null)

// ─── E-commerce accounts (renamed from client_platforms, migration 013) ────
// A client can have several accounts on the same platform (e.g. two Amazon sellers).
export type EcommerceAccountRow = {
  id: string; platform_id: string; account_name: string; seller_id: string | null; status: EcommerceAccountStatus
}

export function EcommerceAccountsEditor({
  clientId, rows, platforms, editable,
}: { clientId: string; rows: EcommerceAccountRow[]; platforms: Platform[]; editable: boolean }) {
  const { busy, error, run } = useMutation()
  const [platformId, setPlatformId] = useState('')
  const [accountName, setAccountName] = useState('')
  const [sellerId, setSellerId] = useState('')
  const byId = Object.fromEntries(platforms.map(p => [p.id, p]))
  const supabase = createClient()

  return (
    <div>
      {rows.length === 0 && <p className="px-5 py-4 text-sm text-slate-400">No e-commerce accounts yet.</p>}
      <ul className="divide-y divide-slate-100">
        {rows.map(r => (
          <li key={r.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_8rem_auto] items-center gap-3 px-5 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-800">{r.account_name}</p>
              <p className="inline-flex items-center gap-1 text-xs text-slate-400">
                {byId[r.platform_id]?.name
                  ? <MarketplacePlatformLabel name={byId[r.platform_id].name} />
                  : '—'}
                {r.seller_id && <> · {r.seller_id}</>}
              </p>
            </div>
            {editable ? (
              <SearchableSelect value={r.status} disabled={busy}
                      onChange={e => run(() => supabase.from('ecommerce_accounts').update({ status: e.target.value }).eq('id', r.id))}
                      className={cn('w-full min-w-0 rounded-md border-0 py-0.5 pl-2 pr-7 text-xs font-medium ring-1 ring-inset',
                        r.status === 'active' ? 'bg-[#F5FAE8] text-[#5B771A] ring-[#D3E896]' : 'bg-slate-100 text-slate-500 ring-slate-200')}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </SearchableSelect>
            ) : (
              <Badge className={r.status === 'active' ? 'bg-[#F5FAE8] text-[#5B771A] ring-[#D3E896]' : 'bg-slate-100 text-slate-500 ring-slate-200'}>{r.status}</Badge>
            )}
            {editable && (
              <button disabled={busy} onClick={() => run(() => supabase.from('ecommerce_accounts').delete().eq('id', r.id))}
                      className="rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-600" aria-label="Remove account" title="Remove account">
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <ErrorLine error={error} />
      {editable && (
        <div className="flex flex-wrap gap-2 border-t border-slate-100 px-5 py-3">
          <SearchableSelect className="form-field h-9 w-32 py-1.5" searchable searchPlaceholder="Search platforms..." value={platformId} onChange={e => setPlatformId(e.target.value)}>
            <option value="">Platform…</option>
            {platforms.filter(p => p.is_active).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </SearchableSelect>
          <input className="form-field h-9 flex-1" placeholder="Account name (e.g. ABC Amazon Seller 2)" value={accountName} onChange={e => setAccountName(e.target.value)} />
          <input className="form-field h-9 w-32" placeholder="Seller ID" value={sellerId} onChange={e => setSellerId(e.target.value)} />
          <Button size="sm" variant="secondary" disabled={!platformId || !accountName.trim()} loading={busy}
                  onClick={async () => {
                    const ok = await run(() => supabase.from('ecommerce_accounts').insert({
                      client_id: clientId, platform_id: platformId, account_name: accountName.trim(), seller_id: sellerId.trim() || null,
                    }))
                    if (ok) { setPlatformId(''); setAccountName(''); setSellerId('') }
                  }}>
            <Plus className="h-3.5 w-3.5" /> Add
          </Button>
        </div>
      )}
    </div>
  )
}

// ─── Services (with Super-Admin-set price, migration 015) ──────────
export type ClientServiceRow = {
  id: string; service_id: string | null; custom_name: string | null; status: ClientServiceStatus
  ecommerce_account_id: string | null; agreed_price: number | null; currency: string; billing_type: BillingType
}

export function ClientServicesEditor({
  clientId, rows, services, accounts, editable,
}: { clientId: string; rows: ClientServiceRow[]; services: Service[]; accounts: EcommerceAccountRow[]; editable: boolean }) {
  const { busy, error, run } = useMutation()
  const [adding, setAdding] = useState('')
  const [custom, setCustom] = useState('')
  const [accountId, setAccountId] = useState('')
  const [price, setPrice] = useState('')
  const [billing, setBilling] = useState<BillingType>('monthly')
  const byId = Object.fromEntries(services.map(s => [s.id, s]))
  const accountName = Object.fromEntries(accounts.map(a => [a.id, a.account_name]))
  const supabase = createClient()

  return (
    <div>
      {rows.length === 0 && <p className="px-5 py-4 text-sm text-slate-400">No services yet.</p>}
      <ul className="divide-y divide-slate-100">
        {rows.map(r => (
          <li key={r.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_8rem] items-center gap-3 px-5 py-3">
            <div className="min-w-0 flex-1">
              <span className="text-sm text-slate-800">
                {r.service_id ? byId[r.service_id]?.name : r.custom_name}
                {!r.service_id && <span className="ml-2 text-xs text-slate-400">(custom)</span>}
              </span>
              <p className="text-xs text-slate-400">
                {r.ecommerce_account_id ? accountName[r.ecommerce_account_id] ?? 'account' : 'Whole account'}
                {r.agreed_price != null && ` · ${formatINR(r.agreed_price)} ${BILLING_LABELS[r.billing_type]}`}
              </p>
            </div>
            {editable ? (
              <SearchableSelect value={r.status} disabled={busy}
                      onChange={e => run(() => supabase.from('client_services').update({ status: e.target.value }).eq('id', r.id))}
                      className={cn('w-full min-w-0 rounded-md border-0 py-0.5 pl-2 pr-7 text-xs font-medium ring-1 ring-inset', SERVICE_STATUS_STYLES[r.status])}>
                <option value="requested">Requested</option>
                <option value="active">Active</option>
                <option value="stopped">Stopped</option>
              </SearchableSelect>
            ) : (
              <Badge className={cn('capitalize', SERVICE_STATUS_STYLES[r.status])}>{r.status}</Badge>
            )}
          </li>
        ))}
      </ul>
      <ErrorLine error={error} />
      {editable && (
        <div className="space-y-2 border-t border-slate-100 px-5 py-3">
          <div className="flex flex-wrap gap-2">
            <SearchableSelect dropdownWidth={320} className="form-field h-9 flex-1 py-1.5" searchable searchPlaceholder="Search services..." value={adding} onChange={e => setAdding(e.target.value)}>
              <option value="">Service…</option>
              {services.filter(s => s.is_active).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </SearchableSelect>
            <input className="form-field h-9 flex-1" placeholder="…or type a custom one" value={custom} onChange={e => setCustom(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <SearchableSelect className="form-field h-9 w-40 py-1.5" searchable searchPlaceholder="Search accounts..." value={accountId} onChange={e => setAccountId(e.target.value)}>
              <option value="">Whole client</option>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.account_name}</option>)}
            </SearchableSelect>
            <input className="form-field h-9 w-28" type="number" min="0" placeholder="Price ₹" value={price} onChange={e => setPrice(e.target.value)} />
            <SearchableSelect className="form-field h-9 w-28 py-1.5" value={billing} onChange={e => setBilling(e.target.value as BillingType)}>
              <option value="monthly">Monthly</option>
              <option value="one_time">One-time</option>
              <option value="per_task">Per task</option>
            </SearchableSelect>
            <Button size="sm" variant="secondary" disabled={!adding && !custom.trim()} loading={busy}
                    onClick={async () => {
                      const ok = await run(() => supabase.from('client_services').insert({
                        client_id: clientId,
                        service_id: adding || null,
                        custom_name: adding ? null : custom.trim(),
                        ecommerce_account_id: accountId || null,
                        agreed_price: price ? Number(price) : null,
                        billing_type: billing,
                        status: 'active',
                      }))
                      if (ok) { setAdding(''); setCustom(''); setAccountId(''); setPrice(''); setBilling('monthly') }
                    }}>
              <Plus className="h-3.5 w-3.5" /> Add
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Team (who handles this client, per department) ──────────
export type ClientTeamRow = { profile_id: string; department_id: string }
export type ClientPocRow = { profile_id: string }

export function ClientTeamEditor({
  clientId, rows, pocs, people, departments, editableDepartmentIds,
}: {
  clientId: string
  rows: ClientTeamRow[]
  pocs: ClientPocRow[]
  people: { id: string; name: string; avatarUrl?: string | null; role: AppRole; jobTitle: string | null; departmentIds: string[] }[]
  departments: Department[]
  editableDepartmentIds: string[]   // super admin and manager: all; team lead: none
}) {
  const { busy, error, run } = useMutation()
  const { busy: pocBusy, error: pocError, run: runPoc } = useMutation()
  const [dept, setDept] = useState('')
  const [person, setPerson] = useState('')
  const [pocPickerOpen, setPocPickerOpen] = useState(false)
  const [pocSearch, setPocSearch] = useState('')
  const [draftPocIds, setDraftPocIds] = useState<string[]>([])
  const pocPickerRef = useRef<HTMLDivElement>(null)
  const supabase = createClient()
  const names = Object.fromEntries(people.map(p => [p.id, p.name]))
  const avatars = Object.fromEntries(people.map(p => [p.id, p.avatarUrl ?? null]))
  const roles = new Map(people.map(p => [p.id, p.role] as const))
  const deptName = Object.fromEntries(departments.map(d => [d.id, d.name]))
  const editableDepts = departments.filter(d => editableDepartmentIds.includes(d.id))
  const candidates = people.filter(p => dept && p.departmentIds.includes(dept) && !rows.some(r => r.profile_id === p.id && r.department_id === dept))
  const selectedPocIds = new Set(pocs.map(poc => poc.profile_id))
  const draftPocIdSet = new Set(draftPocIds)
  const displayedPocCount = pocPickerOpen ? draftPocIds.length : selectedPocIds.size
  const selectedPocs = people.filter(p => selectedPocIds.has(p.id))
  const filteredPocPeople = people.filter(p => `${p.name} ${p.jobTitle ?? ''}`.toLowerCase().includes(pocSearch.trim().toLowerCase()))

  useEffect(() => {
    if (!pocPickerOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !pocPickerRef.current?.contains(event.target)) setPocPickerOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPocPickerOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [pocPickerOpen])

  function togglePocDraft(profileId: string) {
    setDraftPocIds(current => current.includes(profileId)
      ? current.filter(id => id !== profileId)
      : [...current, profileId])
  }

  async function savePocDraft() {
    const additions = draftPocIds.filter(id => !selectedPocIds.has(id))
    const removals = [...selectedPocIds].filter(id => !draftPocIdSet.has(id))
    if (!additions.length && !removals.length) {
      setPocPickerOpen(false)
      return
    }

    const saved = await runPoc(async () => {
      if (removals.length) {
        const { error: deleteError } = await supabase.from('client_pocs').delete()
          .eq('client_id', clientId).in('profile_id', removals)
        if (deleteError) return { error: deleteError }
      }
      if (additions.length) {
        const { error: insertError } = await supabase.from('client_pocs').insert(
          additions.map(profile_id => ({ client_id: clientId, profile_id })),
        )
        if (insertError) return { error: insertError }
      }
      return { error: null }
    })
    if (saved) setPocPickerOpen(false)
  }

  return (
    <div>
      {editableDepts.length > 0 && (
        <div className="flex flex-wrap gap-2 px-5 pt-3 pb-0">
          <SearchableSelect className="form-field h-9 flex-1 py-1.5" searchable searchPlaceholder="Search departments..." value={dept} onChange={e => { setDept(e.target.value); setPerson('') }}>
            <option value="">Department…</option>
            {editableDepts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </SearchableSelect>
          <SearchableSelect className="form-field h-9 flex-1 py-1.5" searchable searchPlaceholder="Search people..." placeholder="Select person…" value={person} onChange={e => setPerson(e.target.value)} disabled={!dept}
            emptyMessage="No one in this department"
            options={candidates.map(p => ({
              value: p.id,
              text: `${p.name} ${p.jobTitle ?? ''}`.trim(),
              label: (
                <span className="flex min-w-0 items-center gap-2">
                  <Avatar name={p.name} src={p.avatarUrl} role={p.role} size="sm" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{p.name}</span>
                    <span className="truncate text-xs font-normal text-slate-500">{ROLE_LABELS[p.role]}</span>
                  </span>
                </span>
              ),
              selectedLabel: p.name,
            }))} />
          <Button size="sm" variant="primary" disabled={!dept || !person} loading={busy}
                  onClick={async () => {
                    if (await run(() => supabase.from('client_handling_team').insert({ client_id: clientId, profile_id: person, department_id: dept }))) {
                      setDept('')
                      setPerson('')
                    }
                  }}>
            <Plus className="h-3.5 w-3.5" /> Assign
          </Button>
        </div>
      )}
      <ErrorLine error={error} />
      {rows.length > 0 ? (
        <ul className="mx-5 mb-3 mt-2 divide-y divide-slate-100 rounded-lg border border-slate-100">
          {rows.map(r => (
            <li key={`${r.profile_id}-${r.department_id}`} className="flex items-center gap-2 px-3 py-2">
              <Avatar name={names[r.profile_id]} src={avatars[r.profile_id]} role={roles.get(r.profile_id)} size="sm" />
              <span className="flex-1 text-sm font-medium text-slate-800">{names[r.profile_id] ?? '—'}</span>
              <Badge>{deptName[r.department_id] ?? '—'}</Badge>
              {editableDepartmentIds.includes(r.department_id) && (
                <button disabled={busy} aria-label="Remove"
                        onClick={() => run(() => supabase.from('client_handling_team').delete()
                          .eq('client_id', clientId).eq('profile_id', r.profile_id).eq('department_id', r.department_id))}
                        className="rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-600">
                  <X className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="mx-5 mb-3 mt-2 flex min-h-12 items-center rounded-lg border border-slate-100 px-3 text-sm text-slate-400">No one assigned yet.</p>}
      <section className="border-t border-slate-100 px-5 py-4">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-slate-900">Client&apos;s point of contact</h3>
          <p className="mt-0.5 text-xs text-slate-500">Select the GoPortals contacts who will be shown to this client.</p>
        </div>
        <div ref={pocPickerRef} className="relative w-full max-w-md sm:w-[65%]">
          <button id={`client-pocs-${clientId}`} type="button" aria-expanded={pocPickerOpen} aria-haspopup="true" disabled={!editableDepts.length || pocBusy}
                  onClick={() => {
                    if (pocPickerOpen) setPocPickerOpen(false)
                    else {
                      setDraftPocIds(pocs.map(poc => poc.profile_id))
                      setPocPickerOpen(true)
                    }
                  }}
                  className="form-field flex h-9 w-full items-center justify-between gap-2 py-1.5 text-left text-sm disabled:opacity-60">
            <span className="truncate">{displayedPocCount ? `${displayedPocCount} contact${displayedPocCount === 1 ? '' : 's'} selected` : 'Select POCs…'}</span>
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
          </button>
          {pocPickerOpen && editableDepts.length > 0 && (
            <div role="group" aria-label="Select client points of contact"
                 className="absolute left-0 right-0 top-full z-30 mt-1 flex max-h-80 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
              <div className="relative mb-2 shrink-0">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input autoFocus className="form-field dropdown-search-input search-input-with-icon h-9 w-full rounded-lg text-sm focus:ring-0"
                       placeholder="Search staff…" aria-label="Search staff" value={pocSearch} onChange={e => setPocSearch(e.target.value)} />
              </div>
              <div role="listbox" aria-label="Available points of contact" aria-multiselectable="true"
                   className="min-h-0 max-h-52 flex-1 space-y-1 overflow-x-hidden overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {filteredPocPeople.length ? filteredPocPeople.map(p => {
                  const checked = draftPocIdSet.has(p.id)
                  return (
                    <button key={p.id} type="button" role="option" aria-selected={checked} disabled={pocBusy}
                            onClick={() => togglePocDraft(p.id)}
                            className={cn('flex w-full min-w-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left',
                              checked ? 'bg-[#EAF4F8] hover:bg-[#EAF4F8]' : 'hover:bg-slate-50',
                              'disabled:cursor-wait disabled:opacity-60')}>
                      <span aria-hidden="true" className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border',
                        checked ? 'border-[#045E80] bg-[#045E80]' : 'border-slate-400 bg-white')}>
                        {checked && <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />}
                      </span>
                      <Avatar name={p.name} src={p.avatarUrl} role={p.role} size="sm" />
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-800">
                        {p.name}{p.jobTitle && <span className="ml-1 text-[11px] text-slate-500">({p.jobTitle})</span>}
                      </span>
                      {checked && <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-[#045E80]" />}
                    </button>
                  )
                }) : <p className="px-3 py-2 text-sm text-slate-500">No active staff found.</p>}
              </div>
              <div className="mt-2 flex shrink-0 justify-end gap-2 border-t border-slate-100 pt-2">
                <Button size="sm" variant="secondary" disabled={pocBusy} onClick={() => {
                  setDraftPocIds(pocs.map(poc => poc.profile_id))
                  setPocPickerOpen(false)
                }}>Cancel</Button>
                <Button size="sm" variant="primary" loading={pocBusy} disabled={pocBusy} onClick={() => void savePocDraft()}>Save</Button>
              </div>
            </div>
          )}
        </div>
        <ErrorLine error={pocError} />
        {selectedPocs.length ? (
          <ul className="mt-2 min-h-12 divide-y divide-slate-100 rounded-lg border border-slate-100">
            {selectedPocs.map(p => (
              <li key={p.id} className="flex items-center gap-2 px-3 py-2">
                <Avatar name={p.name} src={p.avatarUrl} role={p.role} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{p.name}</span>
                {p.jobTitle && <span className="max-w-[40%] truncate text-xs text-slate-500">{p.jobTitle}</span>}
                {editableDepts.length > 0 && <button type="button" aria-label={`Remove ${p.name} as a point of contact`} disabled={pocBusy}
                  onClick={async () => {
                    setPocPickerOpen(false)
                    await runPoc(() => supabase.from('client_pocs').delete()
                      .eq('client_id', clientId).eq('profile_id', p.id))
                  }} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"><X className="h-4 w-4" /></button>}
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 flex min-h-12 items-center rounded-lg border border-slate-100 px-3 text-xs text-slate-400">No points of contact selected yet.</p>}
      </section>
    </div>
  )
}

// ─── Approval (self-signups) ─────────────────────────────────
export function ApprovalActions({ clientId, hasAgreement, size = 'sm' }: { clientId: string; hasAgreement: boolean; size?: 'sm' | 'md' }) {
  const { busy, error, run } = useMutation()
  const supabase = createClient()
  return (
    <div className="flex flex-col gap-2 sm:items-end">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button size={size} variant="secondary" disabled={busy} className="justify-center"
                onClick={() => run(() => supabase.rpc('approve_client', { p_client_id: clientId, p_approve: false }))}>
          <X className="h-4 w-4" /> Reject
        </Button>
        <Button size={size} variant="lime" loading={busy} disabled={!hasAgreement} className="justify-center"
                onClick={() => run(() => supabase.rpc('approve_client', { p_client_id: clientId, p_approve: true }))}>
          <Check className="h-4 w-4" /> Approve
        </Button>
      </div>
      {!hasAgreement && <span className="text-xs text-amber-700 sm:text-right">Waiting for the client to accept the agreement</span>}
      {error && <span className="text-xs text-red-600 sm:text-right">{error}</span>}
    </div>
  )
}

// ─── Status (suspend / reactivate) ───────────────────────────
export function ClientStatusSelect({ clientId, status }: { clientId: string; status: string }) {
  const { busy, error, run } = useMutation()
  const supabase = createClient()
  // One RPC, so the client row and their login can never drift apart
  // (profiles RLS silently ignored a manager's write — see migration 062).
  async function change(next: string) {
    await run(() => supabase.rpc('set_client_status', { p_client_id: clientId, p_status: next }))
  }
  return (
    <span className="inline-flex flex-col items-end">
      <SearchableSelect dropdownMinWidth={160} className="form-field h-8 w-32 py-1 text-xs" value={status} disabled={busy} onChange={e => change(e.target.value)}>
        {status !== 'rejected' && <option value="active">Active</option>}
        {status !== 'rejected' && <option value="suspended">Suspended</option>}
        {status === 'rejected' && <option value="rejected">Rejected</option>}
      </SearchableSelect>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  )
}

// ─── Give an existing client a portal login ──────────────────
export function InviteLoginButton({ clientId, email, name }: { clientId: string; email: string | null; name: string | null }) {
  const router = useRouter()
  const runOnce = useSingleFlight()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ email: email ?? '', full_name: name ?? '' })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)

  async function send(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    const res = await fetch('/api/admin/invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'client', client_id: clientId, ...form }),
    })
    const data = await res.json()
    setBusy(false)
    if (!res.ok) return setMsg({ tone: 'err', text: data.error })
    setMsg({ tone: 'ok', text: `Invitation email sent to ${form.email}. They can use its “Accept invitation” link to create a password and sign in.` })
    router.refresh()
  }

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Mail className="h-3.5 w-3.5" /> Invite to portal</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Invite to client portal"
             description="We’ll email a secure invitation link. They’ll create a password, sign in, then accept the agreement.">
        <form onSubmit={event => void runOnce('send-invite', () => send(event))} className="space-y-4">
          {msg && <p className={cn('rounded-lg px-3 py-2 text-sm', msg.tone === 'ok' ? 'bg-[#F5FAE8] text-[#465B17]' : 'bg-red-50 text-red-700')}>{msg.text}</p>}
          <div>
            <label className="form-field-label">Name</label>
            <input className="form-field" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} />
          </div>
          <div>
            <label className="form-field-label">Email *</label>
            <input className="form-field" type="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Close</Button>
            <Button type="submit" loading={busy}>Send invitation email</Button>
          </div>
        </form>
      </Modal>
    </>
  )
}
