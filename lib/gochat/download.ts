import { showErrorToast } from '@/lib/ui-toast'

export async function downloadGoChatFile(messageId: string): Promise<boolean> {
  try {
    const response = await fetch(`/api/gochat/files/${messageId}?format=json`, { cache: 'no-store' })
    if (!response.ok) throw new Error('File unavailable')
    const { url } = await response.json() as { url?: string }
    if (!url) throw new Error('File unavailable')
    // Keep download responses and redirects away from the CRM page.
    const frame = document.createElement('iframe')
    frame.hidden = true
    frame.title = 'File download'
    frame.src = url
    document.body.appendChild(frame)
    window.setTimeout(() => frame.remove(), 300_000)
    return true
  } catch {
    showErrorToast("Couldn't download this file. Please try again.")
    return false
  }
}
