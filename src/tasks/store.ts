import type { Change, Group, Records, Task } from './schedule'

const stores = ['groups', 'tasks', 'changes']
function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('super-personal-tasks', 1)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('groups', { keyPath: 'id' })
      db.createObjectStore('tasks', { keyPath: 'id' })
      db.createObjectStore('changes', { keyPath: ['taskId', 'origin'] })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

export type Mutation = ({ task: Task } | { change: Change }) & { group?: Group }

// Read the post-write snapshot in the same transaction and expose it only after commit.
export async function loadRecords(write?: Mutation): Promise<Records> {
  const db = await connect()
  try {
    return await new Promise<Records>((resolve, reject) => {
      const tx = db.transaction(stores, write ? 'readwrite' : 'readonly')
      const snapshot: Records = { tasks: [], groups: [], changes: [] }
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'))
      tx.oncomplete = () => resolve(snapshot)
      function read() {
        for (const key of ['groups', 'tasks', 'changes'] as const) {
          const query = tx.objectStore(key).getAll()
          query.onsuccess = () => { snapshot[key] = query.result }
        }
      }
      try {
        if (write?.group) tx.objectStore('groups').put(write.group)
        if (write && 'change' in write) {
          const table = tx.objectStore('changes')
          const { taskId, origin } = write.change
          const existing = table.get([taskId, origin])
          existing.onsuccess = () => {
            table.put({ ...existing.result, ...write.change })
            read()
          }
        } else {
          if (write) tx.objectStore('tasks').add(write.task)
          read()
        }
      } catch (error) {
        tx.abort()
        reject(error)
      }
    })
  } finally {
    db.close()
  }
}
