'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { TaskPageSkeleton } from '@/components/tasks/TaskPageSkeleton'

function Placeholder({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`motion-safe:animate-pulse rounded-md bg-slate-200/80 ${className}`} />
}

function DashboardPlaceholder({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`dashboard-skeleton-placeholder rounded-md ${className}`} />
}

function TicketPlaceholder({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`dashboard-skeleton-placeholder rounded-md ${className}`} />
}

function DashboardTaskRows({ count }: { count: number }) {
  return (
    <div aria-hidden="true">
      <div className="hidden grid-cols-[9%_22%_15%_18%_8%_19%_9%] border-b border-slate-100 px-3 py-3 md:grid">
        {["w-12", "w-20", "w-14", "w-12", "w-10", "w-14", "w-14"].map((width, index) => (
          <DashboardPlaceholder key={index} className={`mx-auto h-3 ${width}`} />
        ))}
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="px-4 py-3 md:grid md:min-h-[5.25rem] md:grid-cols-[9%_22%_15%_18%_8%_19%_9%] md:items-center md:px-3">
            <div className="hidden justify-center md:flex"><DashboardPlaceholder className="h-3 w-12" /></div>
            <div className="flex min-w-0 items-start justify-between gap-3 md:block md:px-3">
              <div className="min-w-0 flex-1 space-y-2">
                <DashboardPlaceholder className="h-4 w-4/5" />
                <DashboardPlaceholder className="hidden h-3 w-2/3 md:block" />
              </div>
              <DashboardPlaceholder className="h-5 w-10 rounded-full md:hidden" />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 md:mt-0 md:justify-center md:px-2">
              <DashboardPlaceholder className="h-5 w-16 rounded-full md:hidden" />
              <DashboardPlaceholder className="h-5 w-20 rounded-full md:hidden" />
              <DashboardPlaceholder className="hidden h-4 w-20 md:block" />
              <DashboardPlaceholder className="ml-auto h-3 w-16 md:hidden" />
            </div>
            <div className="hidden justify-center md:flex"><DashboardPlaceholder className="h-5 w-20 rounded-full" /></div>
            <div className="hidden justify-center md:flex"><DashboardPlaceholder className="h-5 w-10 rounded-full" /></div>
            <div className="hidden items-center justify-center gap-2 md:flex">
              <DashboardPlaceholder className="h-7 w-7 shrink-0 rounded-full" />
              <DashboardPlaceholder className="h-3 w-14" />
            </div>
            <div className="hidden justify-center md:flex"><DashboardPlaceholder className="h-3 w-14" /></div>
          </div>
        ))}
      </div>
    </div>
  )
}

function DashboardPanelSkeleton({ rows = 3, description = true }: { rows?: number; description?: boolean }) {
  return (
    <div className="content-card overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="space-y-2">
          <DashboardPlaceholder className="h-4 w-28" />
          {description && <DashboardPlaceholder className="h-3 w-40 max-w-[55vw]" />}
        </div>
        <DashboardPlaceholder className="h-4 w-12 shrink-0" />
      </div>
      <div aria-hidden="true" className="divide-y divide-slate-100">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="flex items-center gap-3 px-5 py-3">
            <div className="min-w-0 flex-1 space-y-2">
              <DashboardPlaceholder className="h-4 w-4/5" />
              <DashboardPlaceholder className="h-3 w-2/5" />
            </div>
            <DashboardPlaceholder className="h-8 w-16 shrink-0 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  )
}

function DashboardLoading() {
  return (
    <div role="status" aria-label="Loading dashboard" aria-busy="true" className="space-y-4">
      <span className="sr-only">Loading dashboard…</span>

      <div aria-hidden="true" className="mb-6">
        <div className="flex items-end justify-between gap-4">
          <div className="space-y-2">
            <DashboardPlaceholder className="h-3 w-32" />
            <DashboardPlaceholder className="h-7 w-56 max-w-[60vw]" />
          </div>
          <DashboardPlaceholder className="dashboard-skeleton-header-action hidden h-10 w-28 rounded-lg sm:block" />
        </div>
      </div>

      <div aria-hidden="true" className="dashboard-skeleton-stats mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="content-card flex min-h-28 items-center justify-between gap-4 p-5">
            <DashboardPlaceholder className="h-11 w-11 shrink-0 rounded-xl" />
            <div className="flex-1 space-y-2">
              <DashboardPlaceholder className="h-7 w-12" />
              <DashboardPlaceholder className="h-3 w-28 max-w-full" />
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
        <div aria-hidden="true" className="content-card overflow-hidden">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
            <div className="w-full space-y-2">
              <DashboardPlaceholder className="h-4 w-28" />
              <DashboardPlaceholder className="h-3 w-40 max-w-full" />
            </div>
            <DashboardPlaceholder className="h-4 w-14 shrink-0" />
          </div>
          <DashboardTaskRows count={6} />
        </div>
        <div className="space-y-4">
          <DashboardPanelSkeleton rows={4} description={false} />
          <div className="dashboard-staff-only-ticket-skeleton"><DashboardPanelSkeleton rows={3} /></div>
        </div>
      </div>

      <div className="dashboard-employee-skeleton mt-4 grid gap-4 sm:grid-cols-2">
        <DashboardPanelSkeleton rows={4} />
        <DashboardPanelSkeleton rows={4} />
        <DashboardPanelSkeleton rows={4} />
        <DashboardPanelSkeleton rows={4} />
      </div>

      <div className="dashboard-team-lead-skeleton mt-4 space-y-4">
        <div className="content-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <DashboardPlaceholder className="h-4 w-24" />
            <DashboardPlaceholder className="h-4 w-16" />
          </div>
          <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="space-y-3 rounded-lg border border-slate-100 p-3">
                <div className="flex items-center gap-2"><DashboardPlaceholder className="h-8 w-8 rounded-full" /><DashboardPlaceholder className="h-3 w-24" /></div>
                <div className="flex justify-between"><DashboardPlaceholder className="h-3 w-12" /><DashboardPlaceholder className="h-3 w-8" /></div>
                <DashboardPlaceholder className="h-1.5 w-full rounded-full" />
              </div>
            ))}
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2"><DashboardPanelSkeleton rows={5} /><DashboardPanelSkeleton rows={5} /></div>
      </div>

      <div className="dashboard-manager-skeleton mt-4"><DashboardPanelSkeleton rows={5} /></div>
    </div>
  )
}

