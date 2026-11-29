'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileText, Flame, HelpCircle, Paperclip, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Alert, Field } from '@/components/ui/primitives'
import { MarketplaceAccountSelect, MarketplacePlatformSelect } from '@/components/shared/Marketplace'
import { SearchableSelect } from '@/components/shared/SearchableSelect'
import { GUIDELINE_PDFS_PUBLISHED, TICKET_CATEGORIES, TICKET_CATEGORY_BY_VALUE, type TicketFieldDef, type TicketFieldShowIf } from '@/lib/ticket-categories'
import { cn, errorMessage } from '@/lib/utils'
import type { TaskPriority, Ticket, TicketCategory } from '@/types/database'

type Account = { id: string; account_name: string; platform_name: string; client_id?: string }
type PlatformOption = { id: string; name: string }
type ClientOption = { id: string; company_name: string }

const PRIORITIES: { value: TaskPriority; label: string; hint: string }[] = [
  { value: 'P1', label: 'Critical', hint: 'Sales are blocked' },
  { value: 'P2', label: 'High',     hint: 'Needed in 1–2 days' },
  { value: 'P3', label: 'Normal',   hint: 'This week' },
  { value: 'P4', label: 'Low',      hint: 'Whenever possible' },
]

/**
 * Create a ticket, or edit one while it's still open (category can't change — the DB enforces both).
 * Pass `clients` when staff are creating a ticket on a client's behalf (/tickets/new) — it adds a
 * Client picker, scopes the E-commerce account list to the chosen client, and sends client_id along
 * (clients themselves never pass this — their ticket's client_id is set by the DB from their own profile).
 */
