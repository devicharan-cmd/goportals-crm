import { createClient } from '@/lib/supabase/client'
import { showErrorToast } from '@/lib/ui-toast'
import { sha256 } from '@noble/hashes/sha2.js'

export type GoChatDownloadState = { phase: 'download' | 'downloading' | 'resume' | 'complete'; received: number; total: number; error?: string }
type FileInfo = { name: string; size: number; version: string; sha256?: string | null; verified?: boolean }
const empty: GoChatDownloadState = { phase: 'download', received: 0, total: 0 }
const states = new Map<string, GoChatDownloadState>()
const running = new Map<string, Promise<boolean>>()
const eventName = 'gochat-file-downloaded'
const requestBytes = 8 * 1024 * 1024
let channel: BroadcastChannel | null = null
let lastProgressNotice = 0
let watchingStorage = false

function connectChannel() {
  if (!watchingStorage) {
    watchingStorage = true
    const refreshSavedFiles = () => { for (const id of states.keys()) void refreshGoChatDownloadState(id) }
    window.addEventListener('focus', refreshSavedFiles)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSavedFiles() })
  }
  if (channel || typeof BroadcastChannel === 'undefined') return
  channel = new BroadcastChannel('gochat-downloads')
  channel.onmessage = event => {
    const { id, state } = event.data ?? {}
    if (typeof id !== 'string' || !state || typeof state.phase !== 'string') return
    states.set(id, state)
    window.dispatchEvent(new CustomEvent(eventName, { detail: id }))
  }
}

function publish(id: string, state: GoChatDownloadState) {
  states.set(id, state)
  const now = Date.now()
  if (state.phase === 'downloading' && now - lastProgressNotice < 120) return
  lastProgressNotice = now
  window.dispatchEvent(new CustomEvent(eventName, { detail: id }))
  connectChannel()
  channel?.postMessage({ id, state })
}
export const getGoChatDownloadState = (id: string) => states.get(id) ?? empty
export const downloadedGoChatFiles = () => new Set([...states].filter(([, state]) => state.phase === 'complete').map(([id]) => id))
export function subscribeGoChatDownloads(callback: () => void, id?: string) {
  connectChannel()
  const listener = (event: Event) => {
    if (!id || (event as CustomEvent<string>).detail === id) callback()
  }
  window.addEventListener(eventName, listener)
  return () => window.removeEventListener(eventName, listener)
}

