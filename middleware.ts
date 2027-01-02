import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Routes anyone can open.
const PUBLIC_PREFIXES = ['/login', '/signup', '/forgot-password', '/auth']
// Public informational pages contain only static content. Keep this an exact
// allowlist so related CRM routes and APIs still require authentication.
const PUBLIC_INFORMATION_PATHS = new Set(['/about', '/privacy'])
// Routes for clients who have not finished signup / are waiting for approval.
const CLIENT_GATE_PREFIXES = ['/onboarding', '/pending']
const STAFF_PREFIXES = ['/dashboard', '/tickets', '/tasks', '/urgent', '/clients', '/team', '/reports', '/notifications', '/admin', '/settings', '/profile', '/messages']

const startsWithAny = (path: string, prefixes: string[]) =>
  prefixes.some(p => path === p || path.startsWith(p + '/'))

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname
  const isApi = path === '/api' || path.startsWith('/api/')
  if (isApi) request.headers.delete('x-user-id')

  if (PUBLIC_INFORMATION_PATHS.has(path) && ['GET', 'HEAD'].includes(request.method)) {
    request.headers.delete('x-user-id')
    return NextResponse.next({ request })
  }

  // Public auth endpoints, cron endpoints and callbacks authenticate themselves.
  if (path.startsWith('/api/auth/') || path.startsWith('/api/cron/') || path === '/auth' || path.startsWith('/auth/')) {
    // This header is an internal optimization for Server Components. Never
    // let an API/auth request carry a caller-supplied identity into a handler.
    request.headers.delete('x-user-id')
    return NextResponse.next({ request })
  }

  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        },
      },
    }
  )

  // The project's ES256 access tokens can be verified against Supabase's
  // cached JWKS locally. Unlike getUser(), this avoids an Auth HTTP request
  // on every protected page navigation while still verifying the JWT.
  const { data: verifiedToken, error: claimsError } = await supabase.auth.getClaims()
  const userId = verifiedToken?.claims.sub

  if (userId) {
    const { data: status, error: sessionError } = await supabase.rpc('crm_daily_logout_status')
    if (sessionError) {
      if (startsWithAny(path, PUBLIC_PREFIXES)) return response
      if (isApi) return NextResponse.json({ error: 'Session verification is temporarily unavailable.' }, { status: 503 })
      return new NextResponse('Session verification is temporarily unavailable.', { status: 503 })
    }
    if (status && status.active === false) {
      request.cookies.getAll().forEach(({ name }) => {
        if (name.startsWith('sb-') && (name.includes('auth-token') || name.includes('code-verifier'))) {
          response.cookies.set(name, '', { path: '/', maxAge: 0 })
        }
      })
      if (isApi) {
        const denied = NextResponse.json({ error: 'Sign in again.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
        response.cookies.getAll().forEach(c => denied.cookies.set(c))
        return denied
      }
      if (startsWithAny(path, PUBLIC_PREFIXES)) return response
      const redirect = NextResponse.redirect(new URL('/login?reason=daily-logout', request.url))
      response.cookies.getAll().forEach(c => redirect.cookies.set(c))
      return redirect
    }
  }
  if (isApi) return response

  // A browser can retain an expired/revoked refresh token (for example after
  // local auth state was reset). Clear its Supabase auth cookie chunks so the
  // same bad token is not retried on every navigation. Other auth/network
  // errors are left alone so a transient outage does not sign users out.
  if (
    claimsError &&
    ['refresh_token_not_found', 'invalid_refresh_token'].includes(claimsError.code ?? '')
  ) {
    request.cookies.getAll().forEach(({ name }) => {
      if (name.startsWith('sb-') && (name.includes('auth-token') || name.includes('code-verifier'))) {
        response.cookies.set(name, '', { path: '/', maxAge: 0 })
      }
    })
  }

  // Hand the verified user id to Server Components via a request header so
  // getProfile() doesn't need a second round-trip to Supabase Auth to
  // re-verify the same token on every navigation (this was doubling the
  // auth latency on every section switch). Always set/clear it here —
  // never trust a client-supplied value.
  if (userId) {
    request.headers.set('x-user-id', userId)
    const pendingCookies = response.cookies.getAll()
    response = NextResponse.next({ request })
    pendingCookies.forEach(c => response.cookies.set(c))
  } else {
    request.headers.delete('x-user-id')
  }

  const go = (to: string) => {
    if (path === to) return response
    const res = NextResponse.redirect(new URL(to, request.url))
    response.cookies.getAll().forEach(c => res.cookies.set(c))   // keep refreshed session
    return res
  }

  if (!userId) {
    return startsWithAny(path, PUBLIC_PREFIXES) ? response : go('/login')
  }

  // The staff and portal layouts verify profile status and role on the server.
  // Let them do that once instead of querying profiles here and again during
  // the page render. The verified user id is forwarded through x-user-id.
  if (startsWithAny(path, STAFF_PREFIXES) || startsWithAny(path, ['/portal'])) return response

  const { data: profile } = await supabase
    .from('profiles').select('role, status').eq('id', userId).single()

  if (!profile) return startsWithAny(path, PUBLIC_PREFIXES) ? response : go('/login?error=no_profile')

  // Suspended / rejected accounts
  if (profile.status === 'suspended' || profile.status === 'rejected') {
    return path === '/blocked' ? response : go('/blocked')
  }

  // ── Client ──
  if (profile.role === 'client') {
    let gate: string | null = null
    if (profile.status === 'pending') {
      const [{ data: client }, { data: needsAgreement }] = await Promise.all([
        supabase.from('clients').select('id').eq('owner_id', userId).maybeSingle(),
        supabase.rpc('needs_agreement'),
      ])
      gate = !client || needsAgreement ? '/onboarding' : '/pending'
    } else {
      const { data: needsAgreement } = await supabase.rpc('needs_agreement')
      if (needsAgreement) gate = '/onboarding'
    }

    if (gate) return startsWithAny(path, [gate]) ? response : go(gate)
    return path.startsWith('/portal') ? response : go('/portal')
  }

  // ── Staff ──
  if (profile.status !== 'active') return path === '/blocked' ? response : go('/blocked')
  if (path.startsWith('/admin') && !['super_admin', 'manager'].includes(profile.role)) return go('/dashboard')
  if (startsWithAny(path, ['/clients']) && !['super_admin', 'manager', 'team_lead', 'employee'].includes(profile.role)) return go('/dashboard')
  if (startsWithAny(path, ['/reports']) && !['super_admin', 'manager'].includes(profile.role)) return go('/dashboard')
  if (path.startsWith('/team') && profile.role === 'employee') return go('/dashboard')
  if (startsWithAny(path, STAFF_PREFIXES)) return response
  return go('/dashboard')
}

export const config = {
  // Supabase SSR relies on Node APIs that the Edge runtime does not expose.
  runtime: 'nodejs',
  matcher: ['/((?!_next/static|_next/image|favicon.ico|logo.png|.*\\.(?:css|js|map|txt|xml|ico|svg|png|jpg|jpeg|gif|webp|woff|woff2|ttf|otf)$).*)'],
}
