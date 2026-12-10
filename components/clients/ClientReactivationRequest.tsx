'use client'

import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Send } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/utils'

export function ClientReactivationRequest({ requestedAt }: { requestedAt: string | null }) {
  const supabase = useMemo(() => createClient(), [])
  const [requested, setRequested] = useState(!!requestedAt)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!requested) return

    let checking = false
    let stopped = false

    async function checkForActivation() {
      if (checking) return
      checking = true
      try {
        const { data, error: statusError } = await supabase.rpc('client_reactivation_access_status')
        if (stopped) return
        if (statusError) {
          setError(errorMessage(statusError))
          return
        }
        setError('')
        if (data === 'active') window.location.replace('/portal')
      } catch (statusError) {
        if (!stopped) setError(errorMessage(statusError))
      } finally {
        checking = false
      }
    }

    void checkForActivation()
    const interval = window.setInterval(() => { void checkForActivation() }, 5000)
    return () => {
      stopped = true
      window.clearInterval(interval)
    }
  }, [requested, supabase])

  async function sendRequest() {
    setBusy(true)
    setError('')
    try {
      const { error: requestError } = await supabase.rpc('request_client_reactivation')
      if (requestError) {
        setError(errorMessage(requestError))
        return
      }
      setRequested(true)
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-5">
      <Button
        className="w-full"
        loading={busy}
        disabled={requested}
        onClick={sendRequest}
      >
        {requested
          ? <><CheckCircle2 className="h-4 w-4" /> Reactivation request sent</>
          : <><Send className="h-4 w-4" /> Request account reactivation</>}
      </Button>
      {requested && (
        <p className="mt-2 text-xs text-slate-500">
          This page will open the portal automatically after your account is reactivated.
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  )
}
