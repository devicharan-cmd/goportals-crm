import { cookies } from 'next/headers'

const columns = ['w-24', 'w-16', 'w-16', 'w-20', 'w-32', 'w-32', 'w-6']

export default async function ClientsLoading() {
  const cookieStore = await cookies()
  const cardsView = cookieStore.get('gp-client-directory-view')?.value === 'cards'

  return (
    <div role="status" aria-label="Loading clients" aria-busy="true" data-view={cardsView ? 'cards' : 'table'} className="client-route-loading motion-safe:animate-pulse space-y-4">
      <span className="sr-only">Loading clients…</span>
      <div aria-hidden="true" className="flex flex-wrap items-center gap-2 rounded-xl border border-[#d6dad0] bg-[#fbfbf8] p-3">
        <div className="h-9 w-64 max-w-full rounded-xl bg-[#e9ece4]" />
        <div className="h-9 w-28 rounded-xl bg-[#e9ece4]" />
        <div className="ml-auto flex gap-2">
          <div className="h-9 w-16 rounded-xl bg-[#e9ece4]" />
          <div className="h-9 w-20 rounded-xl bg-[#e9ece4]" />
          <div className="h-9 w-28 rounded-xl bg-[#e9ece4]" />
        </div>
      </div>

      <div aria-hidden="true" className="client-loading-cards grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => <div key={index} className="h-[278px] rounded-2xl border border-[#e5e8e0] bg-[#fdfdfa] p-[18px]">
            <div className="h-14 w-14 rounded-[15px] bg-[#e9ece4]" />
            <div className="mt-5 h-4 w-2/3 rounded bg-[#e9ece4]" />
            <div className="mt-2 h-4 w-1/2 rounded bg-[#e9ece4]" />
            <div className="mt-5 h-3 w-1/3 rounded bg-[#e9ece4]" />
          </div>)}
      </div>
      <div aria-hidden="true" className="client-loading-table min-h-[28rem] overflow-hidden rounded-2xl border border-[#e5e8e0] bg-[#fdfdfa]">
          <div className="min-w-[1040px]">
            <div className="grid grid-cols-[25%_19%_15%_16%_15%_150px_44px] border-b border-[#e5e8e0] bg-[#fdfdfa]">
              {columns.map((width, index) => <div key={index} className="border-l border-[#e5e8e0] px-3.5 py-[18px] first:border-l-0"><div className={`h-3 rounded bg-[#e9ece4] ${width}`} /></div>)}
            </div>
            {Array.from({ length: 7 }, (_, index) => <div key={index} className="grid min-h-[61px] grid-cols-[25%_19%_15%_16%_15%_150px_44px] border-b border-[#e5e8e0] last:border-b-0">
              <div className="flex min-w-0 items-center gap-2.5 border-l border-[#e5e8e0] px-3.5 py-2.5 first:border-l-0">
                <div className="h-[26px] w-[26px] shrink-0 rounded-lg bg-[#e9ece4]" />
                <div className="h-3.5 w-2/3 rounded bg-[#e9ece4]" />
              </div>
              {[0, 1, 2, 3, 4, 5].map(cell => <div key={cell} className="flex items-center border-l border-[#e5e8e0] px-3.5 py-2.5">
                {cell === 3 ? <div className="flex items-center gap-2"><div className="h-7 w-7 rounded-full bg-[#e9ece4]" /><div className="h-3 w-20 rounded bg-[#e9ece4]" /></div> : <div className={`h-3 w-2/3 rounded bg-[#e9ece4] ${cell === 5 ? 'mx-auto w-4' : ''}`} />}
              </div>)}
            </div>)}
          </div>
      </div>
    </div>
  )
}
