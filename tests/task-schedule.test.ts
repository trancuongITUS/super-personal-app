import test from 'node:test'
import assert from 'node:assert/strict'
import { occurrences, overdue, workdayRule } from '../src/tasks/schedule.ts'
import type { Records, Rule } from '../src/tasks/schedule.ts'

function fixture(start: string, rule: Rule): Records {
  return { tasks: [{ id: 'a', name: 'Report', groupId: 'work', start, rule }], groups: [], changes: [], unscheduledTasks: [] }
}
test('weekly starts on the effective day and crosses years', () => {
  const data = fixture('2024-12-31', { kind: 'weekly', weekdays: [2, 4] })
  assert.deepEqual(occurrences(data, '2024-12-23', '2025-01-08').map(o => o.date), ['2024-12-31', '2025-01-02', '2025-01-07'])
})
test('workdays start on Monday after a weekend start and skip subsequent weekends', () => {
  const data = fixture('2026-11-28', workdayRule)
  const dates = occurrences(data, '2026-11-27', '2026-12-07').map(row => row.date)
  assert.deepEqual(dates, ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07'])
})
test('fixed month dates skip missing days and include leap days', () => {
  for (const [day, dates] of [[31, ['2024-01-31', '2024-03-31']], [29, ['2024-01-29', '2024-02-29', '2024-03-29']]] as const) {
    assert.deepEqual(occurrences(fixture('2024-01-01', { kind: 'monthly', day }), '2024-01-01', '2024-03-31').map(o => o.date), dates)
  }
})
test('last Saturday in months with four and five Saturdays', () => {
  assert.deepEqual(occurrences(fixture('2026-07-01', { kind: 'last', weekday: 6 }), '2026-07-01', '2026-08-31').map(o => o.date), ['2026-07-25', '2026-08-29'])
})
test('moved rows retain separate keys, filters and independent deletion', () => {
  const data = fixture('2026-07-24', { kind: 'daily' })
  data.changes.push({ taskId: 'a', origin: '2026-07-24', date: '2026-08-01', groupId: 'home' })
  const before = structuredClone(data)
  assert.equal(occurrences(data, '2026-07-24', '2026-07-24').length, 0)
  for (let i = 0; i < 2; i++) {
    assert.equal(occurrences(data, '2026-08-01', '2026-08-01').length, 2)
    assert.equal(occurrences(data, '2026-08-01', '2026-08-01', 'home')[0].origin, '2026-07-24')
  }
  assert.deepEqual(data, before)
  data.changes[0].deleted = true
  assert.equal(occurrences(data, '2026-08-01', '2026-08-01').length, 1)
})
test('overdue includes moved-in work before start and excludes completed occurrences', () => {
  const data = fixture('2026-11-24', { kind: 'daily' })
  data.changes.push({ taskId: 'a', origin: '2026-11-27', date: '2026-11-23' }, { taskId: 'a', origin: '2026-11-25', done: true })
  assert.deepEqual(overdue(data, '2026-11-26').map(o => o.origin), ['2026-11-27', '2026-11-24'])
})
test('one-time preparation stays on its chosen Friday', () => {
  assert.deepEqual(occurrences(fixture('2026-07-24', { kind: 'once' }), '2026-07-01', '2026-07-31').map(o => o.date), ['2026-07-24'])
})

test('manual order applies to individual occurrences on one day', () => {
  const date = '2026-11-30'
  const data = fixture(date, { kind: 'daily' })
  data.tasks.push({ ...data.tasks[0], id: 'b', name: 'Walk' })
  data.changes.push({ taskId: 'b', origin: date, position: 0, done: true })
  assert.deepEqual(occurrences(data, date, '2026-12-01').map(row => row.taskId), ['b', 'a', 'a', 'b'])
})
