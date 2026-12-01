import { newTaskId, occurrences } from './schedule.ts'
import type { Change, Group, Records, Subtask, Task, UnscheduledTask } from './schedule'
import { connect, dataStores, notifyStore, readMetadata, result, transaction } from '../storage.ts'
import type { StoreMetadata } from '../storage.ts'
import type { GymBackup } from '../settings/backup.ts'
export { subscribeStore } from '../storage.ts'

type Snapshot = StoreMetadata & { records: Records }
export type TaskRef = { taskId: string; origin: string }
export interface Placement {
  source: { waiting: string } | TaskRef
  date: string
  anchor?: TaskRef
  after?: boolean
}
export type ChecklistAction =
  | { kind: 'add'; name: string }
  | { kind: 'rename'; id: string; name: string }
  | { kind: 'toggle'; id: string; done: boolean }
  | { kind: 'delete'; id: string }

export type ChecklistParent = TaskRef | { waiting: string }

export type Mutation = (
  | { checklist: { parent: ChecklistParent; action: ChecklistAction } }
  | { task: Task } | { change: Change } | { unscheduled: UnscheduledTask }
  | { place: Placement }
  | { schedule: { id: string; start: string } } | { unschedule: { id: string; origin: string } }
) & { group?: Group }

async function transact<T>(mode: IDBTransactionMode, action: (tx: IDBTransaction, meta: StoreMetadata) => Promise<T>, includeGym = false) {
  const db = await connect()
  try {
    const stores = [...dataStores, 'metadata', ...(includeGym ? ['gymPlan', 'gymLogs'] : [])]
    const value = await transaction(db, stores, mode, async tx => {
      const meta = await readMetadata(tx)
      const value = await action(tx, meta)
      if (mode === 'readwrite') tx.objectStore('metadata').put(meta, 'state')
      return value
    })
    if (mode === 'readwrite') notifyStore(includeGym ? 'gym-restore' : undefined)
    return value
  } finally {
    db.close()
  }
}

async function snapshot(tx: IDBTransaction, meta: StoreMetadata): Promise<Snapshot> {
  const [groups, tasks, changes, unscheduledTasks] = await Promise.all(dataStores.map(name => result(tx.objectStore(name).getAll())))
  return { ...meta, records: { groups, tasks, changes, unscheduledTasks } }
}

export function readBackupStatus() {
  return transact('readonly', async (_tx, meta) => ({ revision: meta.revision, lastExport: meta.lastExport }))
}

export function readSnapshot() {
  return transact('readonly', snapshot)
}

export function readBackupSnapshot() {
  return transact('readonly', async (tx, meta) => {
    const [tasks, plan, logs] = await Promise.all([
      snapshot(tx, meta),
      result<GymBackup['plan'] | undefined>(tx.objectStore('gymPlan').get('week')),
      result<GymBackup['logs']>(tx.objectStore('gymLogs').getAll()),
    ])
    return { ...tasks, gym: { plan: plan ?? null, logs } }
  }, true)
}

export function recordExport(at: string, revision: number) {
  return transact('readwrite', async (_tx, meta) => {
    // File preparation and delivery can finish in different orders across tabs.
    if (!meta.lastExport || at >= meta.lastExport.at) meta.lastExport = { at, revision }
  })
}

export function restoreRecords(records: Records, expectedRevision: number, gym?: GymBackup) {
  return transact('readwrite', async (tx, meta) => {
    if (expectedRevision !== meta.revision) throw new Error('Dữ liệu đã thay đổi. Hãy chọn lại tệp để xem trước.')
    for (const key of dataStores) {
      const store = tx.objectStore(key)
      store.clear()
      for (const row of records[key]) store.add(row)
    }
    if (gym) {
      const plan = tx.objectStore('gymPlan')
      if (gym.plan) plan.put(gym.plan, 'week')
      else plan.delete('week')
      const logs = tx.objectStore('gymLogs')
      logs.clear()
      for (const workout of gym.logs) logs.add(workout)
      tx.objectStore('metadata').put(meta.generation + 1, 'gymGeneration')
    }
    meta.revision++
    meta.generation++
  }, !!gym)
}

export class StaleFormError extends Error {}

function editChecklist(items: Subtask[], action: ChecklistAction): Subtask[] {
  const name = 'name' in action ? action.name.trim() : ''
  if ('name' in action && !name) throw new StaleFormError('Hãy nhập tên việc con.')
  if (action.kind === 'add') return [...items, { id: newTaskId(), name, done: false }]
  if (!items.some(item => item.id === action.id)) throw new StaleFormError('Việc con đã bị xoá.')
  if (action.kind === 'delete') return items.filter(item => item.id !== action.id)
  if (action.kind === 'rename') {
    return items.map(item => item.id === action.id ? { ...item, name } : item)
  }
  return items.map(item => item.id === action.id ? { ...item, done: action.done } : item)
}

