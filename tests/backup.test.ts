import test from 'node:test'
import assert from 'node:assert/strict'
import { createBackup, parseBackup } from '../src/settings/backup.ts'
import { occurrences, overdue, type Records } from '../src/tasks/schedule.ts'

const records: Records = {
  groups: [{ id: 'a', name: 'Công ty' }, { id: 'b', name: 'Gia đình' }],
  tasks: [{ id: 'daily', name: 'Daily', groupId: 'a', start: '2026-11-20', rule: { kind: 'daily' } }],
  unscheduledTasks: [{ id: 'next', name: 'Kế hoạch', groupId: 'b' }],
  changes: [
    { taskId: 'daily', origin: '2026-11-20', done: true, position: 0 },
    { taskId: 'daily', origin: '2026-11-21', deleted: true },
    { taskId: 'daily', origin: '2026-11-22', date: '2026-11-19', done: false, name: 'A', groupId: 'b' },
    { taskId: 'daily', origin: '2026-11-23', date: '2026-11-19' },
  ],
}
const snapshot = createBackup(records, '0.0.1', new Date('2026-11-27T10:14:15Z'))

test('backup preserves records, overdue and filtered calendar across a round trip', () => {
  const restored = parseBackup(JSON.stringify(snapshot))
  assert.deepEqual(restored, snapshot)
  for (const group of ['', 'a', 'b']) {
    assert.deepEqual(occurrences(restored.records, '2026-11-01', '2026-11-30', group), occurrences(records, '2026-11-01', '2026-11-30', group))
    assert.deepEqual(overdue(restored.records, '2026-11-27', group), overdue(records, '2026-11-27', group))
  }
})

test('empty backups and older app versions are supported', () => {
  const empty = createBackup({ tasks: [], groups: [], changes: [], unscheduledTasks: [] }, '0.0.0')
  assert.deepEqual(parseBackup(JSON.stringify(empty)), empty)
})

test('malformed, incomplete, foreign or unsupported backup rejected', () => {
  for (const patch of [{ appId: 'other' }, { schemaVersion: 3 }, { exportedAt: '2023-02-29T10:00:00Z' }, { records: { tasks: [], groups: [] } }, { records: null }]) {
    assert.throws(() => parseBackup(JSON.stringify({ ...snapshot, ...patch })))
  }
  assert.throws(() => parseBackup('{'))
})

test('duplicate keys, invalid rules, invalid dates and broken references rejected', () => {
  const task = records.tasks[0]
  const change = records.changes[0]
  const patches = [
    { tasks: [task, task] }, { groups: [...records.groups, records.groups[0]] }, { changes: [change, change] },
    { tasks: [{ ...task, groupId: 'missing' }] }, { tasks: [{ ...task, start: '2026-02-30' }] },
    { changes: [{ ...change, taskId: 'missing' }] }, { changes: [{ ...change, position: -1 }] }, { changes: [{ ...change, done: 'false' }] },
    { changes: [{ ...change, groupId: 'missing' }] }, { changes: [{ ...change, origin: '2026-10-20' }] },
    ...[{ kind: 'last', weekday: 7 }, { kind: 'monthly', day: 0 }, { kind: 'weekly', weekdays: [1, 1] }, { kind: 'weekly', weekdays: [] }, { kind: 'unknown' }].map(rule => ({ tasks: [{ ...task, rule }] })),
  ]
  for (const patch of patches) {
    assert.throws(() => parseBackup(JSON.stringify({ ...snapshot, records: { ...records, ...patch } })))
  }
})

test('v1 restores occurrence changes and clears unscheduled work', () => {
  const { groups, tasks, changes } = records
  const legacy = { ...snapshot, schemaVersion: 1, records: { groups, tasks, changes } }
  assert.deepEqual(parseBackup(JSON.stringify(legacy)).records, { groups, tasks, changes, unscheduledTasks: [] })
})

test('v2 can contain only unscheduled work', () => {
  const waiting = { ...records, tasks: [], changes: [] }
  const backup = createBackup(waiting, '1.2.0')
  assert.equal(backup.schemaVersion, 2)
  assert.deepEqual(parseBackup(JSON.stringify(backup)).records, waiting)
})

test('v2 rejects invalid waiting lists and changes pointing to unscheduled work', () => {
  const row = records.unscheduledTasks[0]
  for (const patch of [
    { unscheduledTasks: undefined }, { unscheduledTasks: [row, row] },
    { unscheduledTasks: [{ ...row, id: records.tasks[0].id }] },
    { unscheduledTasks: [{ ...row, groupId: 'unknown' }] },
    { changes: [{ ...records.changes[0], taskId: row.id }] },
  ]) assert.throws(() => parseBackup(JSON.stringify({ ...snapshot, records: { ...records, ...patch } })))
})
