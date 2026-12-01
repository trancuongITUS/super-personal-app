export const dataStores = ['groups', 'tasks', 'changes', 'unscheduledTasks'] as const
export interface StoreMetadata {
  revision: number
  generation: number
  lastExport: { at: string; revision: number } | null
}

const initialMetadata = (): StoreMetadata => ({ revision: 0, generation: 0, lastExport: null })
const signal = new EventTarget()
const channel = typeof window !== 'undefined' && typeof BroadcastChannel === 'function'
  ? new BroadcastChannel('super-personal-tasks') : null

function dispatch(kind?: 'gym-restore') {
  signal.dispatchEvent(new Event('change'))
  if (kind === 'gym-restore') signal.dispatchEvent(new Event(kind))
}

channel?.addEventListener('message', event => dispatch(event.data))

export function notifyStore(kind?: 'gym-restore') {
  dispatch(kind)
  channel?.postMessage(kind ?? null)
}

function subscribe(event: string, listener: () => void) {
  signal.addEventListener(event, listener)
  return () => signal.removeEventListener(event, listener)
}

export const subscribeStore = (listener: () => void) => subscribe('change', listener)
export const subscribeGymRestore = (listener: () => void) => subscribe('gym-restore', listener)

export function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function transaction<T>(db: IDBDatabase, stores: string[], mode: IDBTransactionMode, action: (tx: IDBTransaction) => Promise<T>) {
  const tx = db.transaction(stores, mode)
  const committed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new Error('Giao dịch đã bị hủy.'))
  })
  try {
    const value = await action(tx)
    await committed
    return value
  } catch (error) {
    try { tx.abort() } catch { /* Already aborted by IndexedDB. */ }
    await committed.catch(() => {})
    throw error
  }
}

export async function readMetadata(tx: IDBTransaction): Promise<StoreMetadata> {
  return await result(tx.objectStore('metadata').get('state')) ?? initialMetadata()
}

function openDatabase(name: string, version: number, upgrade: (db: IDBDatabase) => void) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, version)
    let blocked = false
    request.onupgradeneeded = () => upgrade(request.result)
    request.onblocked = () => {
      blocked = true
      reject(new Error('Hãy đóng các thẻ ứng dụng cũ rồi thử lại để nâng cấp dữ liệu.'))
    }
    request.onsuccess = () => {
      const db = request.result
      if (blocked) { db.close(); return }
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  })
}

async function migrateGym(db: IDBDatabase) {
  const marker = 'gymMigrated'
  if (await result(db.transaction('metadata').objectStore('metadata').get(marker))) return

  // Version 2 closes v1 writers before the snapshot, including in other tabs.
  const legacy = await openDatabase('personal-gym', 2, old => {
    if (!old.objectStoreNames.contains('plan')) old.createObjectStore('plan')
    if (!old.objectStoreNames.contains('logs')) old.createObjectStore('logs', { keyPath: 'day' })
  })
  try {
    const [plan, logs] = await transaction(legacy, ['plan', 'logs'], 'readonly', tx => Promise.all([
      result(tx.objectStore('plan').get('week')), result(tx.objectStore('logs').getAll()),
    ]))
    await transaction(db, ['metadata', 'gymPlan', 'gymLogs'], 'readwrite', async tx => {
      const meta = tx.objectStore('metadata')
      if (await result(meta.get(marker))) return
      if (plan !== undefined) tx.objectStore('gymPlan').add(plan, 'week')
      for (const log of logs) tx.objectStore('gymLogs').add(log)
      if (plan !== undefined || logs.length) await bumpRevision(tx)
      meta.put(true, marker)
    })
  } finally { legacy.close() }
}

export async function connect() {
  const db = await openDatabase('super-personal-tasks', 4, db => {
    for (const name of dataStores) {
      if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: name === 'changes' ? ['taskId', 'origin'] : 'id' })
    }
    if (!db.objectStoreNames.contains('metadata')) db.createObjectStore('metadata')
    if (!db.objectStoreNames.contains('gymPlan')) db.createObjectStore('gymPlan')
    if (!db.objectStoreNames.contains('gymLogs')) db.createObjectStore('gymLogs', { keyPath: 'day' })
  })
  try {
    await migrateGym(db)
    return db
  } catch (error) { db.close(); throw error }
}

export async function bumpRevision(tx: IDBTransaction) {
  const metadata = tx.objectStore('metadata')
  const state = await readMetadata(tx)
  metadata.put({ ...state, revision: state.revision + 1 }, 'state')
}
