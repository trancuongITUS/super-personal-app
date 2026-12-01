import { emptyPlan, previous, scheduled } from './model.ts'
import type { Cell, Plan, Workout } from './model.ts'
import { monthBounds } from '../tasks/schedule.ts'

let connection: Promise<IDBDatabase> | undefined
function open() {
  if (!connection) connection = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('personal-gym', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('plan')
      request.result.createObjectStore('logs', { keyPath: 'day' })
    }
    request.onsuccess = () => {
      const db = request.result
      db.onclose = () => { connection = undefined }
      db.onversionchange = () => { db.close(); connection = undefined }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch(error => { connection = undefined; throw error })
  return connection
}

function committed(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new Error('Giao dịch bị hủy'))
  })
}

export async function loadDay(day: string) {
  const tx = (await open()).transaction(['plan', 'logs'])
  const planRead = tx.objectStore('plan').get('week')
  const logsRead = tx.objectStore('logs').getAll()
  await committed(tx)
  const saved = planRead.result as Plan | undefined
  const plan = saved ?? emptyPlan()
  const logs = logsRead.result as Workout[]
  const workout = logs.find(log => log.day === day) ?? scheduled(plan, day)
  return { plan, configured: !!saved, workout, prior: workout && previous(logs, workout) }
}

export async function loadMonth(day: string) {
  const [first, last] = monthBounds(day)
  const tx = (await open()).transaction(['plan', 'logs'], 'readonly')
  const planRead = tx.objectStore('plan').get('week')
  const logsRead = tx.objectStore('logs').getAll(IDBKeyRange.bound(first, last))
  await committed(tx)
  return { plan: planRead.result as Plan | undefined, logs: logsRead.result as Workout[] }
}

export async function savePlan(plan: Plan) {
  const tx = (await open()).transaction('plan', 'readwrite')
  tx.objectStore('plan').put(plan, 'week')
  await committed(tx)
}

export async function writeCell(snapshot: Workout, cell: Cell, value?: number | null) {
  const tx = (await open()).transaction('logs', 'readwrite')
  const store = tx.objectStore('logs')
  const read = store.get(snapshot.day)
  read.onsuccess = () => {
    if (!read.result && value === undefined) return
    const current: Workout = read.result ?? structuredClone(snapshot)
    const set = current.results[cell.slotId]?.[cell.index]
    if (current.id !== snapshot.id || !set) { tx.abort(); return }
    if (value !== undefined) set[cell.field] = value
    current.cursor = cell
    store.put(current)
  }
  await committed(tx)
}
