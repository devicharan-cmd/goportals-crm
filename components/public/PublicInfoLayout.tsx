import { Logo } from '@/components/layout/Logo'

export function PublicInfoLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f4f8f8] text-slate-800">
      <header className="border-b border-[#d9e5e7] bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-6 py-5">
          <a href="/about" aria-label="GoPortals and GoChat information"><Logo className="h-9" /></a>
          <nav aria-label="Information pages" className="flex flex-wrap gap-5 text-sm font-medium text-[#045E80]">
            <a className="hover:underline" href="/about">About</a>
            <a className="hover:underline" href="/privacy">Privacy Policy</a>
            <a className="hover:underline" href="/login">Sign in</a>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-6 py-10 sm:py-16">
        <article className="rounded-2xl border border-[#d9e5e7] bg-white p-6 shadow-sm sm:p-10">{children}</article>
      </main>
      <footer className="mx-auto max-w-4xl px-6 pb-8 text-sm text-slate-500">GoPortals · <a className="hover:underline" href="https://goportals.co/">Company website</a></footer>
    </div>
  )
}
