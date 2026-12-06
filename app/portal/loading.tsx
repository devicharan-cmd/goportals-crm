export default function PortalRouteLoading() {
  return (
    <div role="status" aria-label="Loading page" aria-busy="true" className="animate-pulse space-y-5 p-5 sm:p-6">
      <span className="sr-only">Loading page…</span>
      <div className="h-7 w-36 rounded-md bg-slate-200" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-40 rounded-2xl border border-slate-200 bg-white" />
        <div className="h-40 rounded-2xl border border-slate-200 bg-white" />
      </div>
      <div className="h-72 rounded-2xl border border-slate-200 bg-white" />
    </div>
  )
}
