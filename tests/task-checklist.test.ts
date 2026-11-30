import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import test from 'node:test'
import { overdue } from '../src/tasks/schedule.ts'
import { loadRecords, readSnapshot, restoreRecords, StaleFormError } from '../src/tasks/store.ts'
import type { ChecklistAction, ChecklistParent } from '../src/tasks/store.ts'

const parent = { taskId: 'project', origin: '2026-11-20' }
const waiting = { waiting: parent.taskId }
const today = '2026-11-30'
const move = { date: '2026-11-25', groupId: 'home', position: 3, name: 'Đã dời' }
const edit = (target: ChecklistParent, action: ChecklistAction) =>
  loadRecords({ checklist: { parent: target, action } })

async function reset() {
  const { revision } = await readSnapshot()
  await restoreRecords({
    groups: [{ id: 'work', name: 'Work' }, { id: 'home', name: 'Home' }],
    tasks: [{ id: 'project', name: 'Draft', groupId: 'work', start: parent.origin, rule: { kind: 'once' } }],
    unscheduledTasks: [], changes: [{ ...parent, ...move }]
  }, revision)
}

test('legacy one-off task keeps its moved occurrence and manual completion through checklist edits', async () => {
  await reset()
  await Promise.all(['A', 'B'].map(name => edit(parent, { kind: 'add', name })))
  const setDone = () => loadRecords({ change: { ...parent, done: true } })
  const items = (await loadRecords()).tasks[0].subtasks!
  assert.deepEqual(items.map(item => item.name).sort(), ['A', 'B'])
  const [a, b] = items
  await edit(parent, { kind: 'toggle', id: a.id, done: true })
  await assert.rejects(setDone, /Còn 1 việc con/)
  assert.equal(overdue(await loadRecords(), today)[0].date, move.date)
  await edit(parent, { kind: 'toggle', id: b.id, done: true })
  assert.equal(overdue(await loadRecords(), today).length, 1)
  assert.equal(overdue(await setDone(), today).length, 0)
  const reopened = await edit(parent, { kind: 'toggle', id: a.id, done: false })
  assert.deepEqual(reopened.changes, [{ ...parent, ...move, done: false }])
  assert.equal(overdue(reopened, today).length, 1)
  await edit(parent, { kind: 'delete', id: a.id })
  assert.equal(overdue(await loadRecords(), today).length, 1)
  await setDone()
  const newChild = await edit(parent, { kind: 'add', name: 'C' })
  assert.equal(newChild.changes[0].done, false)
  const parked = await loadRecords({ unschedule: { id: parent.taskId, origin: parent.origin } })
  assert.deepEqual(parked.unscheduledTasks[0].subtasks, newChild.tasks[0].subtasks)
  assert.equal(parked.unscheduledTasks[0].name, move.name)
  await assert.rejects(edit(parent, { kind: 'delete', id: b.id }), StaleFormError)
  await edit(waiting, { kind: 'rename', id: b.id, name: ' B2 ' })
  const scheduled = await loadRecords({ schedule: { id: parent.taskId, start: today } })
  assert.deepEqual(scheduled.tasks[0].subtasks, [{ ...b, name: 'B2', done: true }, newChild.tasks[0].subtasks![1]])
})

test('invalid edits or a replaced generation cannot modify checklist or revision', async () => {
  await reset()
  const before = await readSnapshot()
  await assert.rejects(edit(parent, { kind: 'add', name: '  ' }), /tên việc con/)
  await assert.rejects(edit(parent, { kind: 'rename', id: 'missing', name: 'X' }), StaleFormError)
  await assert.rejects(edit({ ...parent, origin: today }, { kind: 'add', name: 'X' }), StaleFormError)
  await assert.rejects(loadRecords({ task: {
    ...before.records.tasks[0], id: 'new', rule: { kind: 'daily' },
    subtasks: [{ id: 's', name: 'X', done: false }]
  } }), /lặp/)
  assert.deepEqual(await readSnapshot(), before)
  const replacement = structuredClone(before.records)
  replacement.tasks[0].rule = { kind: 'daily' }
  await restoreRecords(replacement, before.revision)
  await assert.rejects(edit(parent, { kind: 'add', name: 'X' }), StaleFormError)
  await assert.rejects(loadRecords({ change: { ...parent, done: true } }, {
    snapshot: true, generation: before.generation
  }), /khôi phục/)
  assert.deepEqual((await readSnapshot()).records, replacement)
})
