import { showErrorToast } from '@/lib/ui-toast'

const key = 'gochat-downloaded-files-v1'
const eventName = 'gochat-file-downloaded'

export function downloadedGoChatFiles(): Set<string> {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) || '[]')
    return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [])
  } catch { return new Set() }
}

function recordDownload(id: string) {
  const ids = downloadedGoChatFiles()
  ids.add(id)
  try { window.localStorage.setItem(key, JSON.stringify([...ids])) } catch { /* Storage can be disabled. */ }
  window.dispatchEvent(new Event(eventName))
}

export function subscribeGoChatDownloads(callback: () => void) {
  window.addEventListener(eventName, callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener(eventName, callback)
    window.removeEventListener('storage', callback)
  }
}

export async function downloadGoChatFile(messageId: string): Promise<boolean> {
  try {
    const response = await fetch(`/api/gochat/files/${messageId}?format=json`, { cache: 'no-store' })
    if (!response.ok) throw new Error('File unavailable')
    const { url, name } = await response.json() as { url?: string; name?: string }
    if (!url) throw new Error('File unavailable')
    const file = await fetch(url)
    if (!file.ok) throw new Error('File unavailable')
    const blob = await file.blob()
    const objectUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = name || 'file'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
    recordDownload(messageId)
    return true
  } catch {
    showErrorToast("Couldn't download this file. Please try again.")
    return false
  }
}