async function applyMutation(tx: IDBTransaction, write: Mutation, meta: StoreMetadata) {
  const groups = tx.objectStore('groups')
  const tasks = tx.objectStore('tasks')
  const waiting = tx.objectStore('unscheduledTasks')
  const changes = tx.objectStore('changes')
  const stale = () => new StaleFormError('Công việc đã thay đổi. Hãy tải lại dữ liệu.')
  async function checkGroup(id: string) {
    if (!(await result(groups.getKey(id)))) throw stale()
  }

  if (write.group) groups.put(write.group)
  if ('checklist' in write) {
    const { parent, action } = write.checklist
    if ('waiting' in parent) {
      const task: UnscheduledTask | undefined = await result(waiting.get(parent.waiting))
      if (!task) throw stale()
      waiting.put({ ...task, subtasks: editChecklist(task.subtasks ?? [], action) })
    } else {
      const task: Task | undefined = await result(tasks.get(parent.taskId))
      const change: Change | undefined = await result(changes.get([parent.taskId, parent.origin]))
      if (!task || change?.deleted || task.rule.kind !== 'once' || task.start !== parent.origin) throw stale()
      const subtasks = editChecklist(task.subtasks ?? [], action)
      tasks.put({ ...task, subtasks })
      if (change?.done && subtasks.some(item => !item.done)) changes.put({ ...change, done: false })
    }
  } else if ('place' in write) {
    const { source, date, anchor, after } = write.place
    const moving = 'waiting' in source ? { taskId: source.waiting, origin: date } : source
    if ('waiting' in source) await applyMutation(tx, { schedule: { id: source.waiting, start: date } }, meta)
    const { records } = await snapshot(tx, meta)
    const rows = occurrences(records, date, date)
    const indexOf = (ref: TaskRef) => rows.findIndex(row => row.taskId === ref.taskId && row.origin === ref.origin)
    const from = indexOf(moving)
    if (from < 0 || (anchor && indexOf(anchor) < 0)) throw stale()
    if (anchor && from === indexOf(anchor)) return false
    const [row] = rows.splice(from, 1)
    const to = anchor ? indexOf(anchor) + Number(!!after) : rows.length
    if (!('waiting' in source) && from === to) return false
    rows.splice(to, 0, row)
    const prior = new Map(records.changes.map(change => [change.taskId + '/' + change.origin, change]))
    rows.forEach(({ taskId, origin, position }, index) => {
      if (position !== index) changes.put({ ...prior.get(taskId + '/' + origin), taskId, origin, position: index })
    })
  } else if ('schedule' in write) {
    const { id, start } = write.schedule
    const source: UnscheduledTask | undefined = await result(waiting.get(id))
    if (!source || await result(tasks.getKey(id))) throw stale()
    const date = new Date(start + 'T00:00:00Z')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || start < '0001-01-01' ||
      !Number.isFinite(date.getTime()) || !date.toISOString().startsWith(start + 'T')) throw new Error('Ngày không hợp lệ.')
    await checkGroup(source.groupId)
    tasks.add({ ...source, start, rule: { kind: 'once' } })
    waiting.delete(id)
  } else if ('unschedule' in write) {
    const { id, origin } = write.unschedule
    const task: Task | undefined = await result(tasks.get(id))
    const change: Change | undefined = await result(changes.get([id, origin]))
    if (!task || change?.deleted) throw stale()
    if (change?.done) throw new StaleFormError('Công việc đã hoàn thành nên không thể đưa về Việc lớn.')
    const isOnce = task.rule.kind === 'once'
    if (!occurrences({ tasks: [task], groups: [], changes: [], unscheduledTasks: [] }, origin, origin).length) throw stale()
    const waitingId = isOnce ? id : newTaskId()
    if (await result(waiting.getKey(waitingId)) || (!isOnce && await result(tasks.getKey(waitingId)))) throw stale()
    const groupId = change?.groupId ?? task.groupId
    await checkGroup(groupId)
    waiting.add({ id: waitingId, name: change?.name ?? task.name, groupId, subtasks: isOnce ? task.subtasks ?? [] : [] })
    if (isOnce) {
      changes.delete(IDBKeyRange.bound([id], [id, []]))
      tasks.delete(id)
    } else {
      changes.put({ ...change, taskId: id, origin, deleted: true })
    }
  } else if ('change' in write) {
    const change = write.change
    const task: Task | undefined = await result(tasks.get(change.taskId))
    const existing: Change | undefined = await result(changes.get([change.taskId, change.origin]))
    if (!task || (task.rule.kind === 'once' && task.start !== change.origin) || existing?.deleted) throw stale()
    await checkGroup(change.groupId ?? existing?.groupId ?? task.groupId)
    if (change.done && task.rule.kind === 'once') {
      const remaining = task.subtasks?.filter(item => !item.done).length ?? 0
      if (remaining) throw new StaleFormError('Còn ' + remaining + ' việc con chưa xong.')
    }
    if (change.deleted && task.rule.kind === 'once' && task.subtasks?.length) {
      tasks.put({ ...task, subtasks: [] })
    }
    const merged = { ...existing, ...change }
    if (change.date && change.date !== (existing?.date ?? change.origin)) delete merged.position
    changes.put(merged)
  } else {
    const scheduled = 'task' in write
    const task = scheduled ? write.task : write.unscheduled
    if (await result((scheduled ? waiting : tasks).getKey(task.id))) throw stale()
    await checkGroup(task.groupId)
    if (scheduled && write.task.rule.kind !== 'once' && task.subtasks?.length) {
      throw new StaleFormError('Công việc lặp không thể có việc con.')
    }
    const destination = scheduled ? tasks : waiting
    destination.add(task)
  }
  return true
}

export function loadRecords(write?: Mutation): Promise<Records>
export function loadRecords(write: Mutation | undefined, options: { snapshot: true; generation?: number }): Promise<Snapshot>
export async function loadRecords(write?: Mutation, options?: { snapshot: true; generation?: number }) {
  const current = await transact(write ? 'readwrite' : 'readonly', async (tx, meta) => {
    if (write) {
      if (options?.generation !== undefined && options.generation !== meta.generation) {
        throw new StaleFormError('Dữ liệu đã được khôi phục. Hãy tải lại trước khi chỉnh sửa.')
      }
      if (await applyMutation(tx, write, meta)) meta.revision++
    }
    return snapshot(tx, meta)
  })
  return options ? current : current.records
}