function UrgentPoolLoading() {
  return (
    <div role="status" aria-label="Loading urgent pool" aria-busy="true">
      <span className="sr-only">Loading urgent pool…</span>
      <div aria-hidden="true">
        <div className="urgent-loading-tickets content-card mb-6 overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4"><Placeholder className="h-4 w-48" /></div>
          {Array.from({ length: 2 }, (_, index) => (
            <div key={index} className="space-y-2 border-b border-slate-100 px-5 py-4 last:border-0">
              <Placeholder className="h-4 w-56 max-w-full" />
              <Placeholder className="h-3 w-40" />
            </div>
          ))}
        </div>
        <div className="content-card mb-6 overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4"><Placeholder className="h-4 w-48" /></div>
          <div className="flex flex-col items-center gap-3 px-6 py-14">
            <Placeholder className="h-12 w-12 rounded-full" />
            <Placeholder className="h-4 w-24" />
            <Placeholder className="h-3 w-48 max-w-full" />
          </div>
        </div>
        <div className="content-card overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4"><Placeholder className="h-4 w-40" /></div>
          <div className="flex items-center gap-3 px-5 py-3">
            <Placeholder className="h-8 w-8 rounded-full" />
            <div className="space-y-2"><Placeholder className="h-4 w-56 max-w-full" /><Placeholder className="h-3 w-28" /></div>
          </div>
        </div>
      </div>
    </div>
  )
}

