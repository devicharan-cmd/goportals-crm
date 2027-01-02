export type AuthEmailFlow = 'invite' | 'recovery'

// Keep links on the production host used to request them. Unknown hosts and
// local development use the primary company domain.
const PRIMARY_AUTH_ORIGIN = 'https://crm.goportals.co'
const BACKUP_AUTH_ORIGIN = 'https://goportals-crm.vercel.app'

export function authEmailCallbackUrl(flow: AuthEmailFlow, requestedOrigin?: string | null): string {
  const origin = requestedOrigin === BACKUP_AUTH_ORIGIN ? BACKUP_AUTH_ORIGIN : PRIMARY_AUTH_ORIGIN
  const url = new URL('/auth/callback', origin)
  url.searchParams.set('flow', flow)
  return url.toString()
}

export function resolveAuthEmailFlow(
  linkType: string | null | undefined,
  next: string | null | undefined,
  flowHint?: string | null,
): AuthEmailFlow | null {
  if (linkType === 'invite' || linkType === 'recovery') return linkType
  // Keep the intended action visible even when Supabase redirects a failed or
  // expired link without preserving its token type.
  if (flowHint === 'invite' || flowHint === 'recovery') return flowHint
  // The forgot-password form sets this destination when it asks Supabase for a
  // recovery email. This also labels expired recovery links correctly.
  if (next === '/auth/set-password') return 'recovery'
  return null
}
