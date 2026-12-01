import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
const emptyGym = { plan: null, logs: [] }
const snapshot = createBackup(records, '0.0.1', emptyGym, new Date('2026-11-27T10:14:15Z'))

test('backup preserves records, overdue and filtered calendar across a round trip', () => {
  const restored = parseBackup(JSON.stringify(snapshot))
  assert.deepEqual(restored, snapshot)
  for (const group of ['', 'a', 'b']) {
    assert.deepEqual(occurrences(restored.records, '2026-11-01', '2026-11-30', group), occurrences(records, '2026-11-01', '2026-11-30', group))
    assert.deepEqual(overdue(restored.records, '2026-11-27', group), overdue(records, '2026-11-27', group))
  }
})

test('empty backups and older app versions are supported', () => {
  const empty = createBackup({ tasks: [], groups: [], changes: [], unscheduledTasks: [] }, '0.0.0', emptyGym)
  assert.deepEqual(parseBackup(JSON.stringify(empty)), empty)
})

test('malformed, incomplete, foreign or unsupported backup rejected', () => {
  for (const patch of [{ appId: 'other' }, { schemaVersion: 5 }, { exportedAt: '2023-02-29T10:00:00Z' }, { records: { tasks: [], groups: [] } }, { records: null }]) {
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
    assert.throws(() => parseBackup(JSON.stringify({ ...snapshot, records: { ...snapshot.records, ...patch } })))
  }
})

const once = { id: 'once', name: 'Đi mua', groupId: 'b', start: '2026-11-20', rule: { kind: 'once' } } as const
const completed = { taskId: once.id, origin: once.start, done: true }

for (const schemaVersion of [1, 2]) {
  test(`v${schemaVersion} migrates existing parents without losing changes`, () => {
    const { groups, tasks, changes, unscheduledTasks } = records
    const legacyRecords = { groups, tasks: [...tasks, once], changes: [...changes, completed] }
    const legacy = {
      appId: 'super-personal-app', appVersion: '1.2.0', exportedAt: '2026-11-27T10:14:15Z',
      schemaVersion, records: schemaVersion === 1 ? legacyRecords : { ...legacyRecords, unscheduledTasks },
    }
    const migrated = parseBackup(JSON.stringify(legacy)).records
    assert.deepEqual(migrated, {
      ...legacyRecords, tasks: [...tasks, { ...once, subtasks: [] }],
      unscheduledTasks: schemaVersion === 1 ? [] : unscheduledTasks.map(row => ({ ...row, subtasks: [] })),
    })
    const exported = createBackup(migrated, '1.5.0', emptyGym)
    assert.equal(exported.schemaVersion, 4)
    assert.deepEqual(parseBackup(JSON.stringify(exported)).records, migrated)
  })
}

test('repository v1 reset backup restores an empty workspace', () => {
  const text = readFileSync(new URL('../reset-cong-viec.json', import.meta.url), 'utf8')
  assert.deepEqual(parseBackup(text).records, { groups: [], tasks: [], changes: [], unscheduledTasks: [] })
})

test('v2 can contain only unscheduled work', () => {
  const waiting = { ...records, tasks: [], changes: [] }
  const backup = { ...snapshot, schemaVersion: 2, records: waiting }
  assert.deepEqual(parseBackup(JSON.stringify(backup)).records, {
    ...waiting, unscheduledTasks: waiting.unscheduledTasks.map(row => ({ ...row, subtasks: [] })),
  })
})

test('v2 rejects invalid waiting lists and changes pointing to unscheduled work', () => {
  const row = records.unscheduledTasks[0]
  for (const patch of [
    { unscheduledTasks: undefined }, { unscheduledTasks: [row, row] },
    { unscheduledTasks: [{ ...row, id: records.tasks[0].id }] },
    { unscheduledTasks: [{ ...row, groupId: 'unknown' }] },
    { changes: [{ ...records.changes[0], taskId: row.id }] },
  ]) assert.throws(() => parseBackup(JSON.stringify({ ...snapshot, schemaVersion: 2, records: { ...records, ...patch } })))
})

const subtasks = [{ id: 'z', name: 'Bước đầu', done: true }, { id: 'a', name: 'Bước tiếp', done: true }]
const openTask = { ...once, id: 'open', subtasks }
const doneTask = { ...once, subtasks }
const waitingTask = { id: 'waiting', name: 'Việc lớn', groupId: 'a', subtasks: [subtasks[0], { ...subtasks[1], done: false }] }
const moved = { taskId: openTask.id, origin: once.start, date: '2026-11-21', position: 2 }
const withChildren: Records = {
  groups: records.groups, tasks: [openTask, doneTask], unscheduledTasks: [waitingTask], changes: [moved, completed],
}