function TeamLoading() {
  return (
    <div role="status" aria-label="Loading team" aria-busy="true" className="team-route-loading flex min-h-full flex-col gap-4">
      <span className="sr-only">Loading team…</span>

      <div aria-hidden="true" className="mb-3 flex flex-col gap-2 rounded-xl border border-slate-200 bg-[var(--crm-sidebar-bg)] p-3 sm:mb-4 sm:flex-row sm:items-center">
        <div className="grid h-9 w-full grid-cols-3 gap-px rounded-xl border border-slate-200 bg-white p-0.5 sm:w-[310px]">
          <DashboardPlaceholder className="h-full rounded-lg" />
          <DashboardPlaceholder className="h-full rounded-lg" />
          <DashboardPlaceholder className="h-full rounded-lg" />
        </div>
        <DashboardPlaceholder className="h-9 w-full rounded-lg sm:ml-auto sm:w-40" />
      </div>

      <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3 2xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="content-card min-h-[228px] p-3 sm:p-5">
            <div className="flex items-start gap-3">
              <DashboardPlaceholder className="h-11 w-11 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2 pt-0.5">
                <DashboardPlaceholder className="h-4 w-3/4" />
                <DashboardPlaceholder className="h-3 w-1/2" />
              </div>
              <DashboardPlaceholder className="h-6 w-[76px] shrink-0 rounded-full" />
            </div>

            <div className="mt-3 grid grid-cols-3 divide-x divide-slate-100 rounded-lg bg-slate-50 py-2 text-center sm:mt-4">
              {Array.from({ length: 3 }, (_, statIndex) => (
                <div key={statIndex} className="flex flex-col items-center gap-1.5">
                  <DashboardPlaceholder className="h-3 w-12 max-w-[80%]" />
                  <DashboardPlaceholder className="h-5 w-6" />
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-2 sm:mt-4">
              <div className="flex items-center justify-between gap-3">
                <DashboardPlaceholder className="h-3 w-32 max-w-[75%]" />
                <DashboardPlaceholder className="h-3 w-8" />
              </div>
              <DashboardPlaceholder className="h-2 w-full rounded-full" />
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 sm:mt-4">
              <div className="flex min-w-0 gap-1.5">
                <DashboardPlaceholder className="h-5 w-16 rounded-full" />
                <DashboardPlaceholder className="h-5 w-20 rounded-full" />
              </div>
              <DashboardPlaceholder className="h-3 w-16 shrink-0" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ReportsLoading() {
  return (
    <div role="status" aria-label="Loading reports" aria-busy="true" className="flex min-h-full flex-col">
      <span className="sr-only">Loading reports…</span>

      <div aria-hidden="true" className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <DashboardPlaceholder className="h-7 w-44 max-w-[65vw]" />
          <DashboardPlaceholder className="h-4 w-32" />
        </div>
        <div className="flex items-center gap-2">
          <DashboardPlaceholder className="h-9 w-36 rounded-lg" />
          <DashboardPlaceholder className="h-9 w-16 rounded-lg" />
          <DashboardPlaceholder className="h-9 w-20 rounded-lg" />
        </div>
      </div>

      <div aria-hidden="true" className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="content-card flex min-h-[76px] items-center gap-3 p-3 sm:gap-4 sm:p-5">
            <DashboardPlaceholder className="h-10 w-10 shrink-0 rounded-xl sm:h-11 sm:w-11" />
            <div className="min-w-0 space-y-2">
              <DashboardPlaceholder className="h-7 w-12" />
              <DashboardPlaceholder className="h-3 w-24 max-w-full" />
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {['member', 'client'].map(section => (
          <div key={section} aria-hidden="true" className="content-card overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4">
              <DashboardPlaceholder className="h-4 w-32" />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_3rem_3rem_4rem] border-b border-slate-100 px-5 py-2.5">
              {["w-16", "w-8", "w-8", "w-10"].map((width, index) => (
                <DashboardPlaceholder key={index} className={`h-3 ${width} ${index ? 'justify-self-end' : ''}`} />
              ))}
            </div>
            <div className="divide-y divide-slate-100">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={index} className="grid min-h-[42px] grid-cols-[minmax(0,1fr)_3rem_3rem_4rem] items-center gap-2 px-5 py-2.5">
                  <DashboardPlaceholder className={`h-3 ${index % 2 ? 'w-2/3' : 'w-4/5'}`} />
                  <DashboardPlaceholder className="h-3 w-5 justify-self-end" />
                  <DashboardPlaceholder className="h-3 w-5 justify-self-end" />
                  <DashboardPlaceholder className="h-3 w-8 justify-self-end" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function SettingsLoading({ staffProfile = false }: { staffProfile?: boolean } = {}) {
  const field = (height = 'h-[42px]') => (
    <div className="space-y-1.5">
      <DashboardPlaceholder className="h-3.5 w-24" />
      <DashboardPlaceholder className={`${height} w-full rounded-xl`} />
    </div>
  )

  return (
    <div role="status" aria-label={staffProfile ? 'Loading staff profile' : 'Loading settings'} aria-busy="true" className={staffProfile ? 'mx-auto w-full max-w-7xl pb-12 2xl:max-w-[1600px]' : 'mx-auto w-full max-w-7xl pb-12 2xl:max-w-[1440px]'}>
      <span className="sr-only">{staffProfile ? 'Loading staff profile…' : 'Loading settings…'}</span>

      {staffProfile && (
        <div aria-hidden="true" className="mb-4 flex h-8 items-center gap-1">
          <DashboardPlaceholder className="h-4 w-4 rounded-full" />
          <DashboardPlaceholder className="h-8 w-36 rounded-lg" />
          <DashboardPlaceholder className="h-4 w-4 rounded-full" />
          <DashboardPlaceholder className="h-3.5 w-24" />
        </div>
      )}

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start">

      <div aria-hidden="true" className="self-start rounded-2xl border border-[#E5E8E0] bg-[#FDFDFA] p-2 [box-shadow:0_1px_2px_0_rgb(21_32_28_/_0.05)]">
        <div className="flex h-[58px] items-center gap-3 rounded-xl bg-[#F1F3EE] px-[10px] shadow-[inset_0_0_0_1px_#E5E8E0]">
          <DashboardPlaceholder className="h-9 w-9 shrink-0 rounded-[11px]" />
          <div className="space-y-1.5">
            <DashboardPlaceholder className="h-3.5 w-14" />
            <DashboardPlaceholder className="h-3 w-28" />
          </div>
        </div>
      </div>

      <div aria-hidden="true" className="content-card overflow-hidden rounded-xl border border-slate-200/80 bg-white">
        <div className="space-y-2 border-b border-slate-100 px-4 py-3 sm:px-6 sm:py-5">
          <DashboardPlaceholder className="h-5 w-36" />
          <DashboardPlaceholder className="h-3 w-72 max-w-full" />
        </div>

        <div className="space-y-4 p-4 sm:space-y-6 sm:p-10">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:gap-5 sm:pb-6">
            <DashboardPlaceholder className="h-20 w-20 shrink-0 self-center !rounded-full sm:h-24 sm:w-24 sm:self-auto" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <DashboardPlaceholder className="mx-auto h-6 w-48 max-w-full sm:mx-0" />
              <DashboardPlaceholder className="mx-auto h-3.5 w-44 max-w-full sm:mx-0" />
              <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
                <DashboardPlaceholder className="h-6 w-52 max-w-full rounded-full" />
                <DashboardPlaceholder className="h-6 w-24 rounded-full" />
              </div>
            </div>
            <DashboardPlaceholder className="h-5 w-16 self-center rounded-full sm:self-start" />
          </div>

          <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 sm:gap-y-6">
            {field()}{field()}{field()}{field()}{field()}{field()}{field()}{field()}
            {field('h-[78px]')}{field('h-[78px]')}{field()}{field('h-[78px]')}
          </div>

          <div className="space-y-3 pt-2">
            <DashboardPlaceholder className="h-3.5 w-24" />
            <div className="flex flex-wrap gap-2">
              {['w-[112px]', 'w-24', 'w-[112px]', 'w-32', 'w-24', 'w-[120px]', 'w-[104px]', 'w-[100px]'].map((width, index) => (
                <DashboardPlaceholder key={index} className={`h-8 rounded-full ${width}`} />
              ))}
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-100 pt-6">
            <DashboardPlaceholder className="h-11 w-44 rounded-xl" />
          </div>
        </div>
      </div>
      </div>
    </div>
  )
}

function ApprovalsLoading() {
  return (
    <div role="status" aria-label="Loading approvals" aria-busy="true" className="mx-auto -mb-4 max-w-4xl space-y-5 2xl:max-w-6xl">
      <span className="sr-only">Loading approvals…</span>
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} aria-hidden="true" className="content-card overflow-hidden p-6 sm:p-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between lg:gap-8">
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <DashboardPlaceholder className="h-6 w-56 max-w-full" />
                <DashboardPlaceholder className="h-6 w-32 rounded-full" />
              </div>
              <DashboardPlaceholder className="h-4 w-3/4 max-w-[28rem]" />
              <DashboardPlaceholder className="h-3 w-40" />
            </div>
            <div className="flex flex-wrap items-start gap-2 lg:shrink-0">
              <DashboardPlaceholder className="h-10 w-24 rounded-lg" />
              <DashboardPlaceholder className="h-10 w-28 rounded-lg" />
            </div>
          </div>

          <div className="mt-6 grid gap-6 border-t border-slate-100 pt-6 sm:grid-cols-2 lg:grid-cols-3">
            {['accounts', 'services', 'agreement'].map(section => (
              <section key={section} className="space-y-2.5">
                <DashboardPlaceholder className="h-3 w-32" />
                <div className="flex flex-wrap gap-1.5">
                  <DashboardPlaceholder className="h-6 w-24 rounded-full" />
                  <DashboardPlaceholder className="h-6 w-28 rounded-full" />
                </div>
              </section>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function UsersAdminLoading({ fresh = false }: { fresh?: boolean }) {
  const currentParams = useSearchParams()
  const searchParams = fresh ? new URLSearchParams() : currentParams
  const tab = searchParams.get('tab')

  return (
    <div role="status" aria-label="Loading users and invites" aria-busy="true" className="w-full min-w-0">
      <span className="sr-only">Loading users and invites…</span>
      <div aria-hidden="true" className="mb-3 flex flex-wrap gap-2">
        <DashboardPlaceholder className="h-8 w-28 rounded-lg sm:h-10 sm:w-32" />
        <DashboardPlaceholder className="h-8 w-20 rounded-lg sm:h-10 sm:w-24" />
        <DashboardPlaceholder className="h-8 w-28 rounded-lg sm:h-10 sm:w-32" />
      </div>

      {tab === 'invites' ? (
        <div aria-hidden="true" className="content-card overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-3 sm:gap-4 sm:px-5 sm:py-4">
            <div className="min-w-0 flex-1 space-y-2">
              <DashboardPlaceholder className="h-4 w-20" />
              <DashboardPlaceholder className="h-3 w-72 max-w-full" />
            </div>
            <DashboardPlaceholder className="h-8 w-24 shrink-0 rounded-lg sm:h-9 sm:w-36" />
          </div>
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="flex flex-col gap-2.5 px-3 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-5">
                <div className="min-w-0 flex-1 space-y-2">
                  <DashboardPlaceholder className="h-4 w-44 max-w-[75%]" />
                  <DashboardPlaceholder className="h-3 w-60 max-w-full" />
                  <div className="flex items-center gap-1.5">
                    <DashboardPlaceholder className="h-3 w-14" />
                    <DashboardPlaceholder className="h-5 w-5 !rounded-full" />
                    <DashboardPlaceholder className="h-3 w-24" />
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                  <DashboardPlaceholder className="h-6 w-20 rounded-full" />
                  <DashboardPlaceholder className="h-6 w-20 rounded-full" />
                  <DashboardPlaceholder className="h-8 w-16 rounded-lg" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'change-poc' ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_380px]">
          <div aria-hidden="true" className="content-card overflow-hidden">
            <div className="space-y-2 border-b border-slate-100 px-5 py-4">
              <DashboardPlaceholder className="h-5 w-56" />
              <DashboardPlaceholder className="h-3 w-80 max-w-full" />
            </div>
            <div className="grid gap-2 border-b border-slate-100 bg-slate-50/70 p-3 sm:grid-cols-[minmax(0,1fr)_145px_175px_175px] sm:p-4">
              <DashboardPlaceholder className="h-9 w-full rounded-xl" />
              <DashboardPlaceholder className="h-9 w-full rounded-xl" />
              <DashboardPlaceholder className="h-9 w-full rounded-xl" />
              <DashboardPlaceholder className="h-9 w-full rounded-xl" />
            </div>
            <div className="divide-y divide-slate-100">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="flex items-center gap-3 px-4 py-3">
                  <DashboardPlaceholder className="h-4 w-4 rounded" />
                  <DashboardPlaceholder className="h-9 w-9 shrink-0 rounded-full" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <DashboardPlaceholder className="h-3.5 w-40 max-w-[75%]" />
                    <DashboardPlaceholder className="h-3 w-56 max-w-full" />
                  </div>
                  <DashboardPlaceholder className="hidden h-6 w-24 rounded-full sm:block" />
                </div>
              ))}
            </div>
          </div>
          <div aria-hidden="true" className="content-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <DashboardPlaceholder className="h-4 w-28" />
              <DashboardPlaceholder className="h-6 w-20 rounded-full" />
            </div>
            <div className="space-y-3 p-4">
              <DashboardPlaceholder className="h-14 w-full rounded-xl" />
              <DashboardPlaceholder className="h-14 w-full rounded-xl" />
              <DashboardPlaceholder className="h-4 w-28" />
              <DashboardPlaceholder className="h-10 w-full rounded-xl" />
              <DashboardPlaceholder className="h-20 w-full rounded-xl" />
              <DashboardPlaceholder className="h-10 w-full rounded-lg" />
            </div>
          </div>
        </div>
      ) : (
        <div className="w-full min-w-0">
          <div aria-hidden="true" className="content-card w-full min-w-0 overflow-hidden">
            <div className="flex flex-col gap-0.5 border-b border-slate-100 px-3 py-2.5 sm:gap-1 sm:px-5 sm:py-4">
              <DashboardPlaceholder className="h-4 w-36 sm:h-5 sm:w-44" />
              <DashboardPlaceholder className="h-3 w-full max-w-[46rem] sm:h-3.5" />
            </div>
            <div className="flex flex-col gap-2 border-b border-slate-100 p-2.5 sm:grid sm:grid-cols-[minmax(0,1fr)_130px_150px_auto] sm:items-center sm:gap-2 sm:p-4">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:contents">
                <DashboardPlaceholder className="order-1 h-8 w-full rounded-lg sm:h-9 sm:rounded-xl" />
                <DashboardPlaceholder className="order-2 h-8 w-24 justify-self-end rounded-lg sm:order-4 sm:h-9 sm:w-36 sm:rounded-xl" />
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:contents">
                <DashboardPlaceholder className="h-8 w-full rounded-lg sm:order-2 sm:h-9 sm:rounded-xl" />
                <DashboardPlaceholder className="h-8 w-full rounded-lg sm:order-3 sm:h-9 sm:rounded-xl" />
              </div>
            </div>
            <div className="grid w-full min-w-0 grid-cols-[repeat(2,minmax(0,1fr))] gap-3 p-1 sm:p-4 md:grid-cols-3 2xl:grid-cols-4">
              {Array.from({ length: 8 }, (_, index) => (
                <div key={index} className="content-card relative min-w-0 overflow-hidden rounded-xl sm:rounded-2xl">
                  <div className="relative h-20 bg-slate-100 sm:h-32">
                    <DashboardPlaceholder className="absolute left-2 top-2 h-5 w-14 !rounded-full sm:left-3 sm:top-3 sm:h-6 sm:w-16" />
                    <DashboardPlaceholder className="absolute left-1/2 top-4 h-14 w-14 -translate-x-1/2 !rounded-full border-[3px] border-white sm:top-8 sm:h-20 sm:w-20" />
                  </div>
                  <div className="space-y-2 px-2 pb-2 pt-1 text-center sm:px-3.5 sm:pb-4 sm:pt-2">
                    <DashboardPlaceholder className="mx-auto h-4 w-3/4" />
                    <DashboardPlaceholder className="mx-auto h-3 w-1/2" />
                    <DashboardPlaceholder className="mx-auto h-5 w-16 !rounded-full" />
                    <div className="space-y-2 border-t border-slate-100 pt-2 sm:pt-3">
                      <DashboardPlaceholder className="h-3 w-full" />
                      <DashboardPlaceholder className="h-3 w-4/5" />
                    </div>
                    <div className="space-y-2 border-t border-slate-100 pt-2 sm:pt-3">
                      <DashboardPlaceholder className="h-3 w-2/3" />
                      <DashboardPlaceholder className="h-3 w-4/5" />
                      <div className="flex flex-wrap justify-center gap-1">
                        <DashboardPlaceholder className="h-4 w-14 !rounded-full" />
                        <DashboardPlaceholder className="h-4 w-16 !rounded-full" />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function MasterDataLoading() {
  return (
    <div role="status" aria-label="Loading platforms and services" aria-busy="true" className="grid gap-6 xl:grid-cols-2">
      <span className="sr-only">Loading platforms and services…</span>
      <div aria-hidden="true" className="content-card overflow-hidden">
        <div className="space-y-2 border-b border-slate-100 px-5 py-4">
          <DashboardPlaceholder className="h-4 w-24" />
          <DashboardPlaceholder className="h-3 w-64 max-w-full" />
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 12 }, (_, index) => (
            <div key={index} className="flex items-center gap-2 px-5 py-2.5">
              <DashboardPlaceholder className="h-4 w-4 shrink-0 !rounded-full" />
              <DashboardPlaceholder className={`h-4 min-w-0 flex-1 max-w-[13rem] ${index % 3 === 1 ? 'w-24' : index % 3 === 2 ? 'w-32' : 'w-28'}`} />
              <DashboardPlaceholder className="h-10 w-40 shrink-0 rounded-xl" />
              <div className="relative h-5 w-9 shrink-0 rounded-full bg-slate-200">
                <DashboardPlaceholder className="absolute left-0.5 top-0.5 h-4 w-4 !rounded-full" />
              </div>
            </div>
          ))}
        </div>
        <div className="flex gap-2 border-t border-slate-100 px-5 py-3">
          <DashboardPlaceholder className="h-8 min-w-0 flex-1 rounded-md" />
          <DashboardPlaceholder className="h-8 w-40 shrink-0 rounded-md" />
          <DashboardPlaceholder className="h-8 w-16 shrink-0 rounded-lg" />
        </div>
      </div>

      <div className="space-y-6">
        <div aria-hidden="true" className="content-card overflow-hidden">
          <div className="space-y-2 border-b border-slate-100 px-5 py-4">
            <DashboardPlaceholder className="h-4 w-20" />
            <DashboardPlaceholder className="h-3 w-48 max-w-full" />
          </div>
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="space-y-2.5 px-5 py-2.5">
                <div className="flex items-start gap-2">
                  <DashboardPlaceholder className="h-8 min-w-0 flex-1 rounded-md" />
                  <DashboardPlaceholder className="h-5 w-9 shrink-0 !rounded-full" />
                </div>
                <DashboardPlaceholder className={`h-8 max-w-[calc(100%_-_3.5rem)] rounded-md ${index % 3 === 0 ? 'w-[68%]' : index % 3 === 1 ? 'w-[58%]' : 'w-[74%]'}`} />
              </div>
            ))}
          </div>
          <div className="flex gap-2 border-t border-slate-100 px-5 py-3">
            <DashboardPlaceholder className="h-8 min-w-0 flex-1 rounded-md" />
            <DashboardPlaceholder className="h-8 w-16 shrink-0 rounded-lg" />
          </div>
        </div>

        <div aria-hidden="true" className="content-card overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4">
            <DashboardPlaceholder className="h-4 w-28" />
          </div>
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="px-5 py-2.5">
                <DashboardPlaceholder className="h-8 w-48 max-w-full rounded-md" />
              </div>
            ))}
          </div>
          <div className="flex gap-2 border-t border-slate-100 px-5 py-3">
            <DashboardPlaceholder className="h-8 min-w-0 flex-1 rounded-md" />
            <DashboardPlaceholder className="h-8 w-16 shrink-0 rounded-lg" />
          </div>
        </div>
      </div>
    </div>
  )
}

function AgreementLoading() {
  return (
    <div role="status" aria-label="Loading agreement" aria-busy="true" className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px] 2xl:grid-cols-[minmax(0,1fr)_340px]">
      <span className="sr-only">Loading agreement…</span>
      <div aria-hidden="true" className="content-card overflow-hidden">
        <div className="space-y-2 border-b border-slate-100 px-5 py-4">
          <DashboardPlaceholder className="h-4 w-36" />
          <DashboardPlaceholder className="h-3 w-56 max-w-full" />
        </div>
        <div className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
            <div className="space-y-2">
              <DashboardPlaceholder className="h-3 w-16" />
              <DashboardPlaceholder className="h-10 w-full rounded-xl" />
            </div>
            <div className="space-y-2">
              <DashboardPlaceholder className="h-3 w-12" />
              <DashboardPlaceholder className="h-10 w-full rounded-xl" />
            </div>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <DashboardPlaceholder className="h-3.5 w-28" />
              <DashboardPlaceholder className="h-3 w-16" />
            </div>
            <DashboardPlaceholder className="h-[360px] w-full rounded-xl" />
            <DashboardPlaceholder className="mt-1 h-3 w-80 max-w-full" />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <DashboardPlaceholder className="h-9 w-32 rounded-lg" />
          </div>
        </div>
      </div>

      <div aria-hidden="true" className="content-card h-fit overflow-hidden">
        <div className="space-y-2 border-b border-slate-100 px-5 py-4">
          <DashboardPlaceholder className="h-4 w-16" />
          <DashboardPlaceholder className="h-3 w-40 max-w-full" />
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex items-center justify-between gap-3 px-5 py-3">
              <DashboardPlaceholder className="h-3 w-32 max-w-[75%]" />
              {index === 0 && <DashboardPlaceholder className="h-5 w-12 shrink-0 !rounded-full" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function TicketLoading() {
  return (
    <div role="status" aria-label="Loading tickets" aria-busy="true" className="ticket-route-loading ticket-search-page flex min-h-full flex-col gap-4">
      <span className="sr-only">Loading tickets…</span>

      <div aria-hidden="true" className="ticket-filters-toolbar mb-3 flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-[var(--crm-sidebar-bg)] p-3 sm:mb-4">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex h-9 min-w-0 items-center gap-1 overflow-hidden rounded-lg border border-slate-200 bg-white p-0.5 sm:gap-1.5">
            <TicketPlaceholder className="h-8 w-24 shrink-0 rounded-[7px] sm:w-28" />
            <TicketPlaceholder className="h-8 w-20 shrink-0 rounded-[7px] sm:w-24" />
            <TicketPlaceholder className="h-8 w-16 shrink-0 rounded-[7px] sm:w-20" />
          </div>
          <TicketPlaceholder className="ticket-loading-new-notice hidden h-8 w-32 shrink-0 rounded-lg" />
        </div>
        <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto">
          <TicketPlaceholder className="h-9 w-60 shrink-0 rounded-lg max-sm:w-[min(28vw,124px)]" />
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <TicketPlaceholder className="h-9 w-24 shrink-0 rounded-xl max-sm:h-8 max-sm:w-20" />
            <TicketPlaceholder className="h-9 w-24 shrink-0 rounded-xl max-sm:h-8 max-sm:w-20" />
          </div>
        </div>
      </div>

      <div className="ticket-route-loading-table content-card min-h-[28rem] flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div aria-hidden="true" className="hidden overflow-x-auto md:block">
          <div className="min-w-[58rem]">
            <div className="grid grid-cols-[7rem_minmax(0,1fr)_9rem_8rem_8rem_6rem_8rem] items-center gap-3 border-b border-slate-100 px-5 py-3.5">
              {["w-20", "w-24", "w-16", "w-16", "w-16", "w-12", "w-16"].map((width, index) => (
                <TicketPlaceholder key={index} className={`h-3 ${width}`} />
              ))}
            </div>
            <div className="divide-y divide-slate-100">
              {Array.from({ length: 7 }, (_, index) => (
                <div key={index} className="grid min-h-[3.5rem] grid-cols-[7rem_minmax(0,1fr)_9rem_8rem_8rem_6rem_8rem] items-center gap-3 px-5 py-3.5">
                  <TicketPlaceholder className="h-3 w-16" />
                  <TicketPlaceholder className="h-4 w-4/5 max-w-80" />
                  <div className="flex items-center gap-2"><TicketPlaceholder className="h-6 w-6 shrink-0 rounded-full" /><TicketPlaceholder className="h-3 w-16" /></div>
                  <TicketPlaceholder className="h-3 w-20" />
                  <TicketPlaceholder className="h-5 w-20 rounded-full" />
                  <TicketPlaceholder className="h-5 w-10 rounded-full" />
                  <TicketPlaceholder className="h-3 w-20" />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div aria-hidden="true" className="divide-y divide-slate-100 md:hidden">
          {Array.from({ length: 7 }, (_, index) => (
            <div key={index} className="block px-3 py-2.5 sm:px-4 sm:py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <TicketPlaceholder className="h-3 w-10 shrink-0" />
                  <TicketPlaceholder className="h-4 w-3/4" />
                </div>
                <TicketPlaceholder className="h-5 w-10 shrink-0 rounded-full" />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:gap-2">
                <TicketPlaceholder className="h-5 w-20 rounded-full" />
                <TicketPlaceholder className="h-3 w-16" />
                <TicketPlaceholder className="h-6 w-20 rounded-full" />
                <TicketPlaceholder className="ml-auto h-3 w-16" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function TaskLoading({ fresh = false }: { fresh?: boolean }) {
  const currentParams = useSearchParams()
  const searchParams = fresh ? new URLSearchParams() : currentParams
  const board = searchParams.get('view') !== 'list'
  const scope = searchParams.get('scope') === 'all' || searchParams.get('scope') === 'assigned'
    ? searchParams.get('scope') as 'all' | 'assigned'
    : 'mine'
  const filtered = Boolean(
    (searchParams.get('status') && searchParams.get('status') !== 'all')
    || searchParams.get('client')
    || searchParams.get('assignee')
    || searchParams.get('assigned_by')
    || searchParams.get('dept')
    || searchParams.get('due'),
  )

  return (
    <div role="status" aria-label="Loading tasks" aria-busy="true" className="task-route-loading task-search-page flex min-h-full flex-col">
      <span className="sr-only">Loading tasks…</span>
      <div className="task-route-skeleton-content">
        <TaskPageSkeleton board={board} scope={scope} filtered={filtered} />
      </div>
    </div>
  )
}

function TaskDetailLoading() {
  return (
    <div role="status" aria-label="Loading task" aria-busy="true">
      <span className="sr-only">Loading task…</span>
      <div aria-hidden="true" className="mb-4 flex items-center justify-between gap-3">
        <Placeholder className="h-9 w-36" />
        <div className="flex gap-2">
          <Placeholder className="h-9 w-24" />
          <Placeholder className="h-9 w-20" />
        </div>
      </div>

      <div aria-hidden="true" className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] 2xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          <div className="content-card p-5">
            <div className="border-b border-[#E2E8F0] pb-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Placeholder className="h-6 w-20" />
                <span className="h-4 w-px bg-[#DCE5EF]" />
                <Placeholder className="h-6 w-24 rounded-full" />
                <Placeholder className="h-6 w-10 rounded-full" />
                <Placeholder className="h-6 w-16 rounded-full" />
                <Placeholder className="ml-auto h-6 w-24 rounded-full" />
              </div>
              <Placeholder className="h-7 w-3/4 max-w-xl" />
            </div>
            <section className="mt-5">
              <h2 className="task-overview-section-heading mb-3 flex items-center gap-3">
                <span className="task-overview-section-marker" />Description
              </h2>
              <div className="task-overview-description space-y-2 px-4 py-3.5">
                <Placeholder className="h-4 w-full" />
                <Placeholder className="h-4 w-2/3" />
              </div>
            </section>
          </div>

          <div className="content-card">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-semibold">Discussion</h2>
              <Placeholder className="mt-2 h-3 w-2/3 max-w-80" />
            </div>
            <div className="space-y-3 p-5">
              <Placeholder className="h-10 w-full" />
              <Placeholder className="h-20 w-full" />
            </div>
          </div>

          <div className="content-card">
            <div className="border-b border-slate-100 px-5 py-4 font-semibold">Activity</div>
            <div className="space-y-3 p-5">
              <Placeholder className="h-4 w-4/5" />
              <Placeholder className="h-4 w-3/5" />
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="content-card space-y-4 p-5">
            {['Status', 'Priority', 'Visibility', 'Ticket', 'Assignee', 'Due date', 'Urgent'].map(label => (
              <div key={label} className="grid grid-cols-[100px_1fr] items-center gap-3">
                <span className="text-xs font-medium text-slate-500">{label}</span>
                <Placeholder className="h-6 w-3/4 max-w-36" />
              </div>
            ))}
          </div>
          <div className="content-card">
            <div className="border-b border-slate-100 px-5 py-4 font-semibold">Task details</div>
            <div className="divide-y divide-slate-100">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={index} className="flex justify-between gap-3 px-5 py-2">
                  <Placeholder className="h-4 w-24" />
                  <Placeholder className="h-4 w-28" />
                </div>
              ))}
            </div>
          </div>
          <div className="content-card">
            <div className="border-b border-slate-100 px-5 py-4 font-semibold">Time logged</div>
            <div className="p-5"><Placeholder className="h-4 w-2/3" /></div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function StaffRouteLoading({ dashboard = false, destination }: { dashboard?: boolean; destination?: string }) {
  const currentPathname = usePathname()
  const pathname = destination ?? currentPathname
  if (dashboard || pathname === '/dashboard') return <DashboardLoading />
  if (pathname === '/tasks') return <TaskLoading fresh={!!destination} />
  if (pathname !== '/tasks/new' && /^\/tasks\/[^/]+$/.test(pathname)) return <TaskDetailLoading />
  if (pathname === '/tickets') return <TicketLoading />
  if (pathname === '/urgent') return <UrgentPoolLoading />
  if (pathname === '/team') return <TeamLoading />
  if (pathname === '/reports') return <ReportsLoading />
  if (pathname === '/settings') return <SettingsLoading />
  if (pathname === '/admin/approvals') return <ApprovalsLoading />
  if (pathname === '/admin/users') return <UsersAdminLoading fresh={!!destination} />
  if (/^\/admin\/users\/[^/]+$/.test(pathname)) return <SettingsLoading staffProfile />
  if (pathname === '/admin/settings') return <MasterDataLoading />
  if (pathname === '/admin/agreement') return <AgreementLoading />
  return null
}

export function StaffProfileLoading() {
  return <SettingsLoading staffProfile />
}
