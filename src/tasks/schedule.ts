export type Day = string // YYYY-MM-DD in the user's civil calendar
export type Rule =
  | { kind: 'once' | 'daily' }
  | { kind: 'weekly'; weekdays: number[] }
  | { kind: 'monthly'; day: number }
  | { kind: 'last'; weekday: number }

export const workdayRule: Rule = { kind: 'weekly', weekdays: [1, 2, 3, 4, 5] }

export interface Group { id: string; name: string }
export interface Subtask { id: string; name: string; done: boolean }
export interface UnscheduledTask { id: string; name: string; groupId: string; subtasks?: Subtask[] }
export interface Task extends UnscheduledTask { start: Day; rule: Rule }
export interface Occurrence {
  taskId: string
  origin: Day
  date: Day
  name: string
  groupId: string
  position?: number
  done: boolean
}
export type Change = Pick<Occurrence, 'taskId' | 'origin'> &
  Partial<Pick<Occurrence, 'date' | 'name' | 'groupId' | 'done' | 'position'>> & { deleted?: boolean }
export interface Records { groups: Group[]; tasks: Task[]; unscheduledTasks: UnscheduledTask[]; changes: Change[] }

export function newTaskId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('')
}

export function localDay(now = new Date()): Day {
  return [String(now.getFullYear()).padStart(4, '0'), ...[now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0'))].join('-')
}

// UTC is used only for civil-date arithmetic, so DST never changes a day step.
export function civil(date: Day) { return new Date(date + 'T00:00:00Z') }
export function shift(date: Day, days: number) {
  const value = civil(date)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().split('T')[0]
}
export function displayDay(date: Day, options: Intl.DateTimeFormatOptions = { dateStyle: 'full' }) {
  return civil(date).toLocaleDateString('vi-VN', { ...options, timeZone: 'UTC' })
}

function matches(rule: Rule, date: Day) {
  const value = civil(date)
  switch (rule.kind) {
    case 'weekly': return rule.weekdays.includes(value.getUTCDay())
    case 'monthly': return value.getUTCDate() === rule.day
    case 'last': return value.getUTCDay() === rule.weekday && shift(date, 7).slice(0, 7) !== date.slice(0, 7)
    default: return true
  }
}

export function occurrences(data: Records, from: Day, to: Day, groupId = '', openOnly = false) {
  const result: Occurrence[] = []
  const tasks = new Map(data.tasks.map(task => [task.id, task]))
  const changed = new Set<string>()
  function include(task: Task, origin: Day, change?: Change) {
    const date = change?.date ?? origin
    const group = change?.groupId ?? task.groupId
    if (date < from || date > to || change?.deleted || (openOnly && change?.done) || (groupId && groupId !== group)) return
    result.push({ taskId: task.id, origin, date, name: change?.name ?? task.name, groupId: group, position: change?.position, done: change?.done ?? false })
  }
  for (const change of data.changes) {
    changed.add(change.taskId + '/' + change.origin)
    const task = tasks.get(change.taskId)
    if (task) include(task, change.origin, change)
  }
  for (const task of data.tasks) {
    if (groupId && task.groupId !== groupId) continue
    const first = task.start > from ? task.start : from
    const last = task.rule.kind === 'once' && task.start < to ? task.start : to
    for (let date = first; date <= last; date = shift(date, 1)) {
      if (!changed.has(task.id + '/' + date) && matches(task.rule, date)) include(task, date)
      if (date === last) break
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || (a.position ?? Infinity) - (b.position ?? Infinity) || a.name.localeCompare(b.name, 'vi') || a.origin.localeCompare(b.origin))
}

export function overdue(data: Records, today: Day, groupId = '') {
  let first = today
  for (const task of data.tasks) if (task.start < first) first = task.start
  for (const change of data.changes) if (change.date && change.date < first) first = change.date
  return occurrences(data, first, shift(today, -1), groupId, true)
}

export function monthBounds(date: string) {
  const first = date.slice(0, 7) + '-01'
  const last = civil(first)
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  return [first, last.toISOString().slice(0, 10)]
}
