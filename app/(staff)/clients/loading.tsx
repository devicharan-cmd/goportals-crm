export default function ClientsLoading() {
  return <div role="status" aria-label="Loading clients" className="animate-pulse space-y-5">
    <span className="sr-only">Loading clients…</span>
    <div className="flex flex-wrap gap-3 rounded-xl border border-[#dfe3da] bg-[#fdfdfa] p-4">
      <div className="h-10 w-64 rounded-xl bg-[#e9ece4]" />
      <div className="h-10 w-40 rounded-xl bg-[#e9ece4]" />
      <div className="h-10 w-40 rounded-xl bg-[#e9ece4]" />
    </div>
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {Array.from({ length: 8 }, (_, index) => <div key={index} className="h-[300px] rounded-[20px] border border-[#e1e5db] bg-[#fdfdfa] p-5">
        <div className="h-20 w-20 rounded-full bg-[#e9ece4]" />
        <div className="mt-5 h-5 w-2/3 rounded bg-[#e9ece4]" />
        <div className="mt-2 h-4 w-1/2 rounded bg-[#e9ece4]" />
        <div className="mt-5 h-6 w-20 rounded bg-[#e9ece4]" />
      </div>)}
    </div>
  </div>
}
