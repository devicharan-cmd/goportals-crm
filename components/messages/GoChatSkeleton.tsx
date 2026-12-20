export function GoChatInboxSkeleton() {
  return (
    <div role="status" aria-label="Loading conversations" aria-busy="true" className="flex min-h-0 flex-1 flex-col">
      <span className="sr-only">Loading conversations…</span>
      <div aria-hidden="true" className="border-b border-[#e5e8e0] px-[14px] pb-[10px] pt-3">
        <div className="flex items-center gap-2">
          <div className="h-9 flex-1 rounded-xl bg-[#e7ebe4] motion-safe:animate-pulse" />
          <div className="h-8 w-8 rounded-lg bg-[#e7ebe4] motion-safe:animate-pulse" />
        </div>
        <div className="mt-2 flex gap-1.5">
          {[12, 16, 14, 16].map((width, index) => <div key={index} className={`h-6 rounded-full bg-[#e7ebe4] motion-safe:animate-pulse`} style={{ width: width * 4 }} />)}
        </div>
      </div>
      <div aria-hidden="true" className="overflow-hidden">
        {[68, 81, 58, 74, 64, 79, 61, 72].map((width, index) => (
          <div key={index} className="flex items-center gap-3 border-b border-[#e5e8e0] px-4 py-3">
            <div className="h-10 w-10 shrink-0 rounded-full bg-[#e7ebe4] motion-safe:animate-pulse" />
            <div className="min-w-0 flex-1 space-y-2 motion-safe:animate-pulse">
              <div className="h-3.5 w-1/3 rounded-md bg-[#e7ebe4]" />
              <div className="h-3 rounded-md bg-[#e7ebe4]" style={{ width: `${width}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function GoChatPageSkeleton() {
  return (
    <div className="relative flex h-[calc(100dvh-64px)] min-h-0 w-full overflow-hidden bg-[#fdfdfa]">
      <aside className="flex w-full shrink-0 flex-col border-r border-[#e5e8e0] md:w-[440px]">
        <GoChatInboxSkeleton />
      </aside>
      <section aria-hidden="true" className="gochat-conversation-surface hidden min-w-0 flex-1 items-center justify-center md:flex">
        <div className="flex flex-col items-center gap-3 motion-safe:animate-pulse">
          <div className="h-20 w-20 rounded-full bg-[#e7ebe4]" />
          <div className="h-4 w-40 rounded-md bg-[#e7ebe4]" />
          <div className="h-3 w-56 rounded-md bg-[#e7ebe4]" />
        </div>
      </section>
    </div>
  )
}
