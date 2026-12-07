import { Plus } from 'lucide-react'

export function EmptyTaskColumnHint() {
  return (
    <div className="pointer-events-none flex min-h-28 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white/60 px-3 text-xs font-medium text-slate-500 sm:text-sm">
      <Plus aria-hidden="true" className="h-4 w-4 shrink-0" />
      <span>Drop a task here</span>
    </div>
  )
}