export function PortalTicketForm({ ticket, accounts, platforms, clients, accountClientId, loadAccountsForSelectedClient = false, loadPlatformsOnDemand = false, meId, hrefBase = '/portal/tickets' }: {
  ticket?: Ticket; accounts: Account[]; platforms: PlatformOption[]; clients?: ClientOption[]; accountClientId?: string; loadAccountsForSelectedClient?: boolean; loadPlatformsOnDemand?: boolean; meId: string; hrefBase?: string
}) {
  const router = useRouter()
  const isEdit = !!ticket
  const [category] = useState<TicketCategory | ''>(ticket?.category ?? '')
  const [pickedCategory, setPickedCategory] = useState<TicketCategory | ''>('')
  const [clientId, setClientId] = useState(ticket?.client_id ?? '')
  const [selectedClientAccounts, setSelectedClientAccounts] = useState<Account[]>(accounts)
  const [accountsLoading, setAccountsLoading] = useState(false)
  const [availablePlatforms, setAvailablePlatforms] = useState<PlatformOption[]>(platforms)
  const [accountId, setAccountId] = useState(ticket?.ecommerce_account_id ?? '')
  const [subject, setSubject] = useState(ticket?.subject ?? '')
  const [description, setDescription] = useState(ticket?.description ?? '')
  const [priority, setPriority] = useState<TaskPriority | ''>(ticket?.priority ?? '')
  const [isUrgent, setIsUrgent] = useState(ticket?.is_urgent ?? false)
  const [details, setDetails] = useState<Record<string, string>>((ticket?.details as Record<string, string>) ?? {})
  const [files, setFiles] = useState<{ file: File; label?: string }[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [showGuide, setShowGuide] = useState(false)
  const errorRef = useRef<HTMLDivElement | null>(null)
  const submittingRef = useRef(false)  // synchronous guard — `saving` state only updates on next render, too late for a fast double-click

  const activeCategory = isEdit ? category : pickedCategory
  const def = activeCategory ? TICKET_CATEGORY_BY_VALUE[activeCategory] : null
  const isVisible = (showIf?: TicketFieldShowIf) => !showIf || details[showIf.key] === showIf.equals
  const descriptionRequired = !!def && (def.descriptionRequired || isVisible(def.descriptionRequiredIf) && !!def.descriptionRequiredIf)
  const accountMode = def?.needsEcommerceAccountIf && isVisible(def.needsEcommerceAccountIf)
    ? def.needsEcommerceAccountIf.mode
    : def?.needsEcommerceAccount ?? 'hidden'
  const selectedAccountClientId = clients ? clientId : accountClientId ?? ticket?.client_id ?? ''
  const needsPlatformOptions = !!def?.fields.some(field => field.type === 'platform')
  const clearFieldError = (key: string) => setFieldErrors(current => {
    if (!current[key]) return current
    const next = { ...current }
    delete next[key]
    return next
  })
  const setField = (k: string, v: string) => {
    setDetails(d => ({ ...d, [k]: v }))
    setFieldErrors(current => {
      const next = { ...current }
      delete next[k]
      if (k === 'date_from' || k === 'date_to') delete next.date_to
      for (const field of def?.fields ?? []) {
        if (field.showIf?.key === k) delete next[field.key]
      }
      return next
    })
  }
  function renderField(f: TicketFieldDef) {
    // A hidden conditional field must not be required, or the browser blocks
    // submission on a control nobody can see.
    const isRequired = !!f.required && isVisible(f.showIf)
    const fieldId = `ticket-field-${f.key}`
    const fieldError = fieldErrors[f.key]
    const errorId = `${fieldId}-error`
    return (
      <Field key={f.key} label={f.label} htmlFor={fieldId} required={f.required} error={fieldError} errorId={errorId} className={f.type === 'textarea' ? 'sm:col-span-2' : undefined}>
        {f.type === 'textarea' ? (
          <textarea id={fieldId} className="form-field min-h-[90px]" required={isRequired} aria-invalid={!!fieldError} aria-describedby={fieldError ? errorId : undefined} value={details[f.key] ?? ''} placeholder={f.placeholder}
                    onChange={e => setField(f.key, e.target.value)} />
        ) : f.type === 'select' ? (
          <SearchableSelect id={fieldId} className="form-field" required={isRequired} aria-invalid={!!fieldError} aria-describedby={fieldError ? errorId : undefined} value={details[f.key] ?? ''} onChange={e => setField(f.key, e.target.value)} placeholder="Select…">
            <option value="">Select…</option>
            {f.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </SearchableSelect>
        ) : f.type === 'platform' ? (
          <MarketplacePlatformSelect
            id={fieldId}
            platforms={availablePlatforms}
            value={details[f.key] ?? ''}
            placeholder="Select a platform…"
            invalid={!!fieldError}
            ariaDescribedBy={fieldError ? errorId : undefined}
            onChange={value => setField(f.key, value)}
          />
        ) : (
          <input id={fieldId} className="form-field" required={isRequired} aria-invalid={!!fieldError} aria-describedby={fieldError ? errorId : undefined}
                 type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'password' ? 'password' : 'text'}
                 value={details[f.key] ?? ''} placeholder={f.placeholder} onChange={e => setField(f.key, e.target.value)}
                 autoComplete={f.type === 'password' ? 'new-password' : undefined} />
        )}
      </Field>
    )
  }
  useEffect(() => {
    if (!loadAccountsForSelectedClient || accountMode === 'hidden' || !selectedAccountClientId) {
      setSelectedClientAccounts(accounts)
      setAccountsLoading(false)
      return
    }

    let active = true
    setAccountsLoading(true)
    void createClient().from('ecommerce_accounts')
      .select('id, client_id, account_name, platform:platforms(name)')
      .eq('client_id', selectedAccountClientId)
      .eq('status', 'active')
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setSelectedClientAccounts([])
          setError(errorMessage(error))
        } else {
          setSelectedClientAccounts(((data ?? []) as unknown as { id: string; client_id: string; account_name: string; platform: { name: string } | null }[])
            .map(account => ({
              id: account.id,
              client_id: account.client_id,
              account_name: account.account_name,
              platform_name: account.platform?.name ?? '',
            })))
        }
        setAccountsLoading(false)
      })

    return () => { active = false }
  }, [accountMode, accounts, loadAccountsForSelectedClient, selectedAccountClientId])

  useEffect(() => {
    if (!loadPlatformsOnDemand || !needsPlatformOptions) {
      setAvailablePlatforms(platforms)
      return
    }

    let active = true
    void createClient().from('platforms').select('id, name').eq('is_active', true).order('sort_order')
      .then(({ data, error }) => {
        if (!active) return
        if (error) setError(errorMessage(error))
        else setAvailablePlatforms(data ?? [])
      })

    return () => { active = false }
  }, [loadPlatformsOnDemand, needsPlatformOptions, platforms])

  const scopedAccounts = clients ? selectedClientAccounts.filter(a => a.client_id === clientId) : selectedClientAccounts

  async function uploadAttachments(ticketId: string, supabase: ReturnType<typeof createClient>) {
    // Upload all files at once rather than one after another.
    await Promise.all(files.map(async ({ file, label }, i) => {
      const fileName = label ? `[${label}] ${file.name}` : file.name
      const path = `${ticketId}/${Date.now()}-${i}-${file.name}`
      const { error: upErr } = await supabase.storage.from('ticket-files').upload(path, file)
      if (upErr) return  // best-effort: don't block the whole submission on one failed file
      await supabase.from('ticket_attachments').insert({
        ticket_id: ticketId, uploaded_by: meId, storage_path: path, file_name: fileName, mime_type: file.type || null, size_bytes: file.size,
      })
    }))
  }

  // The alert renders at the top of the form; scroll it into view or a long
  // form just looks like the Submit button did nothing.
  function fail(message: string) {
    setError(message)
    requestAnimationFrame(() => errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (submittingRef.current) return
    if (!def) return
    const nextFieldErrors: Record<string, string> = {}
    if (clients && !clientId) nextFieldErrors.client = 'Select a client for this ticket.'
    if (accountMode === 'required' && !accountId) nextFieldErrors.account = 'Select an e-commerce account for this ticket.'
    for (const f of def.fields) {
      if (isVisible(f.showIf) && f.required && !(details[f.key] ?? '').trim()) nextFieldErrors[f.key] = `Please fill in "${f.label}".`
    }
    // A report whose range runs backwards is always a mistake, and nothing
    // downstream checks it.
    const from = details.date_from, to = details.date_to
    if (from && to && from > to) nextFieldErrors.date_to = 'The "From" date must come before the "To" date.'
    if (descriptionRequired && !description.trim()) nextFieldErrors.description = 'Please add a description.'
    if (!subject.trim()) nextFieldErrors.subject = 'Please add a subject.'
    setFieldErrors(nextFieldErrors)
    if (Object.keys(nextFieldErrors).length) {
      const firstField = Object.keys(nextFieldErrors)[0]
      const targetId = firstField === 'client' ? 'ticket-client'
        : firstField === 'account' ? 'ticket-ecommerce-account'
          : firstField === 'description' ? 'ticket-description'
            : firstField === 'subject' ? 'ticket-subject'
              : `ticket-field-${firstField}`
      document.getElementById(targetId)?.focus()
      return
    }

    submittingRef.current = true
    setSaving(true)
    setError('')
    const payload = {
      subject: subject.trim(),
      description: description.trim() || null,
      ecommerce_account_id: accountId || null,
      priority: priority || null,
      is_urgent: isUrgent,
      details,
      ...(clients ? { client_id: clientId } : {}),
    }
    const supabase = createClient()
    const { data, error } = isEdit
      ? await supabase.from('tickets').update(payload).eq('id', ticket!.id).select('id').single()
      : await supabase.from('tickets').insert({ ...payload, category: activeCategory }).select('id').single()
    if (error) {
      submittingRef.current = false
      setSaving(false)
      return fail(errorMessage(error))
    }
    if (files.length > 0) await uploadAttachments(data.id, supabase)
    router.push(`${hrefBase}/${data.id}`)
    router.refresh()
    // saving + submittingRef intentionally left on — the spinner keeps running until the
    // ticket page replaces this form, instead of stopping while the form is still on screen.
  }

  return (
    <form noValidate onSubmit={submit} className="content-card space-y-6 p-6">
      <div ref={errorRef}>{error && <Alert>{error}</Alert>}</div>

      {clients && (
        isEdit ? (
          <Field label="Client"><p className="text-sm font-medium text-slate-800">{clients.find(c => c.id === clientId)?.company_name ?? '—'}</p></Field>
        ) : (
          <Field label="Client" required error={fieldErrors.client} errorId="ticket-client-error">
            <SearchableSelect id="ticket-client" className="form-field" required aria-invalid={!!fieldErrors.client} aria-describedby={fieldErrors.client ? 'ticket-client-error' : undefined} value={clientId} onChange={e => { setClientId(e.target.value); setAccountId(''); clearFieldError('client'); clearFieldError('account') }} placeholder="Select client…" searchable searchPlaceholder="Search clients...">
              <option value="">Select client…</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
            </SearchableSelect>
          </Field>
        )
      )}

      {isEdit ? (
        <Field label="Category"><p className="text-sm font-medium text-slate-800">{def?.label} — can&apos;t be changed after submitting</p></Field>
      ) : (
        <Field label="What kind of ticket is this?" required>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {TICKET_CATEGORIES.map(c => (
              <button key={c.value} type="button" onClick={() => { setPickedCategory(c.value); setDetails({}); setFieldErrors({}) }}
                      className={cn('rounded-lg border px-3 py-2 text-left transition',
                        pickedCategory === c.value ? 'border-[#0A6F94] bg-[#EAF4F8] ring-1 ring-[#0A6F94]' : 'border-slate-200 hover:bg-slate-50')}>
                <span className="block text-sm font-semibold text-slate-900">{c.label}</span>
                <span className="block text-xs text-slate-500">{c.hint}</span>
              </button>
            ))}
          </div>
        </Field>
      )}

      {def && (
        <>
          <Field label="Subject" htmlFor="ticket-subject" required error={fieldErrors.subject} errorId="ticket-subject-error">
            <input id="ticket-subject" className="form-field" required aria-invalid={!!fieldErrors.subject} aria-describedby={fieldErrors.subject ? 'ticket-subject-error' : undefined} autoFocus value={subject} onChange={e => { setSubject(e.target.value); clearFieldError('subject') }}
                   placeholder="Short summary of your ticket" />
          </Field>

          {(scopedAccounts.length > 0 || accountMode === 'required') && accountMode !== 'hidden' && (
            <Field label="E-commerce account" htmlFor="ticket-ecommerce-account" required={accountMode === 'required'} error={fieldErrors.account} errorId="ticket-account-error">
              <MarketplaceAccountSelect
                id="ticket-ecommerce-account"
                accounts={scopedAccounts}
                value={accountId}
                onChange={value => { setAccountId(value); clearFieldError('account') }}
                invalid={!!fieldErrors.account}
                ariaDescribedBy={fieldErrors.account ? 'ticket-account-error' : undefined}
                placeholder={accountsLoading ? 'Loading accounts…' : accountMode === 'required' ? 'Select account…' : 'Not specific'}
              />
            </Field>
          )}

          {def.fields.some(f => isVisible(f.showIf) && f.slot === 'early') && (
            <div className="grid gap-4 sm:grid-cols-2">
              {def.fields.filter(f => isVisible(f.showIf) && f.slot === 'early').map(f => renderField(f))}
            </div>
          )}

          {(def.guide || (GUIDELINE_PDFS_PUBLISHED && def.guideUrl)) && (
            <div className="flex flex-wrap items-center gap-3">
              {def.guide && (
                <button type="button" onClick={() => setShowGuide(s => !s)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#034C68] hover:text-[#033B51]">
                  <HelpCircle className="h-3.5 w-3.5" /> {showGuide ? 'Hide guide' : 'See guide'}
                </button>
              )}
              {GUIDELINE_PDFS_PUBLISHED && def.guideUrl && (
                <a href={def.guideUrl} target="_blank" rel="noopener noreferrer"
                   className="inline-flex items-center gap-1 text-xs font-medium text-[#034C68] hover:text-[#033B51]">
                  <FileText className="h-3.5 w-3.5" /> View listing guideline (PDF)
                </a>
              )}
              {def.guide && showGuide && (
                <p className="w-full rounded-lg bg-[#EAF4F8] px-3 py-2 text-xs text-[#033B51]">{def.guide}</p>
              )}
            </div>
          )}

          {def.fields.some(f => isVisible(f.showIf) && (f.slot ?? 'default') === 'default') && (
            <div className="grid gap-4 sm:grid-cols-2">
              {def.fields.filter(f => isVisible(f.showIf) && (f.slot ?? 'default') === 'default').map(f => renderField(f))}
            </div>
          )}

          {def.fileFields?.filter(ff => isVisible(ff.showIf)).map(ff => (
            <Field key={ff.key} label={ff.label}>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500 hover:bg-slate-50">
                <Paperclip className="h-4 w-4" />
                Choose file…
                <input type="file" multiple className="hidden"
                       onChange={e => setFiles(fs => [...fs, ...Array.from(e.target.files ?? []).map(file => ({ file, label: ff.label }))])} />
              </label>
              {files.some(f => f.label === ff.label) && (
                <ul className="mt-2 flex flex-wrap gap-1">
                  {files.map((f, i) => f.label === ff.label && (
                    <li key={i} className="inline-flex w-fit max-w-full items-center gap-2 rounded-md border border-[#9FCCDE] bg-white px-2.5 py-1.5 text-xs text-slate-700">
                      <span className="min-w-0 truncate font-medium text-[#034C68]">{f.file.name}</span>
                      <button type="button" onClick={() => setFiles(fs => fs.filter((_, j) => j !== i))} aria-label={`Remove ${f.file.name}`}>
                        <X className="h-3.5 w-3.5 text-slate-400 hover:text-red-600" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Field>
          ))}

          {def.hasAttachments && !(def.hideAttachmentsIf && isVisible(def.hideAttachmentsIf)) && (
            <Field label="Attachments" hint="Screenshots, spreadsheets, exports — anything that helps us understand the ticket.">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500 hover:bg-slate-50">
                <Paperclip className="h-4 w-4" />
                Choose files…
                <input type="file" multiple className="hidden"
                       onChange={e => setFiles(fs => [...fs, ...Array.from(e.target.files ?? []).map(file => ({ file }))])} />
              </label>
              {files.some(f => !f.label) && (
                <ul className="mt-2 flex flex-wrap gap-1">
                  {files.map((f, i) => !f.label && (
                    <li key={i} className="inline-flex w-fit max-w-full items-center gap-2 rounded-md border border-[#9FCCDE] bg-white px-2.5 py-1.5 text-xs text-slate-700">
                      <span className="min-w-0 truncate font-medium text-[#034C68]">{f.file.name}</span>
                      <button type="button" onClick={() => setFiles(fs => fs.filter((_, j) => j !== i))} aria-label={`Remove ${f.file.name}`}>
                        <X className="h-3.5 w-3.5 text-slate-400 hover:text-red-600" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Field>
          )}

          {def.fields.some(f => isVisible(f.showIf) && f.slot === 'late') && (
            <div className="grid gap-4 sm:grid-cols-2">
              {def.fields.filter(f => isVisible(f.showIf) && f.slot === 'late').map(f => renderField(f))}
            </div>
          )}

          {!def.hideDescription && (
            <Field label={def.descriptionLabel ?? 'Description'} htmlFor="ticket-description" required={descriptionRequired} error={fieldErrors.description} errorId="ticket-description-error" hint="Anything else that helps us move faster.">
              <textarea id="ticket-description" className="form-field min-h-[110px]" required={descriptionRequired} aria-invalid={!!fieldErrors.description} aria-describedby={fieldErrors.description ? 'ticket-description-error' : undefined} value={description} onChange={e => { setDescription(e.target.value); clearFieldError('description') }} />
            </Field>
          )}

          {!def.hidePriority && (
            <Field label="Priority" hint="Optional — leave it blank and our team will triage it.">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PRIORITIES.map(p => (
                  <button key={p.value} type="button" onClick={() => setPriority(p.value)}
                          className={cn('rounded-lg border px-3 py-2 text-left transition',
                            priority === p.value ? 'border-[#0A6F94] bg-[#EAF4F8] ring-1 ring-[#0A6F94]' : 'border-slate-200 hover:bg-slate-50')}>
                    <span className="block text-sm font-semibold text-slate-900">{p.label}</span>
                    <span className="block text-xs text-slate-500">{p.hint}</span>
                  </button>
                ))}
              </div>
            </Field>
          )}

          {!def.hideUrgent && (
            <label className={cn('flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition',
              isUrgent ? 'border-red-300 bg-red-50' : 'border-slate-200 hover:bg-slate-50')}>
              <input type="checkbox" checked={isUrgent} onChange={e => setIsUrgent(e.target.checked)}
                     className="mt-0.5 h-4 w-4 rounded border-slate-300 text-red-600 focus:ring-red-500" />
              <span className="text-sm">
                <span className={cn('flex items-center gap-1.5 font-semibold', isUrgent ? 'text-red-800' : 'text-slate-800')}>
                  <Flame className="h-4 w-4" /> This is urgent
                </span>
                <span className="block text-slate-500">Puts it in front of any available team member right away, not just your account manager.</span>
              </span>
            </label>
          )}
        </>
      )}

      <div className="flex justify-end gap-2 border-t border-slate-100 pt-5">
        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" loading={saving} disabled={!activeCategory}>{isEdit ? 'Save changes' : 'Submit ticket'}</Button>
      </div>
    </form>
  )
}
