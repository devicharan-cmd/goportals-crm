'use client'

import { useSearchParams } from 'next/navigation'

function Placeholder({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`dashboard-skeleton-placeholder block rounded-md ${className}`} />
}

function ClientCardSkeleton() {
  return (
    <div aria-hidden="true" className="client-loading-card grid min-h-[254px] content-start gap-3.5 rounded-2xl border border-[#e5e8e0] bg-[#fdfdfa] p-[18px] text-[#15201c] shadow-[0_1px_2px_#15201c0d]">
      <div className="flex h-14 items-start justify-between">
        <Placeholder className="h-14 w-14 rounded-[15px]" />
        <Placeholder className="h-[34px] w-[34px] rounded-[10px]" />
      </div>
      <div className="flex min-w-0 flex-col gap-[5px]">
        <Placeholder className="h-[21px] w-2/3" />
        <Placeholder className="h-[19px] w-1/2" />
        <div className="flex h-[18px] items-center justify-between gap-2">
          <Placeholder className="h-3 w-1/3" />
          <Placeholder className="h-5 w-[72px] rounded-full" />
        </div>
      </div>
      <div className="flex min-h-[53px] items-center justify-between gap-2 border-t border-dashed border-[#d6dad0] pt-3">
        <div className="flex min-w-0 flex-col gap-1">
          <Placeholder className="h-3 w-12" />
          <Placeholder className="h-4 w-20" />
        </div>
        <div className="flex shrink-0 gap-1.5">
          <Placeholder className="h-8 w-8 rounded-[10px]" />
          <Placeholder className="h-8 w-8 rounded-[10px]" />
          <Placeholder className="h-8 w-8 rounded-[10px]" />
        </div>
      </div>
    </div>
  )
}

function ClientTableSkeleton() {
  return (
    <div aria-hidden="true" className="client-loading-table content-card flex min-h-[28rem] flex-1 flex-col overflow-hidden rounded-[14px] border border-[#e5e8e0] bg-[#fdfdfa]">
      <div className="min-w-0 flex-1 overflow-x-auto">
        <table className="w-full min-w-[1040px] border-collapse text-[13px] leading-[19.5px] [&_th+th]:border-l [&_th+th]:border-[#e5e8e0] [&_td+td]:border-l [&_td+td]:border-[#e5e8e0]">
          <colgroup>
            <col style={{ width: '26%' }} />
            <col style={{ width: '19.5%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '17%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: 170 }} />
            <col style={{ width: 44 }} />
          </colgroup>
          <thead className="bg-[#fdfdfa]">
            <tr className="border-b border-[#e5e8e0] text-left">
              {['w-20', 'w-16', 'w-14', 'w-20', 'w-24', 'w-24', 'w-5'].map((width, index) => (
                <th key={index} className="px-3.5 py-3.5 first:border-l-0"><Placeholder className={`h-3 ${width}`} /></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 7 }, (_, index) => (
              <tr key={index} className="h-[51px] border-b border-[#e5e8e0] last:border-b-0">
                <td className="px-3.5 py-[9px] first:border-l-0"><div className="flex min-w-0 items-center gap-2.5"><Placeholder className="h-[26px] w-[26px] shrink-0 rounded-lg" /><Placeholder className="h-3.5 w-2/3" /></div></td>
                <td className="px-3.5 py-[9px]"><Placeholder className="h-3 w-4/5" /></td>
                <td className="px-3.5 py-[9px]"><Placeholder className="h-3 w-4/5" /></td>
                <td className="px-3.5 py-[9px]"><Placeholder className="h-3 w-4/5" /></td>
                <td className="px-3.5 py-[9px]"><div className="flex items-center gap-2"><Placeholder className="h-7 w-7 shrink-0 rounded-full" /><Placeholder className="h-3 w-2/3" /></div></td>
                <td className="px-3.5 py-[9px]"><Placeholder className="h-8 w-24 rounded-[8px]" /></td>
                <td className="px-3.5 py-[9px]"><Placeholder className="mx-auto h-8 w-8 rounded-[8px]" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex h-[58px] shrink-0 items-center justify-end gap-1.5 border-t border-[#e5e8e0] px-4 py-3 sm:px-5">
        <Placeholder className="mr-2 h-3 w-24" />
        <Placeholder className="h-[34px] w-[34px] rounded-[10px]" />
        <Placeholder className="h-[34px] w-[34px] rounded-[10px]" />
        <Placeholder className="h-[34px] w-[34px] rounded-[10px]" />
      </div>
    </div>
  )
}

export function ClientPageSkeleton({ initialView }: { initialView: 'list' | 'cards' }) {
  const searchParams = useSearchParams()
  const queryView = searchParams.get('view')
  const view = queryView === 'cards' || queryView === 'list' ? queryView : initialView

  return (
    <div role="status" aria-label="Loading clients" aria-busy="true" data-view={view} className="client-route-loading client-directory-page flex min-h-full flex-col">
      <span className="sr-only">Loading clients…</span>
      <div aria-hidden="true" className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--crm-border)] bg-[var(--crm-sidebar-bg)] p-3">
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <Placeholder className="h-9 w-full min-w-0 rounded-xl sm:w-60" />
          <div className="client-loading-view-toggle inline-flex h-9 shrink-0 items-center gap-0.5 rounded-[12px] border border-[#e5e8e0] bg-[var(--crm-panel)] p-[3px]">
            <Placeholder className="h-7 w-[70px] rounded-[9px]" />
            <Placeholder className="h-7 w-[76px] rounded-[9px]" />
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Placeholder className="h-9 w-[66px] rounded-xl" />
          <Placeholder className="h-9 w-[82px] rounded-xl" />
          <Placeholder className="client-loading-poc-filter h-9 w-[112px] rounded-xl" />
          <Placeholder className="h-9 w-[112px] rounded-xl" />
          <Placeholder className="client-loading-add-client h-9 w-[116px] rounded-xl" />
        </div>
      </div>

      {view === 'cards' ? (
        <div aria-hidden="true" className="client-loading-cards grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => <ClientCardSkeleton key={index} />)}
        </div>
      ) : <ClientTableSkeleton />}
    </div>
  )
}
