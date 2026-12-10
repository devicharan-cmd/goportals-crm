import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, FileSignature, Mail, MapPin, MessageCircle, Phone, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/auth'
import { getClientProfileImageUrls, getTicketDetailLookups, nameMap, TASK_SUMMARY_SELECT, taskAssigneeOptionsFor } from '@/lib/queries'
import { ButtonLink } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/primitives'
import { AccountStatusBadge, Badge } from '@/components/ui/badges'
import { TaskTable } from '@/components/tasks/TaskTable'
import { ClientFormModal } from '@/components/clients/ClientFormModal'
import { HealthBar } from '@/components/clients/HealthBar'
import {
  ApprovalActions, EcommerceAccountsEditor, ClientServicesEditor, ClientStatusSelect, ClientTeamEditor, InviteLoginButton,
  type EcommerceAccountRow, type ClientServiceRow, type ClientTeamRow, type ClientPocRow,
} from '@/components/clients/ClientEditors'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { CompanyAvatar } from '@/components/ui/primitives'
import { TASK_TERMINAL_STATUSES } from '@/lib/constants'
import { formatDate, formatINR } from '@/lib/utils'
import { formatMobilePhoneForDisplay } from '@/lib/phone-display'
import type { Client, ClientInternal, TaskSummary } from '@/types/database'

