'use client'

export type OutboxEntry = {
  id: string
  profileId: string
  conversationId: string
  body: string
  replyTo: string | null
  createdAt: string
  failed?: boolean
}

function openOutbox(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('gochat-outbox', 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('messages', { keyPath: 'id' })
      store.createIndex('profileId', 'profileId')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openOutbox()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('messages', mode)
    const request = action(tx.objectStore('messages'))
    tx.oncomplete = () => { db.close(); resolve(request.result) }
    tx.onabort = () => { db.close(); reject(tx.error ?? request.error) }
    tx.onerror = () => { db.close(); reject(tx.error ?? request.error) }
  })
}

export const chatOutbox = {
  put: (entry: OutboxEntry) => transact('readwrite', store => store.put(entry)),
  remove: (id: string) => transact('readwrite', store => store.delete(id)),
  list: (profileId: string) => transact<OutboxEntry[]>('readonly', store => store.index('profileId').getAll(profileId)),
  clear: async (profileId: string) => {
    const entries = await chatOutbox.list(profileId)
    for (const entry of entries) await chatOutbox.remove(entry.id)
  },
}