async function folderFor(id: string, create: boolean) {
  const user = (await createClient().auth.getSession()).data.session?.user
  if (!user) throw new Error('Sign in to download this file.')
  if (!navigator.storage?.getDirectory) throw new Error('Resumable downloads are unavailable in this browser.')
  const root = await navigator.storage.getDirectory()
  const folder = await root.getDirectoryHandle('gochat-downloads', { create })
  return folder.getDirectoryHandle(user.id, { create })
}
async function readInfo(folder: FileSystemDirectoryHandle, id: string): Promise<FileInfo | null> {
  try {
    const value = JSON.parse(await (await folder.getFileHandle(`${id}.json`)).getFile().then(file => file.text())) as FileInfo
    return value && typeof value.name === 'string' && typeof value.version === 'string' && Number.isSafeInteger(value.size) && value.size > 0 ? value : null
  } catch { return null }
}
async function writeInfo(folder: FileSystemDirectoryHandle, id: string, info: FileInfo) {
  const writer = await (await folder.getFileHandle(`${id}.json`, { create: true })).createWritable()
  await writer.write(JSON.stringify(info))
  await writer.close()
}
async function savedBytes(folder: FileSystemDirectoryHandle, id: string) {
  try { return (await (await folder.getFileHandle(`${id}.part`)).getFile()).size }
  catch { return 0 }
}
async function clearSaved(folder: FileSystemDirectoryHandle, id: string) {
  for (const suffix of ['part', 'json']) try { await folder.removeEntry(`${id}.${suffix}`) } catch { /* Missing file. */ }
}
async function rewindUnverifiedFile(folder: FileSystemDirectoryHandle, id: string, size: number) {
  const writer = await (await folder.getFileHandle(`${id}.part`)).createWritable({ keepExistingData: true })
  const remaining = Math.max(0, size - requestBytes)
  await writer.truncate(remaining)
  await writer.close()
  return remaining
}
async function verifyFile(folder: FileSystemDirectoryHandle, id: string, info: FileInfo) {
  const file = await (await folder.getFileHandle(`${id}.part`)).getFile()
  if (file.size !== info.size) return false
  if (!info.sha256) return true
  const hash = sha256.create()
  for (let offset = 0; offset < file.size; offset += 2 * 1024 * 1024)
    hash.update(new Uint8Array(await file.slice(offset, offset + 2 * 1024 * 1024).arrayBuffer()))
  return Array.from(hash.digest(), byte => byte.toString(16).padStart(2, '0')).join('') === info.sha256
}
export async function refreshGoChatDownloadState(id: string) {
  if (running.has(id)) return
  try {
    const folder = await folderFor(id, false)
    const info = await readInfo(folder, id)
    let received = await savedBytes(folder, id)
    if (info && received === info.size && !info.verified) {
      if (!info.sha256) received = await rewindUnverifiedFile(folder, id, info.size)
      else if (await verifyFile(folder, id, info)) { info.verified = true; await writeInfo(folder, id, info) }
      else { await clearSaved(folder, id); publish(id, empty); return }
    }
    publish(id, info && received <= info.size
      ? { phase: received === info.size && info.verified ? 'complete' : received > 0 ? 'resume' : 'download', received, total: info.size }
      : empty)
  } catch { publish(id, empty) }
}
async function saveCopy(folder: FileSystemDirectoryHandle, id: string, name: string) {
  const url = URL.createObjectURL(await (await folder.getFileHandle(`${id}.part`)).getFile())
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 600_000)
}
async function transfer(id: string): Promise<boolean> {
  let folder: FileSystemDirectoryHandle | null = null
  try {
    folder = await folderFor(id, true)
    const metadata = await fetch(`/api/gochat/files/${id}?format=json`, { cache: 'no-store' })
    if (!metadata.ok) throw new Error('File unavailable.')
    const info = await metadata.json() as FileInfo
    if (!info.name || !info.version || !Number.isSafeInteger(info.size) || info.size <= 0) throw new Error('File unavailable.')
    let previous = await readInfo(folder, id)
    let received = await savedBytes(folder, id)
    if (!previous || previous.version !== info.version || previous.size !== info.size || received > info.size) {
      await clearSaved(folder, id)
      await writeInfo(folder, id, info)
      previous = info
      received = 0
    }
    if (received === info.size) {
      if (!previous.verified && !info.sha256) received = await rewindUnverifiedFile(folder, id, info.size)
    }
    if (received === info.size) {
      if (!previous.verified && !await verifyFile(folder, id, info)) {
        await clearSaved(folder, id)
        throw new Error('File verification failed. Download again.')
      }
      if (!previous.verified) await writeInfo(folder, id, { ...info, verified: true })
      await saveCopy(folder, id, info.name)
      publish(id, { phase: 'complete', received, total: info.size })
      return true
    }
    publish(id, { phase: 'downloading', received, total: info.size })
    while (received < info.size) {
      const start = received
      const end = Math.min(info.size - 1, start + requestBytes - 1)
      const response = await fetch(`/api/gochat/files/${id}?format=stream`, {
        headers: { Range: `bytes=${start}-${end}` }, cache: 'no-store',
      })
      const match = response.headers.get('Content-Range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/)
      if (!response.ok || (response.status !== 200 && response.status !== 206)
        || (response.status === 206 && (!match || Number(match[1]) !== start || Number(match[2]) !== end || Number(match[3]) !== info.size))
        || response.headers.get('X-GoChat-File-Version') !== info.version
        || Number(response.headers.get('X-GoChat-File-Size')) !== info.size || !response.body)
        throw new Error('Download could not continue.')
      // A storage provider may ignore Range. A full 200 response can still be saved,
      // but only after its headers identify the same file and we restart at byte zero.
      const fullResponse = response.status === 200
      if (fullResponse) {
        const length = response.headers.get('Content-Length')
        if (length && Number(length) !== info.size) throw new Error('File size changed during download.')
        if (received) {
          await clearSaved(folder, id)
          await writeInfo(folder, id, info)
          received = 0
        }
      }
      const expectedEnd = fullResponse ? info.size : end + 1
      const reader = response.body.getReader()
      const handle = await folder.getFileHandle(`${id}.part`, { create: true })
      const batch: Uint8Array[] = []
      let batchSize = 0
      let streamed = received
      async function flush() {
        if (!batchSize) return
        const writer = await handle.createWritable({ keepExistingData: true })
        await writer.seek(received)
        for (const chunk of batch) await writer.write(chunk as BlobPart)
        await writer.close()
        received += batchSize
        batch.length = 0
        batchSize = 0
      }
      try {
        for (;;) {
          const item = await reader.read()
          if (item.done) break
          streamed += item.value.byteLength
          if (streamed > expectedEnd) throw new Error('File size changed during download.')
          batch.push(item.value)
          batchSize += item.value.byteLength
          if (batchSize >= 1024 * 1024) await flush()
          publish(id, { phase: 'downloading', received: streamed, total: info.size })
        }
        await flush()
      } catch (error) {
        try { await flush() } catch { /* Previously committed bytes remain available. */ }
        throw error
      } finally { reader.releaseLock() }
      if (received !== expectedEnd) throw new Error('Download stopped before the full file arrived.')
    }
    if (received !== info.size)
      throw new Error('Download stopped before the full file arrived.')
    if (!await verifyFile(folder, id, info)) {
      await clearSaved(folder, id)
      throw new Error('File verification failed. Download again.')
    }
    await writeInfo(folder, id, { ...info, verified: true })
    await saveCopy(folder, id, info.name)
    publish(id, { phase: 'complete', received, total: info.size })
    return true
  } catch (error) {
    const message = error instanceof Error && /quota|space|storage/i.test(error.message)
      ? 'Not enough storage space. Free space and try again.'
      : error instanceof Error ? error.message : "Couldn't download this file. Please try again."
    showErrorToast(message)
    if (folder) {
      try {
        const info = await readInfo(folder, id)
        const received = await savedBytes(folder, id)
        publish(id, { phase: info?.verified && received === info.size ? 'complete'
          : info && received > 0 && received < info.size ? 'resume' : 'download', received, total: info?.size ?? 0, error: message })
      } catch { publish(id, { ...empty, error: message }) }
    } else publish(id, { ...empty, error: message })
    return false
  }
}
export async function downloadGoChatFile(id: string): Promise<boolean> {
  const existing = running.get(id)
  if (existing) return existing
  connectChannel()
  const task: Promise<boolean> = (navigator.locks
    ? navigator.locks.request(`gochat-download:${id}`, { ifAvailable: true }, async lock => lock ? await transfer(id) : false)
    : transfer(id)).then(async result => await result).finally(() => running.delete(id))
  running.set(id, task)
  return task
}
