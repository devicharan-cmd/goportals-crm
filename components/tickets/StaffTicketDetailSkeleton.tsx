function Placeholder({ className }: { className: string }) {
  return <div aria-hidden="true" className={`dashboard-skeleton-placeholder rounded-md ${className}`} />
}

function PanelHeading({ width = 'w-28' }: { width?: string }) {
  return <div className="border-b border-slate-100 px-5 py-4"><Placeholder className={`h-4 ${width}`} /></div>
}

function PersonPanel() {
  return (
    <div className="content-card overflow-hidden">
      <PanelHeading />
      <div className="flex items-center gap-3 px-5 py-4">
        <Placeholder className="h-9 w-9 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2"><Placeholder className="h-4 w-28" /><Placeholder className="h-3 w-20" /></div>
      </div>
    </div>
  )
}

/** Shared by every staff ticket detail route, including direct loads. */
export function StaffTicketDetailSkeleton() {
  return (
    <div role="status" aria-label="Loading ticket" aria-busy="true" className="staff-ticket-detail-skeleton">
      <span className="sr-only">Loading ticket…</span>
      <div aria-hidden="true" className="mb-4 flex h-8 items-center"><Placeholder className="h-4 w-28" /></div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] 2xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          <div className="content-card space-y-4 rounded-2xl p-4">
            <div className="space-y-3 border-b border-slate-200 pb-4">
              <div className="flex gap-2"><Placeholder className="h-5 w-16" /><Placeholder className="h-5 w-20 rounded-full" /></div>
              <Placeholder className="h-7 w-3/4" />
            </div>
            <div className="space-y-3"><Placeholder className="h-5 w-36" /><Placeholder className="h-12 w-full" /></div>
            <div className="space-y-3"><Placeholder className="h-5 w-28" /><Placeholder className="h-20 w-full" /></div>
            <div className="space-y-3"><Placeholder className="h-5 w-24" /><Placeholder className="h-10 w-full" /></div>
          </div>
          <div className="content-card overflow-hidden"><PanelHeading width="w-40" /><div className="space-y-3 p-5"><Placeholder className="h-4 w-3/4" /><Placeholder className="h-4 w-1/2" /></div></div>
          <div className="content-card overflow-hidden"><PanelHeading /><div className="h-80 space-y-4 p-5">{Array.from({ length: 4 }, (_, i) => <Placeholder key={i} className="h-5 w-2/3" />)}</div></div>
        </div>
        <div className="space-y-5">
          <div className="content-card space-y-4 p-5">{Array.from({ length: 4 }, (_, i) => <div key={i} className="space-y-2"><Placeholder className="h-3 w-20" /><Placeholder className="h-9 w-full" /></div>)}</div>
          <div className="content-card overflow-hidden"><PanelHeading /><div className="space-y-4 p-5">{Array.from({ length: 4 }, (_, i) => <div key={i} className="flex justify-between gap-3"><Placeholder className="h-4 w-16" /><Placeholder className="h-4 w-24" /></div>)}</div></div>
          <PersonPanel /><PersonPanel />
        </div>
      </div>
    </div>
  )
}