test('v3 retains ordered checklists and manual completion across moves and restore', () => {
  const exported = createBackup(withChildren, '1.5.0', emptyGym)
  assert.equal(exported.schemaVersion, 4)
  const legacy = parseBackup(JSON.stringify({ ...exported, schemaVersion: 3, gym: undefined }))
  assert.equal(legacy.gym, undefined)
  const restored = legacy.records
  assert.deepEqual(restored, withChildren)
  const before = overdue(withChildren, '2026-11-27')
  assert.deepEqual(before.map(({ taskId, date, done }) => ({ taskId, date, done })), [{ taskId: 'open', date: moved.date, done: false }])
  assert.deepEqual(overdue(restored, '2026-11-27'), before)
})

test('v4 exports empty arrays on supported legacy records and omits them on recurring tasks', () => {
  const exported = createBackup({ ...records, tasks: [once, records.tasks[0]] }, '1.5.0', emptyGym)
  assert.deepEqual(exported.records.tasks[0].subtasks, [])
  assert.equal('subtasks' in exported.records.tasks[1], false)
  assert.deepEqual(exported.records.unscheduledTasks[0].subtasks, [])
})

for (const schemaVersion of [3, 4]) {
  test(`v${schemaVersion} rejects invalid checklists on both parent types`, () => {
    for (const children of [
      undefined, null, {}, [null], [{ ...subtasks[0], id: ' ' }], [{ ...subtasks[0], name: ' ' }],
      [{ id: 's', name: 'Bước' }], [{ ...subtasks[0], done: 1 }], [subtasks[1], subtasks[1]],
    ]) {
      for (const patch of [
        { tasks: [{ ...openTask, subtasks: children }] },
        { unscheduledTasks: [{ ...waitingTask, subtasks: children }] },
      ]) assert.throws(() => parseBackup(JSON.stringify({ ...snapshot, schemaVersion, records: { ...withChildren, changes: [], ...patch } })))
    }
  })

  test(`v${schemaVersion} rejects recurring checklists and completed parents with unfinished children`, () => {
    for (const children of [subtasks, null, 'abc']) {
      const tasks = [{ ...records.tasks[0], subtasks: children }]
      assert.throws(() => parseBackup(JSON.stringify({ ...snapshot, schemaVersion, records: { ...snapshot.records, tasks } })), /lặp/)
    }
    const changes = [{ ...moved, done: true }]
    const tasks = [{ ...openTask, subtasks: waitingTask.subtasks }]
    assert.throws(() => parseBackup(JSON.stringify({ ...snapshot, schemaVersion, records: { ...withChildren, changes, tasks } })), /chưa xong/)
  })
}

const template = { id: 'upper', name: 'Thân trên', exercises: [{ id: 's', exerciseId: 'bench-press', targets: [8, 6] }] }
const plan = { templates: [template], week: [null, 'upper', null, 'upper', null, null, null] }
const workout = {
  ...template, id: 'older-template', day: '2026-11-27', adjusted: true,
  results: { s: [{ kg: 15.5, rep: 8 }, { kg: null, rep: 0 }] },
  cursor: { slotId: 's', index: 1, field: 'kg' },
} as const

test('v4 preserves the weekly plan and independent historical, open, finished and skipped sessions', () => {
  const logs = [
    workout,
    { ...workout, day: '2026-11-26', cursor: null, outcome: { kind: 'completed' } },
    { ...workout, day: '2026-11-25', exercises: [], results: {}, cursor: null, outcome: { kind: 'off', reason: 'Ốm' } },
  ]
  const file = { ...snapshot, gym: { plan, logs } }
  assert.deepEqual(parseBackup(JSON.stringify(file)), file)
  for (const schemaVersion of [1, 2, 3]) {
    assert.equal(parseBackup(JSON.stringify({ ...file, schemaVersion })).gym, undefined)
  }
})

test('v4 rejects missing Gym sections, broken plans and malformed workout histories', () => {
  const badLogs = [
    { day: '2026-02-30' }, { cursor: { slotId: 's', field: 'rep', index: 2 } },
    { results: { s: [] } }, { results: { s: [null, null] } },
    { results: { s: [{ kg: -1, rep: 2 }, { kg: null, rep: 1.5 }] } },
    { outcome: { kind: 'completed' } }, { outcome: { kind: 'off', reason: 'Ốm' }, cursor: null },
    { exercises: [{ ...template.exercises[0], targets: [0] }] },
  ]
  for (const gym of [
    undefined, null, {}, { plan: null }, { logs: [] }, { plan: { ...plan, week: [] }, logs: [] },
    { plan: { ...plan, templates: [] }, logs: [] }, { plan, logs: [workout, workout] },
    ...badLogs.map(patch => ({ plan, logs: [{ ...workout, ...patch }] })),
  ]) assert.throws(() => parseBackup(JSON.stringify({ ...snapshot, gym })))
})
