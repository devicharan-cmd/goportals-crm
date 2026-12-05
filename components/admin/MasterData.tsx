'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { PLATFORM_CATEGORY_LABELS } from '@/lib/constants'
import { MarketplaceLogo } from '@/components/shared/Marketplace'
import { SearchableSelect } from '@/components/shared/SearchableSelect'
import { cn, errorMessage } from '@/lib/utils'
import type { Department, Platform, PlatformCategory, Service } from '@/types/database'
import { useSingleFlight } from '@/components/shared/useSingleFlight'

type Table = 'platforms' | 'services' | 'departments'

function useSave() {
  const router = useRouter()
  const runOnce = useSingleFlight()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(table: Table, id: string | null, fields: Record<string, unknown>, handleError?: (message: string) => boolean) {
    return runOnce(`${table}:${id ?? 'new'}`, async () => {
      setBusy(true); setError('')
      const supabase = createClient()
      const { error } = id
        ? await supabase.from(table).update(fields).eq('id', id)
        : await supabase.from(table).insert(fields)
      setBusy(false)
      if (error) {
        const message = errorMessage(error)
        if (!handleError?.(message)) setError(message)
        return false
      }
      router.refresh()
      return true
    })
  }
  return { save, error, busy }
}

function ActiveToggle({ active, onChange, disabled }: { active: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onChange} disabled={disabled} role="switch" aria-checked={active}
            className={cn('relative h-5 w-9 flex-shrink-0 rounded-full transition', active ? 'bg-[#95C12C]' : 'bg-slate-300')}>
      <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition', active ? 'left-[18px]' : 'left-0.5')} />
    </button>
  )
}

const inlineInput = 'input h-8 py-1 text-sm'

export function PlatformsEditor({ platforms }: { platforms: Platform[] }) {
  const { save, error, busy } = useSave()
  const [draft, setDraft] = useState({ name: '', category: 'marketplace' as PlatformCategory })
  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {platforms.map(p => (
          <li key={p.id} className={cn('flex items-center gap-2 px-5 py-2.5', !p.is_active && 'opacity-60')}>
            <MarketplaceLogo name={p.name} />
            <input defaultValue={p.name} className={cn(inlineInput, 'flex-1')}
                   onBlur={e => e.target.value.trim() && e.target.value !== p.name && save('platforms', p.id, { name: e.target.value.trim() })} />
            <SearchableSelect id={`platform-category-${p.id}`} defaultValue={p.category} className={cn(inlineInput, 'w-40')} onChange={e => save('platforms', p.id, { category: e.target.value })}>
              {Object.entries(PLATFORM_CATEGORY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </SearchableSelect>
            <ActiveToggle active={p.is_active} disabled={busy} onChange={() => save('platforms', p.id, { is_active: !p.is_active })} />
          </li>
        ))}
      </ul>
      {error && <p className="px-5 pb-2 text-xs text-red-600">{error}</p>}
      <form className="flex gap-2 border-t border-slate-100 px-5 py-3"
            onSubmit={async e => { e.preventDefault(); if (await save('platforms', null, { ...draft, name: draft.name.trim(), sort_order: platforms.length + 1 })) setDraft({ ...draft, name: '' }) }}>
        <input required placeholder="New platform (e.g. Tata CLiQ)" className={cn(inlineInput, 'flex-1')} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
        <SearchableSelect id="new-platform-category" className={cn(inlineInput, 'w-40')} value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value as PlatformCategory })}>
          {Object.entries(PLATFORM_CATEGORY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </SearchableSelect>
        <Button size="sm" loading={busy}><Plus className="h-3.5 w-3.5" /> Add</Button>
      </form>
    </div>
  )
}