export default async function ClientDetailPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string }> }) {
  const [params, searchParams] = await Promise.all([props.params, props.searchParams])
  const me = await requireRole(['super_admin', 'manager'])
  const supabase = await createClient()
  const id = params.id

  const clientPromise = supabase.from('client_directory_records').select('*').eq('id', id).maybeSingle()
  const reactivationRequestPromise = supabase.from('client_reactivation_requests')
    .select('requested_at').eq('client_id', id).maybeSingle()
  const clientImageUrlsPromise: Promise<Record<string, string>> = Promise.resolve(clientPromise).then(async ({ data }): Promise<Record<string, string>> => data
    ? getClientProfileImageUrls([{ company_profile_image_path: data.company_profile_image_path }])
    : {})
  const tasksPromise = supabase.from('tasks').select(TASK_SUMMARY_SELECT)
    .eq('client_id', id).order('status').order('due_date', { nullsFirst: false }).limit(100)
  const [
    { data: clientData }, { data: internalData }, { data: accounts }, { data: services }, { data: team }, { data: pocs },
    taskResult, { data: acceptances }, { data: reactivationRequest, error: reactivationRequestError }, lookups, clientImageUrls,
  ] = await Promise.all([
    clientPromise,
    supabase.from('client_internal').select('*').eq('client_id', id).maybeSingle(),
    supabase.from('ecommerce_accounts').select('id, platform_id, account_name, seller_id, status').eq('client_id', id).order('created_at'),
    supabase.from('client_services').select('id, service_id, custom_name, status, ecommerce_account_id, agreed_price, currency, billing_type').eq('client_id', id).order('created_at'),
    supabase.from('client_handling_team').select('profile_id, department_id').eq('client_id', id),
    supabase.from('client_pocs').select('profile_id').eq('client_id', id).order('created_at'),
    tasksPromise,
    supabase.from('agreement_acceptances').select('accepted_at, agreement:agreements(version)').eq('client_id', id).order('accepted_at', { ascending: false }),
    reactivationRequestPromise,
    getTicketDetailLookups(),
    clientImageUrlsPromise,
  ])
  if (!clientData) notFound()
  if (taskResult.error) throw taskResult.error
  if (reactivationRequestError) throw reactivationRequestError
  const allTasks = (taskResult.data ?? []) as unknown as TaskSummary[]
  const client = clientData as Client
  const companyAddressParts = [client.address_line, client.city, client.state, client.postal_code, client.country]
    .filter((part): part is string => !!part?.trim())
    .filter((part, index, parts) => !parts.slice(0, index).some(previous => previous.toLowerCase().includes(part.toLowerCase())))
  const companyAddress = companyAddressParts.join(', ')
  const internal = internalData as ClientInternal | null
  const names = nameMap(lookups.people)

  // Only Super Admins and Managers reach this page. Both manage client records;
  // the database keeps account status and approval changes behind dedicated RPCs.
  const canManageClient = ['super_admin', 'manager'].includes(me.role)
  const teamRows = (team ?? []) as ClientTeamRow[]
  const pocRows = (pocs ?? []) as ClientPocRow[]
  const canEdit = canManageClient
  const openTasks = allTasks.filter(t => !TASK_TERMINAL_STATUSES.includes(t.status))
  const doneTasks = allTasks.filter(t => TASK_TERMINAL_STATUSES.includes(t.status))
  const accepted = (acceptances ?? []) as unknown as { accepted_at: string; agreement: { version: string } | null }[]

  const staffWithDepts = lookups.staff.map(p => ({
    id: p.id,
    name: p.full_name || p.email,
    avatarUrl: p.avatar_url,
    role: p.role,
    jobTitle: p.job_title,
    departmentIds: lookups.departmentMembers.filter(m => m.profile_id === p.id).map(m => m.department_id),
  }))

  return (
    <>
      <Link href={`/clients?view=${searchParams.view === 'list' ? 'list' : 'cards'}`} className="mb-4 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"><ArrowLeft className="h-4 w-4" /> Back to Clients</Link>

      {/* Header */}
      <Card className="mb-4 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <CompanyAvatar
            name={client.company_name}
            src={client.company_profile_image_path ? clientImageUrls[client.company_profile_image_path] : null}
            size="md"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">{client.company_name}</h1>
              <AccountStatusBadge status={client.status} />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-500">
              {client.contact_name && <span>{client.contact_name}</span>}
              {client.contact_email && <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(client.contact_email.trim())}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-[#034C68]"><Mail className="h-3.5 w-3.5" />{client.contact_email}</a>}
              {client.contact_phone && <a href={`tel:${client.contact_phone}`} title={formatMobilePhoneForDisplay(client.contact_phone)} className="inline-flex items-center gap-1 hover:text-[#034C68]"><Phone className="h-3.5 w-3.5" />{formatMobilePhoneForDisplay(client.contact_phone)}</a>}
              {client.whatsapp_group_link && <a href={client.whatsapp_group_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#5B771A] hover:text-[#465B17]"><MessageCircle className="h-3.5 w-3.5" />WhatsApp group</a>}
              {client.gstin && <span>GSTIN {client.gstin}</span>}
            </div>
            <p className="mt-2 flex items-start gap-1.5 text-sm text-slate-500">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{companyAddress || 'Company address not provided'}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {client.status === 'suspended' && reactivationRequest && (
              <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Reactivation requested</Badge>
            )}
            {canManageClient && client.status === 'pending' && (
              <ApprovalActions clientId={client.id} hasAgreement={accepted.length > 0} />
            )}
            {canManageClient && client.status !== 'pending' && <ClientStatusSelect clientId={client.id} status={client.status} />}
            {canManageClient && !client.owner_id && <InviteLoginButton clientId={client.id} email={client.contact_email} name={client.contact_name} />}
            {canEdit && <ClientFormModal client={client} internal={internal} canEditInternal={!!internal} />}
            <ButtonLink href={`/tasks/new?client_id=${client.id}`} prefetch={false} size="sm"><Plus className="h-3.5 w-3.5" /> Task</ButtonLink>
          </div>
        </div>
      </Card>

      <div className="space-y-4">
        <Card className="overflow-hidden">
          <CardHeader title={`Open tasks (${openTasks.length})`} />
          <TaskTable tasks={openTasks} names={names} showClient={false} assignOptions={taskAssigneeOptionsFor(me, lookups)} empty={{ title: 'No open tasks' }} />
        </Card>
        {doneTasks.length > 0 && (
          <Card className="overflow-hidden">
            <CardHeader title={`Completed (${doneTasks.length})`} />
            <TaskTable tasks={doneTasks.slice(0, 20)} names={names} showClient={false} />
          </Card>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="contents lg:flex lg:flex-col lg:gap-4">
          {internal && (
            <Card className="order-1 overflow-hidden">
              <CardHeader title="Account (internal)" />
              <div className="px-5 pt-4">
                <HealthBar score={internal.health_score} />
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-px bg-slate-100 text-sm">
                {[
                  ['Retainer', formatINR(internal.monthly_retainer) + (internal.monthly_retainer != null ? '/mo' : '')],
                  ['Contract start', formatDate(internal.contract_start)],
                  ['Contract end', formatDate(internal.contract_end)],
                ].map(([k, v]) => (
                  <div key={k} className="bg-white px-5 py-3">
                    <dt className="text-xs text-slate-500">{k}</dt>
                    <dd className="font-semibold text-slate-900">{v}</dd>
                  </div>
                ))}
              </dl>
              {internal.notes && <p className="whitespace-pre-wrap border-t border-slate-100 px-5 py-3 text-sm text-slate-600">{internal.notes}</p>}
            </Card>
          )}

          <Card className="order-3">
            <CardHeader title="E-commerce accounts" description="A client can have several accounts on the same platform" />
            <EcommerceAccountsEditor clientId={client.id} rows={(accounts ?? []) as EcommerceAccountRow[]} platforms={lookups.platforms} editable={canEdit} />
          </Card>
          </div>

          <div className="contents lg:flex lg:flex-col lg:gap-4">
          <Card className="order-2">
            <CardHeader title="Handling team" description="Who handles this brand" />
            <ClientTeamEditor
              clientId={client.id}
              rows={teamRows}
              pocs={pocRows}
              people={staffWithDepts}
              departments={lookups.departments}
              editableDepartmentIds={canManageClient ? lookups.departments.map(d => d.id) : []}
            />
          </Card>

          <Card className="order-4">
            <CardHeader title="Services & pricing" description="Price is fixed here and won't change if the service's default price changes later" />
            <ClientServicesEditor clientId={client.id} rows={(services ?? []) as ClientServiceRow[]} services={lookups.services} accounts={(accounts ?? []) as EcommerceAccountRow[]} editable={canEdit} />
          </Card>
          </div>

          <Card className="lg:col-span-2">
            <CardHeader title="Account" />
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex justify-between px-5 py-2.5"><dt className="text-slate-500">Portal login</dt><dd>{client.owner_id ? names[client.owner_id] ?? 'Yes' : <span className="text-slate-400">None</span>}</dd></div>
              <div className="flex justify-between px-5 py-2.5"><dt className="text-slate-500">Joined via</dt><dd className="capitalize">{client.signup_source.replace('_', ' ')}</dd></div>
              <div className="flex justify-between px-5 py-2.5"><dt className="text-slate-500">Created</dt><dd>{formatDate(client.created_at)}</dd></div>
              {client.approved_at && <div className="flex justify-between px-5 py-2.5"><dt className="text-slate-500">Approved</dt><dd>{formatDate(client.approved_at)}</dd></div>}
              <div className="flex justify-between gap-3 px-5 py-2.5">
                <dt className="flex items-center gap-1 text-slate-500"><FileSignature className="h-3.5 w-3.5" /> Agreement</dt>
                <dd className="text-right">{accepted.length ? accepted.map(a => `${a.agreement?.version ?? '?'} · ${formatDate(a.accepted_at)}`).join(', ') : <span className="text-amber-700">Not accepted</span>}</dd>
              </div>
            </dl>
            {canManageClient && (
              <div className="border-t border-slate-100 px-5 py-3">
                <DeleteButton
                  table="clients"
                  id={client.id}
                  redirectTo="/clients"
                  label="Delete client"
                  variant="danger"
                  confirmationTitle={`Delete ${client.company_name}?`}
                  confirmLabel="Delete client"
                  description="Review the consequences below before confirming."
                />
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}
