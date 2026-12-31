import { AppShell } from '@/components/layout/AppShell'
import { requireStaff } from '@/lib/auth'
import { GoChatCallProvider } from '@/components/messages/GoChatCallProvider'

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const profileStartedAt = performance.now()
  const me = await requireStaff()
  if (process.env.VERCEL_ENV === 'production') {
    console.info('staff layout timing', { profileMs: Math.round(performance.now() - profileStartedAt) })
  }

  return (
    <GoChatCallProvider userId={me.id}><AppShell
      user={{ id: me.id, name: me.full_name, email: me.email, role: me.role, jobTitle: me.job_title, avatarUrl: me.avatar_url }}
      counts={{ notifications: 0, urgent: 0, approvals: 0 }}
    >
      {children}
    </AppShell></GoChatCallProvider>
  )
}
