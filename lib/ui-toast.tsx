import { Check, TriangleAlert, X } from 'lucide-react'
import toast from 'react-hot-toast'

type ToastTone = 'success' | 'error'
export type ToastId = string

function showToast(message: string, tone: ToastTone) {
  const success = tone === 'success'
  return toast.custom(t => (
    <div
      className={`inline-flex w-fit max-w-[min(calc(100vw-24px),27rem)] items-start gap-3 rounded-xl border px-3.5 py-3 shadow-[0_12px_32px_rgba(15,23,42,0.14),0_2px_8px_rgba(15,23,42,0.06)] transition-all duration-200 ease-out ${
        success
          ? 'border-[#CFE39A] bg-[#F7FBEF] text-[#4D6519]'
          : 'border-red-200 bg-red-50 text-red-800'
      } ${t.visible ? 'translate-y-0 scale-100 opacity-100' : '-translate-y-1 scale-[.98] opacity-0'}`}
      role={success ? 'status' : 'alert'}
      aria-live={success ? 'polite' : 'assertive'}
    >
      <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${success ? 'bg-[#EAF4D1] text-[#5F7D1A]' : 'bg-red-100 text-red-600'}`}>
        {success
          ? <Check className="h-3.5 w-3.5" strokeWidth={3} />
          : <TriangleAlert className="h-3.5 w-3.5" strokeWidth={2.5} />}
      </span>
      <span className="min-w-0 flex-1 pt-0.5 text-sm font-medium leading-5">{message}</span>
      <button type="button" onClick={() => toast.dismiss(t.id)} aria-label="Dismiss notification" className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${success ? 'text-[#6A812F] hover:bg-[#EAF4D1] hover:text-[#405612]' : 'text-red-500 hover:bg-red-100 hover:text-red-700'}`}>
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  ), { duration: success ? 3500 : 4500, position: 'top-right' })
}

export function showSuccessToast(message: string) {
  return showToast(message, 'success')
}

export function showErrorToast(message: string) {
  return showToast(message, 'error')
}

/** Dismiss one long-lived operational toast without affecting unrelated UI feedback. */
export function dismissToast(id: ToastId | undefined) {
  if (id !== undefined) toast.dismiss(id)
}
