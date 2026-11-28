import type { Change, Group, Records, Task } from './schedule'

const dataStores = ['groups', 'tasks', 'changes'] as const
const signal = new EventTarget()
const channel = typeof window !== 'undefined' && typeof BroadcastChannel === 'function' ? new BroadcastChannel('super-personal-tasks') : null
channel?.addEventListener('message', () => signal.dispatchEvent(new Event('change')))

export function subscribeStore(listener: () => void) {
  signal.addEventListener('change', listener)
  return () => signal.removeEventListener('change', listener)
}

function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('super-personal-tasks', 2)
    request.onupgradeneeded = () => {
      const db = request.result
      for (const name of dataStores) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: name === 'changes' ? ['taskId', 'origin'] : 'id' })
        }
      }
      if (!db.objectStoreNames.contains('metadata')) db.createObjectStore('metadata')
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

interface Metadata {
  revision: number
  generation: number
  lastExport: { at: string; revision: number } | null
}
type Snapshot = Metadata & { records: Records }
export type Mutation = ({ task: Task } | { change: Change }) & { group?: Group }

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transact<T>(mode: IDBTransactionMode, action: (tx: IDBTransaction, meta: Metadata) => Promise<T>) {
  const db = await connect()
  try {
    const tx = db.transaction([...dataStores, 'metadata'], mode)
    const committed = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('Giao dịch đã bị hủy.'))
    })
    try {
      const meta: Metadata = await result(tx.objectStore('metadata').get('state')) ??
        { revision: 0, generation: 0, lastExport: null }
      const value = await action(tx, meta)
      if (mode === 'readwrite') tx.objectStore('metadata').put(meta, 'state')
      await committed
      if (mode === 'readwrite') {
        signal.dispatchEvent(new Event('change'))
        channel?.postMessage(null)
      }
      return value
    } catch (error) {
      try { tx.abort() } catch { /* Already aborted by IndexedDB. */ }
      await committed.catch(() => {})
      throw error
    }
  } finally {
    db.close()
  }
}

async function snapshot(tx: IDBTransaction, meta: Metadata): Promise<Snapshot> {
  const [groups, tasks, changes] = await Promise.all(dataStores.map(name => result(tx.objectStore(name).getAll())))
  return { ...meta, records: { groups, tasks, changes } }
}

export function readBackupStatus() {
  return transact('readonly', async (_tx, meta) => ({ revision: meta.revision, lastExport: meta.lastExport }))
}

export function readSnapshot() {
  return transact('readonly', snapshot)
}

export function recordExport(at: string, revision: number) {
  return transact('readwrite', async (_tx, meta) => {
    // File preparation and delivery can finish in different orders across tabs.
    if (!meta.lastExport || at >= meta.lastExport.at) meta.lastExport = { at, revision }
  })
}

export function restoreRecords(records: Records, expectedRevision: number) {
  return transact('readwrite', async (tx, meta) => {
    if (expectedRevision !== meta.revision) throw new Error('Dữ liệu đã thay đổi. Hãy chọn lại tệp để xem trước.')
    for (const key of dataStores) {
      const store = tx.objectStore(key)
      store.clear()
      for (const row of records[key]) store.add(row)
    }
    meta.revision++
    meta.generation++
  })
}

export class StaleFormError extends Error {}

export function loadRecords(write?: Mutation): Promise<Records>
export function loadRecords(write: Mutation | undefined, options: { snapshot: true; generation?: number }): Promise<Snapshot>
export async function loadRecords(write?: Mutation, options?: { snapshot: true; generation?: number }) {
  const current = await transact(write ? 'readwrite' : 'readonly', async (tx, meta) => {
    if (write) {
      if (options?.generation !== undefined && options.generation !== meta.generation) {
        throw new StaleFormError('Dữ liệu đã được khôi phục. Hãy tải lại trước khi chỉnh sửa.')
      }
      if (write.group) tx.objectStore('groups').put(write.group)
      if ('change' in write) {
        const store = tx.objectStore('changes')
        const existing = await result(store.get([write.change.taskId, write.change.origin]))
        store.put({ ...existing, ...write.change })
      } else {
        tx.objectStore('tasks').add(write.task)
      }
      meta.revision++
    }
    return snapshot(tx, meta)
  })
  return options ? current : current.records
}
