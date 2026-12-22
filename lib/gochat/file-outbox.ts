'use client'

import type { SupabaseClient } from '@supabase/supabase-js'
import { describeGoChatSelection, GOCHAT_FILE_LIMITS, type GoChatUploadMode } from './files'
import { sendGoChatFile, type FileProgress } from './upload'

export type FileEntry = {
  id: string; profileId: string; conversationId: string; file: File; mode: GoChatUploadMode
  caption: string; createdAt: string; failed?: boolean; waitingSince?: number; uploadedPath?: string
  volatile?: boolean
}
type Activity = { phase: 'waiting' | 'failed' | FileProgress['phase']; percent: number }
const activity = new Map<string, Activity>()
const controllers = new Map<string, AbortController>()
// Files remain usable in the current tab when browser storage is unavailable.
const memoryFiles = new Map<string, FileEntry>()
let storageUnavailable = false
let channel: BroadcastChannel | undefined
const changed = () => {
  window.dispatchEvent(new Event('gochat-file-outbox-changed'))
  channel?.postMessage({ type: 'changed' })
}

export function listenForFileOutboxChanges() {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const connection = new BroadcastChannel('gochat-file-outbox')
  channel = connection
  connection.onmessage = event => {
    if (event.data?.type === 'changed') window.dispatchEvent(new Event('gochat-file-outbox-changed'))
    if (event.data?.type === 'progress') {
      activity.set(event.data.id, event.data.activity)
      window.dispatchEvent(new Event('gochat-file-outbox-progress'))
    }
    if (event.data?.type === 'sent') window.dispatchEvent(new CustomEvent('gochat-file-outbox-sent', { detail: event.data.entry }))
  }
  return () => { if (channel === connection) channel = undefined; connection.close() }
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('gochat-file-outbox', 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('files', { keyPath: 'id' })
      store.createIndex('profileId', 'profileId')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode)
    const request = action(tx.objectStore('files'))
    tx.oncomplete = () => { db.close(); resolve(request.result) }
    tx.onabort = tx.onerror = () => { db.close(); reject(tx.error ?? request.error) }
  })
}
export const fileOutbox = {
  list: async (profileId: string) => {
    let stored: FileEntry[] = []
    try {
      stored = await transaction<FileEntry[]>('readonly', store => store.index('profileId').getAll(profileId))
      storageUnavailable = false
    } catch {
      storageUnavailable = true
    }
    const merged = new Map(stored.map(entry => [entry.id, entry]))
    for (const entry of memoryFiles.values()) if (entry.profileId === profileId) merged.set(entry.id, entry)
    return [...merged.values()]
  },
  isStorageUnavailable: () => storageUnavailable,
  put: async (entry: FileEntry) => {
    if (entry.volatile || memoryFiles.has(entry.id)) memoryFiles.set(entry.id, { ...entry, volatile: true })
    else await transaction('readwrite', store => store.put(entry))
    changed()
  },
  add: async (entries: FileEntry[]) => {
    let durable = true
    try {
      await transaction('readwrite', store => {
        for (const entry of entries) store.add(entry)
        return store.count()
      })
      storageUnavailable = false
    } catch {
      storageUnavailable = true
      durable = false
      for (const entry of entries) memoryFiles.set(entry.id, { ...entry, volatile: true })
    }
    changed(); window.dispatchEvent(new Event('gochat-file-outbox-start'))
    if (durable && navigator.storage?.persist) void navigator.storage.persist().catch(() => false)
    return durable
  },
  remove: async (id: string) => {
    controllers.get(id)?.abort()
    if (memoryFiles.has(id)) memoryFiles.delete(id)
    else await transaction('readwrite', store => store.delete(id))
    activity.delete(id); changed()
  },
  state: (id: string): Activity | undefined => activity.get(id),
  retry: async (entry: FileEntry) => {
    activity.delete(entry.id); await fileOutbox.put({ ...entry, failed: false, waitingSince: undefined })
    window.dispatchEvent(new Event('gochat-file-outbox-start'))
  },
}

// One tab owns the queue while sending. Stable message IDs make finalization idempotent.
export async function flushFileOutbox(client: SupabaseClient, profileId: string) {
  const run = async () => {
    const stored = await fileOutbox.list(profileId)
    if (!navigator.onLine) {
      for (const entry of stored.filter(item => !item.failed)) {
        activity.set(entry.id, { phase: 'waiting', percent: 0 })
        if (!entry.waitingSince) await fileOutbox.put({ ...entry, waitingSince: Date.now() })
      }
      changed()
      return
    }
    const entries = stored.filter(entry => !entry.failed && !controllers.has(entry.id))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    // Limit simultaneous transfers, including server-side verification.
    for (let i = 0; i < entries.length && navigator.onLine; i += 3) {
      await Promise.all(entries.slice(i, i + 3).map(async entry => {
        if (entry.waitingSince) await fileOutbox.put({ ...entry, waitingSince: undefined })
        const controller = new AbortController()
        let currentEntry = entry
        controllers.set(entry.id, controller)
        activity.set(entry.id, { phase: 'hashing', percent: 0 }); changed()
        try {
          await sendGoChatFile(client, entry.conversationId, profileId, entry.file, entry.mode, controller.signal,
            progress => {
              const previous = activity.get(entry.id)
              activity.set(entry.id, progress)
              // The card displays the phase spinner, so notify only when it changes.
              if (previous?.phase === progress.phase) return
              window.dispatchEvent(new Event('gochat-file-outbox-progress'))
              channel?.postMessage({ type: 'progress', id: entry.id, activity: progress })
            }, entry.id, entry.caption, entry.uploadedPath, async uploadedPath => {
              currentEntry = { ...entry, uploadedPath }
              await fileOutbox.put(currentEntry)
            })
          await fileOutbox.remove(entry.id)
          const detail = { id: entry.id, profileId, conversationId: entry.conversationId }
          window.dispatchEvent(new CustomEvent('gochat-file-outbox-sent', { detail }))
          channel?.postMessage({ type: 'sent', entry: detail })
        } catch {
          if (!controller.signal.aborted) {
            if (!navigator.onLine) activity.set(entry.id, { phase: 'waiting', percent: 0 })
            else {
              activity.set(entry.id, { phase: 'failed', percent: 0 })
              await fileOutbox.put({ ...currentEntry, failed: true }).catch(() => {})
            }
          } else activity.set(entry.id, { phase: 'waiting', percent: 0 })
        } finally { controllers.delete(entry.id); changed() }
      }))
    }
  }
  if (navigator.locks) await navigator.locks.request('gochat-file-send:' + profileId, { ifAvailable: true }, lock => lock ? run() : undefined)
  else await run()
}

export function pauseFileUploads() {
  for (const controller of controllers.values()) controller.abort()
}

export function validateFileSelection(file: File, mode: GoChatUploadMode) {
  const info = describeGoChatSelection(file.name, file.type, mode)
  return !!info && file.size > 0 && file.size <= GOCHAT_FILE_LIMITS[info.kind]
}
