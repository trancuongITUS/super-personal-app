import { emptyPlan, hasResults, previous, scheduled } from './model.ts'
import type { Cell, Plan, Workout, WorkoutOutcome } from './model.ts'
import { localDay, monthBounds } from '../tasks/schedule.ts'

const changes = typeof window !== 'undefined' && typeof BroadcastChannel === 'function'
  ? new BroadcastChannel('personal-gym-workouts') : null

export function watchWorkoutChanges(onChange: (day: string) => void) {
  const receive = (event: MessageEvent<string>) => onChange(event.data)
  changes?.addEventListener('message', receive)
  return () => changes?.removeEventListener('message', receive)
}

const messages = {
  day: 'Đã sang ngày mới.',
  closed: 'Buổi tập đã được chốt.',
  missing: 'Bài tập đã thay đổi. Hãy mở lại buổi tập.',
  confirm: 'Bài này có số liệu. Xác nhận để xóa các set đã ghi.',
  reason: 'Nhập lý do nghỉ.',
  results: 'Buổi tập đã có số liệu. Hãy dùng Hoàn thành.',
}

export class WorkoutConflict extends Error {
  readonly code: keyof typeof messages

  constructor(code: keyof typeof messages) {
    super(messages[code])
    this.code = code
  }
}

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

async function updateOpen(
  snapshot: Workout,
  update: (current: Workout, exists: boolean) => boolean | void,
  notify = false,
) {
  const tx = (await open()).transaction('logs', 'readwrite')
  const store = tx.objectStore('logs')
  const read = store.get(snapshot.day)
  let current!: Workout
  let failure: unknown
  read.onsuccess = () => {
    current = read.result ?? structuredClone(snapshot)
    try {
      if (snapshot.day !== localDay()) throw new WorkoutConflict('day')
      if (current.outcome) throw new WorkoutConflict('closed')
      if (current.id !== snapshot.id) throw new WorkoutConflict('missing')
      if (update(current, !!read.result) !== false) store.put(current)
    } catch (error) {
      failure = error
      tx.abort()
    }
  }
  try { await committed(tx) } catch (error) { throw failure ?? error }
  if (notify) changes?.postMessage(current.day)
  return current
}

export async function writeCell(snapshot: Workout, cell: Cell, value?: number | null) {
  await updateOpen(snapshot, (current, exists) => {
    const set = current.results[cell.slotId]?.[cell.index]
    if (!set) throw new WorkoutConflict('missing')
    if (!exists && value === undefined) return false
    if (value !== undefined) set[cell.field] = value
    current.cursor = cell
  })
}

export function removeExercise(snapshot: Workout, slotId: string, confirmed: boolean) {
  return updateOpen(snapshot, current => {
    const sets = current.results[slotId]
    if (!sets) throw new WorkoutConflict('missing')
    if (!confirmed && hasResults(sets)) throw new WorkoutConflict('confirm')
    current.exercises = current.exercises.filter(slot => slot.id !== slotId)
    delete current.results[slotId]
    if (current.cursor?.slotId === slotId) current.cursor = null
    current.adjusted = true
  }, true)
}

export function finishWorkout(snapshot: Workout, outcome: WorkoutOutcome) {
  return updateOpen(snapshot, workout => {
    if (outcome.kind === 'off') {
      const reason = outcome.reason.trim()
      if (!reason) throw new WorkoutConflict('reason')
      if (Object.values(workout.results).some(hasResults)) throw new WorkoutConflict('results')
      workout.outcome = { kind: 'off', reason }
    } else {
      workout.outcome = outcome
    }
    workout.cursor = null
  }, true)
}