export function ServicesEditor({ services }: { services: Service[] }) {
  const { save, error, busy } = useSave()
  const [draft, setDraft] = useState({ name: '' })
  const [nameErrors, setNameErrors] = useState<Record<string, string>>({})
  const [newNameError, setNewNameError] = useState('')
  const duplicateError = "That already exists — you can't add the same thing twice."
  const isDuplicateError = (message: string) => message.includes('already exists') || message.includes("can't add the same thing twice")

  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {services.map(s => (
          <li key={s.id} className={cn('px-5 py-2.5', !s.is_active && 'opacity-60')}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <input defaultValue={s.name} className={cn(inlineInput, 'w-full')}
                       onChange={() => setNameErrors(current => ({ ...current, [s.id]: '' }))}
                       onBlur={async e => {
                         const field = e.currentTarget
                         const name = field.value.trim()
                         if (!name || name === s.name) {
                           setNameErrors(current => ({ ...current, [s.id]: '' }))
                           return
                         }
                         if (services.some(other => other.id !== s.id && other.name.trim() === name)) {
                           setNameErrors(current => ({ ...current, [s.id]: duplicateError }))
                           field.value = s.name
                           return
                         }
                         setNameErrors(current => ({ ...current, [s.id]: '' }))
                         const saved = await save('services', s.id, { name }, message => {
                           if (!isDuplicateError(message)) return false
                           setNameErrors(current => ({ ...current, [s.id]: message }))
                           return true
                         })
                         if (!saved) field.value = s.name
                       }} />
                {nameErrors[s.id] && <p className="mt-1 text-xs text-red-600">{nameErrors[s.id]}</p>}
              </div>
              <ActiveToggle active={s.is_active} disabled={busy} onChange={() => save('services', s.id, { is_active: !s.is_active })} />
            </div>
            <textarea rows={1} defaultValue={s.description ?? ''} placeholder="Short description shown to clients"
                   className="input mt-1.5 h-auto min-h-8 w-auto min-w-[20ch] max-w-[calc(100%_-_3.5rem)] resize-none overflow-hidden whitespace-pre-wrap break-words py-1 text-xs text-slate-500 [field-sizing:content]"
                   onBlur={async e => {
                     const field = e.currentTarget
                     const description = field.value
                     if (description !== (s.description ?? '') && !await save('services', s.id, { description: description || null }))
                       field.value = s.description ?? ''
                   }} />
          </li>
        ))}
      </ul>
      {error && <p className="px-5 pb-2 text-xs text-red-600">{error}</p>}
      <form className="flex gap-2 border-t border-slate-100 px-5 py-3"
            onSubmit={async e => {
              e.preventDefault()
              const name = draft.name.trim()
              if (services.some(service => service.name.trim() === name)) {
                setNewNameError(duplicateError)
                return
              }
              setNewNameError('')
              if (await save('services', null, { name, sort_order: services.length + 1 }, message => {
                if (!isDuplicateError(message)) return false
                setNewNameError(message)
                return true
              }))
                setDraft({ name: '' })
            }}>
        <div className="min-w-0 flex-1">
          <input required placeholder="New service" className={cn(inlineInput, 'w-full')} value={draft.name}
                 onChange={e => { setDraft({ name: e.target.value }); setNewNameError('') }} />
          {newNameError && <p className="mt-1 text-xs text-red-600">{newNameError}</p>}
        </div>
        <Button size="sm" loading={busy}><Plus className="h-3.5 w-3.5" /> Add</Button>
      </form>
    </div>
  )
}

export function DepartmentsEditor({ departments }: { departments: Department[] }) {
  const { save, error, busy } = useSave()
  const [name, setName] = useState('')
  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {departments.map(d => (
          <li key={d.id} className="px-5 py-2.5">
            <input defaultValue={d.name} className={inlineInput}
                   onBlur={e => e.target.value.trim() && e.target.value !== d.name && save('departments', d.id, { name: e.target.value.trim() })} />
          </li>
        ))}
      </ul>
      {error && <p className="px-5 pb-2 text-xs text-red-600">{error}</p>}
      <form className="flex gap-2 border-t border-slate-100 px-5 py-3"
            onSubmit={async e => {
              e.preventDefault()
              const n = name.trim()
              if (await save('departments', null, { name: n, slug: n.toLowerCase().replace(/[^a-z0-9]+/g, '-'), sort_order: departments.length + 1 })) setName('')
            }}>
        <input required placeholder="New department" className={cn(inlineInput, 'flex-1')} value={name} onChange={e => setName(e.target.value)} />
        <Button size="sm" loading={busy}><Plus className="h-3.5 w-3.5" /> Add</Button>
      </form>
    </div>
  )
}
