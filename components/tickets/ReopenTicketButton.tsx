'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { RotateCcw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { errorMessage } from '@/lib/utils'
import { useSingleFlight } from '@/components/shared/useSingleFlight'

export function ReopenTicketButton({ ticketId }: { ticketId: string }) {
  const router = useRouter()
  const runOnce = useSingleFlight()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function reopen() {
    setLoading(true)
    setError('')
    const { error: rpcError } = await createClient().rpc('reopen_ticket', { p_ticket_id: ticketId, p_feedback: null })
    setLoading(false)
    if (rpcError) {
      setError(errorMessage(rpcError))
      return
    }
    setOpen(false)
    router.refresh()
  }

  return (
    <>
      <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <RotateCcw className="h-3.5 w-3.5" /> Reopen ticket
      </Button>
      <Modal open={open} onClose={() => { if (!loading) setOpen(false) }} title="Reopen ticket?"
        description="The ticket will move to Assigned. Its details and linked tasks will stay as they are.">
        <div className="space-y-3">
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="secondary" disabled={loading} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="button" size="sm" loading={loading} onClick={() => void runOnce('reopen-ticket', reopen)}>Reopen ticket</Button>
          </div>
        </div>
      </Modal>
    </>
  )
}
