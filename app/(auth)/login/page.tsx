'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Alert, Field } from '@/components/ui/primitives'
import { PasswordInput } from '@/components/auth/PasswordInput'
import { useSingleFlight } from '@/components/shared/useSingleFlight'

function LoginForm() {
  const router = useRouter()
  const runOnce = useSingleFlight()
  const [passwordUpdated, setPasswordUpdated] = useState(false)
  const [passwordSet, setPasswordSet] = useState(false)
  const passwordRef = useRef<HTMLInputElement>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Read redirect flags after hydration instead of useSearchParams(), which
  // would move this page's content behind a client-rendered Suspense boundary.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setPasswordUpdated(params.get('password-updated') === '1')
    setPasswordSet(params.get('password-set') === '1')
    if (params.get('error') === 'no_profile') {
      setError('Your account is not set up yet. Please contact GoPortals.')
    }
  }, [])

  // Arriving straight from choosing a password, the browser offers to fill the
  // one just set. Start from an empty box so nobody signs in on a value they
  // did not type (the field is controlled, so an autofill never reaches state).
  useEffect(() => {
    if (!passwordUpdated && !passwordSet) return
    const clear = () => { if (passwordRef.current) passwordRef.current.value = '' }
    clear()
    const timer = setTimeout(clear, 300)
    return () => clearTimeout(timer)
  }, [passwordUpdated, passwordSet])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const supabase = createClient()
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        if (error.message === 'Invalid login credentials') {
          try {
            const accountResponse = await fetch('/api/auth/account-exists', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email: email.trim().toLowerCase() }),
            })
            const accountStatus = await accountResponse.json() as { exists?: boolean }
            setError(accountResponse.ok && accountStatus.exists === false
              ? 'No account exists for this email.'
              : 'Wrong email or password.')
          } catch {
            setError('Wrong email or password.')
          }
        } else {
          setError(error.message)
        }
        setLoading(false)
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', data.user.id)
        .maybeSingle()

      if (profileError || !profile) {
        setError(profileError ? 'Unable to load your account. Please try again.' : 'Your account is not set up yet. Please contact GoPortals.')
        setLoading(false)
        return
      }

      router.replace(profile.role === 'client' ? '/portal' : '/dashboard')
    } catch {
      setError('Unable to sign in right now. Check your connection and try again.')
      setLoading(false)
    }
  }

  return (
    <>
      <h2 className="text-2xl font-bold">Welcome back</h2>
      <p className="mt-1 text-sm text-slate-500">Sign in to your GoPortals workspace.</p>

      <form action="#" method="post" onSubmit={event => { event.preventDefault(); void runOnce('sign-in', () => handleSubmit(event)) }} className="mt-8 space-y-4">
        {passwordUpdated && <Alert tone="success">Password updated successfully. Please log in with your new password.</Alert>}
        {passwordSet && <Alert tone="success">Password set successfully. Please log in with your new password.</Alert>}
        {error && <Alert>{error}</Alert>}
        <Field label="Email">
          <input id="login-email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}
                 className="form-field" placeholder="you@company.com" />
        </Field>
        <Field label="Password" htmlFor="login-password">
          <PasswordInput id="login-password" ref={passwordRef} required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
        </Field>
        <div className="flex justify-end">
          <Link href="/forgot-password" className="text-sm font-medium text-[#045E80] hover:text-[#034C68]">Forgot password?</Link>
        </div>
        <Button type="submit" size="lg" loading={loading} className="w-full">
          {loading ? 'Signing in' : 'Sign in'}
        </Button>
      </form>

      <p className="mt-8 text-center text-sm text-slate-500">
        New brand? Contact GoPortals and we&apos;ll send you an invite.
      </p>
    </>
  )
}

export default function LoginPage() {
  return <LoginForm />
}
