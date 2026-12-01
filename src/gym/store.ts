import { bumpRevision, connect, notifyStore, result, transaction } from '../storage.ts'
import { calendarEntry, emptyPlan, hasResults, previous, scheduled } from './model.ts'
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

async function withStores<T>(stores: string[], mode: IDBTransactionMode, action: (tx: IDBTransaction) => Promise<T>) {
  const db = await connect()
  try { return await transaction(db, stores, mode, action) }
  finally { db.close() }
}

async function gymGeneration(tx: IDBTransaction): Promise<number> {
  return await result(tx.objectStore('metadata').get('gymGeneration')) ?? 0
}

async function checkGeneration(tx: IDBTransaction, expected?: number) {
  if (expected !== undefined && expected !== await gymGeneration(tx)) {
    throw new Error('Dữ liệu Gym đã được khôi phục. Hãy mở lại buổi tập.')
  }
}

export async function loadDay(day: string) {
  return withStores(['gymPlan', 'gymLogs', 'metadata'], 'readonly', async tx => {
    const [saved, logs, generation]: [Plan | undefined, Workout[], number] = await Promise.all([
      result(tx.objectStore('gymPlan').get('week')), result(tx.objectStore('gymLogs').getAll()), gymGeneration(tx),
    ])
    const plan = saved ?? emptyPlan()
    const workout = logs.find(log => log.day === day) ?? scheduled(plan, day)
    return { plan, configured: !!saved, workout, prior: workout && previous(logs, workout), generation }
  })
}

export async function loadMonth(day: string) {
  const [first, last] = monthBounds(day)
  return withStores(['gymPlan', 'gymLogs', 'metadata'], 'readonly', async tx => {
    const [plan, logs, generation]: [Plan | undefined, Workout[], number] = await Promise.all([
      result(tx.objectStore('gymPlan').get('week')), result(tx.objectStore('gymLogs').getAll(IDBKeyRange.bound(first, last))), gymGeneration(tx),
    ])
    return { plan, logs, generation }
  })
}

export async function savePlan(plan: Plan, generation?: number) {
  await withStores(['gymPlan', 'metadata'], 'readwrite', async tx => {
    await checkGeneration(tx, generation)
    tx.objectStore('gymPlan').put(plan, 'week')
    await bumpRevision(tx)
  })
  notifyStore()
}

async function updateOpen(
  snapshot: Workout,
  update: (current: Workout, exists: boolean) => boolean | void,
  generation?: number,
  actionScope?: 'today' | 'calendar',
) {
  const stores = ['gymLogs', 'metadata']
  if (actionScope === 'calendar') stores.push('gymPlan')
  const { current, changed } = await withStores(stores, 'readwrite', async tx => {
    await checkGeneration(tx, generation)
    const store = tx.objectStore('gymLogs')
    const saved: Workout | undefined = await result(store.get(snapshot.day))
    let current = saved ?? structuredClone(snapshot)
    if (actionScope === 'calendar' && !saved?.outcome && !saved?.adjusted && !Object.values(saved?.results ?? {}).some(hasResults)) {
      const plan: Plan | undefined = await result(tx.objectStore('gymPlan').get('week'))
      const entry = calendarEntry(snapshot.day, localDay(), plan, saved)
      if (entry.kind !== 'planned' || entry.workout.id !== snapshot.id ||
          JSON.stringify(entry.workout.exercises) !== JSON.stringify(snapshot.exercises)) {
        throw new WorkoutConflict('missing')
      }
      current = entry.workout
    }
    if (actionScope !== 'calendar' && snapshot.day !== localDay()) throw new WorkoutConflict('day')
    if (current.outcome) throw new WorkoutConflict('closed')
    if (current.id !== snapshot.id) throw new WorkoutConflict('missing')
    const changed = update(current, !!saved) !== false
    if (changed) {
      store.put(current)
      await bumpRevision(tx)
    }
    return { current, changed }
  })
  if (changed) notifyStore()
  if (actionScope && changed) changes?.postMessage(current.day)
  return current
}

export async function writeCell(snapshot: Workout, cell: Cell, value?: number | null, generation?: number) {
  await updateOpen(snapshot, (current, exists) => {
    const set = current.results[cell.slotId]?.[cell.index]
    if (!set) throw new WorkoutConflict('missing')
    if (!exists && value === undefined) return false
    if (value !== undefined) set[cell.field] = value
    current.cursor = cell
  }, generation)
}

export function removeExercise(snapshot: Workout, slotId: string, confirmed: boolean, generation?: number, scope: 'today' | 'calendar' = 'today') {
  return updateOpen(snapshot, current => {
    const sets = current.results[slotId]
    if (!sets) throw new WorkoutConflict('missing')
    if (!confirmed && hasResults(sets)) throw new WorkoutConflict('confirm')
    current.exercises = current.exercises.filter(slot => slot.id !== slotId)
    delete current.results[slotId]
    if (current.cursor?.slotId === slotId) current.cursor = null
    current.adjusted = true
  }, generation, scope)
}

export function finishWorkout(snapshot: Workout, outcome: WorkoutOutcome, generation?: number, scope: 'today' | 'calendar' = 'today') {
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
  }, generation, scope)
}
