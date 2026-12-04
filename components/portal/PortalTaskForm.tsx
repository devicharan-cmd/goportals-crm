'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Alert, Field } from '@/components/ui/primitives'
import { cn, errorMessage } from '@/lib/utils'
import type { TaskPriority, TaskType } from '@/types/database'

type Option = { id: string; name: string }

const PRIORITIES: { value: TaskPriority; label: string; hint: string }[] = [
  { value: 'P1', label: 'Critical', hint: 'Sales are blocked' },
  { value: 'P2', label: 'High', hint: 'Needed in 1–2 days' },
  { value: 'P3', label: 'Normal', hint: 'This week' },
  { value: 'P4', label: 'Low', hint: 'Whenever possible' },
]
const TYPES: { value: TaskType; label: string }[] = [
  { value: 'request', label: 'Request' },
  { value: 'issue', label: 'Problem / issue' },
  { value: 'grievance', label: 'Complaint' },
]

export function PortalTaskForm({ platforms, services }: { platforms: Option[]; services: Option[] }) {
  const router = useRouter()
  const [form, setForm] = useState({
    title: '', description: '', type: 'request' as TaskType, priority: 'P3' as TaskPriority,
    platform_id: '', service_id: '', due_date: '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm(current => ({ ...current, [key]: value }))

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')
    const { data, error: saveError } = await createClient().rpc('create_client_task_request', {
      p_title: form.title.trim(),
      p_description: form.description.trim() || null,
      p_type: form.type,
      p_priority: form.priority,
      p_platform_id: form.platform_id || null,
      p_service_id: form.service_id || null,
      p_due_date: form.due_date || null,
    })
    if (saveError) {
      setError(errorMessage(saveError))
      setSaving(false)
      return
    }
    router.push(`/portal/tasks/${data}`)
    router.refresh()
  }

  return (
    <form onSubmit={submit} className="card space-y-6 p-6">
      {error && <Alert>{error}</Alert>}
      <Field label="What do you need?" required>
        <input className="input" required value={form.title} onChange={event => set('title', event.target.value)} autoFocus
               placeholder="e.g. Update prices for our Diwali range on Blinkit" />
      </Field>
      <Field label="Details" hint="Links, SKUs, marketplace case IDs — anything that helps us move faster.">
        <textarea className="input min-h-[130px]" value={form.description} onChange={event => set('description', event.target.value)} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Platform">
          <select className="input" value={form.platform_id} onChange={event => set('platform_id', event.target.value)}>
            <option value="">Not specific</option>
            {platforms.map(platform => <option key={platform.id} value={platform.id}>{platform.name}</option>)}
          </select>
        </Field>
        <Field label="Service">
          <select className="input" value={form.service_id} onChange={event => set('service_id', event.target.value)}>
            <option value="">Not sure</option>
            {services.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}
          </select>
        </Field>
        <Field label="Type">
          <select className="input" value={form.type} onChange={event => set('type', event.target.value as TaskType)}>
            {TYPES.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
          </select>
        </Field>
        <Field label="Needed by" hint="Optional">
          <input type="date" className="input" value={form.due_date} onChange={event => set('due_date', event.target.value)} />
        </Field>
      </div>
      <Field label="How urgent is it?">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PRIORITIES.map(priority => (
            <button key={priority.value} type="button" onClick={() => set('priority', priority.value)}
                    className={cn('rounded-lg border px-3 py-2 text-left transition', form.priority === priority.value ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-slate-200 hover:bg-slate-50')}>
              <span className="block text-sm font-semibold text-slate-900">{priority.label}</span>
              <span className="block text-xs text-slate-500">{priority.hint}</span>
            </button>
          ))}
        </div>
      </Field>
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-5">
        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" loading={saving}>Submit request</Button>
      </div>
    </form>
  )
}
