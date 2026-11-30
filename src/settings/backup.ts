import { occurrences, type Change, type Records, type Rule, type Task } from '../tasks/schedule.ts'

const appId = 'super-personal-app'
export interface Backup {
  appId: typeof appId
  schemaVersion: 1 | 2
  appVersion: string
  exportedAt: string
  records: Records
}

export function createBackup(records: Records, appVersion: string, now = new Date()): Backup {
  const unscheduledTasks = records.unscheduledTasks.map(({ id, name, groupId }) => ({ id, name, groupId }))
  return { appId, schemaVersion: 2, exportedAt: now.toISOString(), appVersion, records: { ...records, unscheduledTasks } }
}

function requireValid(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function object(value: unknown): Record<string, unknown> {
  requireValid(value !== null && typeof value === 'object' && !Array.isArray(value), 'Cấu trúc bản sao không hợp lệ.')
  return value as Record<string, unknown>
}

function string(value: unknown): string {
  requireValid(typeof value === 'string' && value.trim(), 'Tên hoặc mã định danh bị thiếu.')
  return value
}

function day(value: unknown): string {
  requireValid(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '0001-01-01', 'Ngày không hợp lệ.')
  const date = new Date(value + 'T00:00:00Z')
  requireValid(Number.isFinite(date.getTime()) && date.toISOString().startsWith(value + 'T'), 'Ngày không tồn tại.')
  return value
}

function integer(value: unknown, min: number, max: number): number {
  requireValid(typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max, 'Ngày trong chu kỳ không hợp lệ.')
  return value
}

function parseRule(value: unknown): Rule {
  const { kind, weekdays, weekday, day } = object(value)
  switch (kind) {
    case 'daily':
    case 'once': return { kind }
    case 'monthly': return { kind, day: integer(day, 1, 31) }
    case 'last': return { kind, weekday: integer(weekday, 0, 6) }
    case 'weekly': {
      requireValid(Array.isArray(weekdays) && weekdays.length && new Set(weekdays).size === weekdays.length, 'Danh sách thứ trong tuần không hợp lệ.')
      return { kind, weekdays: weekdays.map(d => integer(d, 0, 6)) }
    }
    default: throw new Error('Chu kỳ công việc không được hỗ trợ.')
  }
}

function parseRecords(value: unknown, version: 1 | 2): Records {
  const raw = object(value)
  requireValid(Array.isArray(raw.groups) && Array.isArray(raw.tasks) && Array.isArray(raw.changes), 'Bản sao cần có đủ danh sách nhóm, công việc và thay đổi từng lượt.')
  const groups = raw.groups.map(entry => {
    const g = object(entry)
    return { id: string(g.id), name: string(g.name) }
  })
  const ids = new Set(groups.map(g => g.id))
  requireValid(ids.size === groups.length, 'Mã nhóm bị trùng.')
  function groupId(value: unknown) {
    const id = string(value)
    requireValid(ids.has(id), 'Nhóm được tham chiếu không tồn tại.')
    return id
  }
  const tasks: Task[] = raw.tasks.map(entry => {
    const t = object(entry)
    return { id: string(t.id), name: string(t.name), groupId: groupId(t.groupId), start: day(t.start), rule: parseRule(t.rule) }
  })
  const byId = new Map(tasks.map(t => [t.id, t]))
  requireValid(byId.size === tasks.length, 'Mã công việc bị trùng.')
  const waiting = version === 1 ? [] : raw.unscheduledTasks
  requireValid(Array.isArray(waiting), 'Bản sao cần có danh sách việc chưa xếp lịch.')
  const taskIds = new Set(byId.keys())
  const unscheduledTasks = waiting.map(entry => {
    const row = object(entry)
    const id = string(row.id)
    requireValid(!taskIds.has(id), 'Mã công việc bị trùng.')
    taskIds.add(id)
    return { id, name: string(row.name), groupId: groupId(row.groupId) }
  })
  const keys = new Set<string>()
  const changes = raw.changes.map(entry => {
    const c = object(entry)
    const taskId = string(c.taskId)
    const origin = day(c.origin)
    const task = byId.get(taskId)
    requireValid(task, 'Công việc được tham chiếu không tồn tại.')
    requireValid(occurrences({ tasks: [task], groups: [], changes: [], unscheduledTasks: [] }, origin, origin).length, 'Ngày gốc không thuộc lịch công việc.')
    const key = taskId + '/' + origin
    requireValid(!keys.has(key), 'Khóa lượt công việc bị trùng.')
    keys.add(key)
    const change: Change = { taskId, origin }
    if ('position' in c) {
      requireValid(typeof c.position === 'number' && Number.isSafeInteger(c.position) && c.position >= 0, 'Thứ tự công việc không hợp lệ.')
      change.position = c.position
    }
    if ('date' in c) change.date = day(c.date)
    if ('name' in c) change.name = string(c.name)
    if ('groupId' in c) change.groupId = groupId(c.groupId)
    for (const field of ['done', 'deleted'] as const) {
      if (field in c) {
        requireValid(typeof c[field] === 'boolean', 'Trạng thái lượt công việc không hợp lệ.')
        change[field] = c[field]
      }
    }
    return change
  })
  return { groups, tasks, changes, unscheduledTasks }
}

export function parseBackup(text: string): Backup {
  let json: unknown
  try { json = JSON.parse(text) } catch { throw new Error('Tệp JSON không đọc được.') }
  const raw = object(json)
  requireValid(raw.appId === appId, 'Tệp không thuộc ứng dụng này.')
  requireValid(raw.schemaVersion === 1 || raw.schemaVersion === 2, 'Phiên bản định dạng bản sao chưa được hỗ trợ.')
  const exportedAt = raw.exportedAt
  requireValid(typeof exportedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(exportedAt), 'Thời điểm xuất không hợp lệ.')
  const timestamp = new Date(exportedAt)
  requireValid(Number.isFinite(timestamp.getTime()) && timestamp.toISOString().slice(0, 19) === exportedAt.slice(0, 19), 'Thời điểm xuất không hợp lệ.')
  return { appId, schemaVersion: raw.schemaVersion, exportedAt, appVersion: string(raw.appVersion), records: parseRecords(raw.records, raw.schemaVersion) }
}
