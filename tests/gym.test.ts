import test from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { connect, result, transaction } from '../src/storage.ts'
import { attendanceStatus, calendarEntry, emptyPlan, parseValue, previous, scheduled } from '../src/gym/model.ts'
import type { Plan } from '../src/gym/model.ts'
import { finishWorkout, loadDay, loadMonth, removeExercise, savePlan, writeCell } from '../src/gym/store.ts'

function schedule(): Plan {
  const plan = emptyPlan()
  const bench = { id: 'bench-a', exerciseId: 'bench-press', targets: [12, 8, 8] }
  const repeat = { ...structuredClone(bench), id: 'bench-b', targets: [5] }
  plan.templates = [
    { id: 'push', name: 'Push', exercises: [bench, repeat] },
    { id: 'upper', name: 'Upper', exercises: [structuredClone(bench)] },
  ]
  plan.week[1] = 'push'
  plan.week[2] = 'upper'
  return plan
}

test('a single previous Push supplies all comparisons after an Upper, a skipped Push and a kg-only Push', () => {
  const plan = schedule()
  const first = scheduled(plan, '2026-11-02')!
  first.results['bench-a'][2] = { kg: 50, rep: 7 }
  const upper = scheduled(plan, '2026-11-03')!
  upper.results['bench-a'][2] = { kg: 60, rep: 9 }
  const skipped = scheduled(plan, '2026-11-09')!
  const draft = scheduled(plan, '2026-11-16')!
  draft.results['bench-b'][0].kg = 52.5
  const today = scheduled(plan, '2026-11-23')!
  const logs = [upper, draft, today, first, skipped]
  assert.equal(previous(logs, today), first)
  assert.equal(previous(logs, first), null)
  draft.results['bench-b'][0].rep = 0
  assert.equal(previous(logs, today), draft)
  assert.deepEqual(previous(logs, today)?.results['bench-a'][2], { kg: null, rep: null })
})

test('rename, reorder and extra set preserve the recorded snapshot and match duplicate exercises by slot', () => {
  const plan = schedule()
  const first = scheduled(plan, '2026-11-02')!
  first.results['bench-a'][2] = { kg: 50, rep: 7 }
  first.results['bench-b'][0] = { kg: 20, rep: 0 }
  const template = plan.templates[0]
  template.name = 'Push B'
  template.exercises[0].targets.push(6)
  template.exercises.reverse()
  const today = scheduled(plan, '2026-11-09')!
  const prior = previous([first], today)!
  assert.equal(prior.name, 'Push')
  assert.equal(today.name, 'Push B')
  assert.deepEqual(prior.exercises[0].targets, [12, 8, 8])
  assert.equal(today.exercises[0].id, 'bench-b')
  assert.deepEqual(prior.results[today.exercises[0].id][0], { kg: 20, rep: 0 })
  assert.equal(today.results['bench-a'].length, 4)
  assert.deepEqual(today.results['bench-a'][3], { kg: null, rep: null })
  assert.equal(prior.results['bench-a'][3], undefined)
  assert.equal(scheduled(plan, '2026-11-04'), null)
})

test('decimal kg, integer reps, zero and clearing are distinct', () => {
  for (const s of ['52,5', '52.5']) assert.equal(parseValue(s, 'kg'), 52.5)
  for (const field of ['kg', 'rep'] as const) {
    assert.equal(parseValue('0', field), 0)
    assert.equal(parseValue('', field), null)
    for (const s of ['-1', 'NaN', 'Infinity', '2e3', ' ']) assert.equal(parseValue(s, field), undefined)
  }
  assert.equal(parseValue('1.5', 'rep'), undefined)
})

test('calendar prioritizes any recorded result, then past dates and the current plan', () => {
  const plan = schedule()
  const today = '2026-11-09'
  const past = '2026-11-02'
  const log = scheduled(plan, past)!
  log.results['bench-a'][0].kg = 0
  assert.deepEqual(calendarEntry(past, today, plan, log), { kind: 'recorded', workout: log })
  log.results['bench-a'][0] = { kg: null, rep: 0 }
  assert.equal(calendarEntry(past, today, undefined, log).kind, 'recorded')
  log.results['bench-a'][0].rep = null
  assert.equal(calendarEntry(past, today, plan, log).kind, 'no-history')
  assert.equal(calendarEntry(past, today).kind, 'no-history')

  const cleared = scheduled(plan, today)!
  cleared.cursor = { slotId: 'bench-a', index: 0, field: 'kg' }
  plan.templates[0].name = 'Push B'
  assert.equal(calendarEntry(today, today, plan, cleared).kind, 'planned')
  assert.deepEqual(calendarEntry(today, today, plan, cleared), { kind: 'planned', workout: scheduled(plan, today) })
  assert.equal(calendarEntry('2026-11-11', today, plan).kind, 'rest')
  assert.equal(calendarEntry('2026-11-11', today).kind, 'no-plan')
})

test('attendance prioritizes saved outcomes and results over the current weekly plan', () => {
  const plan = schedule()
  const monday = '2026-11-02'
  const restDay = '2026-11-04'
  const log = scheduled(plan, monday)!

  assert.equal(attendanceStatus(restDay), 'unmarked')
  assert.equal(attendanceStatus(restDay, plan), 'rest')
  assert.equal(attendanceStatus(monday, plan), 'unmarked')
  assert.equal(attendanceStatus(monday, emptyPlan(), { ...log, adjusted: true }), 'unmarked')
  assert.equal(attendanceStatus(monday, emptyPlan(), { ...log, outcome: { kind: 'off', reason: 'Bận' } }), 'off')
  assert.equal(attendanceStatus(monday, undefined, { ...log, outcome: { kind: 'completed' } }), 'trained')
  log.results['bench-a'][0].rep = 0
  assert.equal(attendanceStatus(monday, emptyPlan(), log), 'trained')
  log.results['bench-a'][0].rep = null
  assert.equal(attendanceStatus(monday, plan, log), 'unmarked')
})

test('first access migrates a legacy gym once, preserves its logs and fences older writers', async () => {
  const plan = schedule()
  const day = '2025-12-01'
  const workout = scheduled(plan, day)!
  workout.results['bench-a'][0] = { kg: 0, rep: 10 }
  const opening = indexedDB.open('personal-gym', 1)
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore('plan')
    opening.result.createObjectStore('logs', { keyPath: 'day' })
  }
  const old = await result(opening)
  old.onversionchange = () => old.close()
  await transaction(old, ['plan', 'logs'], 'readwrite', async tx => {
    tx.objectStore('plan').add(plan, 'week')
    tx.objectStore('logs').add(workout)
  })
  const [first, second] = await Promise.all([loadDay(day), loadDay(day)])
  for (const snapshot of [first, second]) {
    assert.deepEqual(snapshot.workout, workout)
    assert.deepEqual(snapshot.plan, plan)
  }
  await assert.rejects(result(indexedDB.open('personal-gym', 1)), { name: 'VersionError' })

  const db = await connect()
  try {
    await transaction(db, ['gymPlan', 'gymLogs', 'metadata'], 'readwrite', async tx => {
      assert.equal((await result(tx.objectStore('metadata').get('state'))).revision, 1)
      tx.objectStore('gymPlan').clear()
      tx.objectStore('gymLogs').clear()
      tx.objectStore('metadata').put(first.generation + 1, 'gymGeneration')
    })
  } finally { db.close() }
  assert.equal((await loadDay(day)).configured, false)
  assert.deepEqual((await loadMonth(day)).logs, [])
  await assert.rejects(savePlan(plan, first.generation), /khôi phục/)
  await assert.rejects(writeCell(workout, { slotId: 'bench-a', index: 0, field: 'rep' }, 5, first.generation), /khôi phục/)
})

test('month reads include both boundary dates and keep partial and cleared logs unchanged', async t => {
  t.mock.timers.enable({ apis: ['Date'] })
  const plan = schedule()
  const today = '2026-12-02'
  const cell = { slotId: 'bench-a', index: 0, field: 'kg' } as const
  plan.week.fill('push')
  for (const day of ['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01']) {
    t.mock.timers.setTime(new Date(day + 'T12:00:00').getTime())
    await writeCell(scheduled(plan, day)!, cell, 32.5)
  }
  t.mock.timers.setTime(new Date('2026-12-31T12:00:00').getTime())
  await writeCell(scheduled(plan, '2026-12-31')!, cell, null)
  plan.templates[0].name = 'Push B'
  plan.templates[0].exercises[0].targets[0] = 10
  plan.templates[0].exercises.splice(1)
  await savePlan(plan)

  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('super-personal-tasks')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const snapshot = () => new Promise((resolve, reject) => {
    const request = db.transaction('gymLogs').objectStore('gymLogs').getAll()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    const before = await snapshot()
    const { plan: saved, logs } = await loadMonth(today)
    assert.deepEqual(saved, plan)
    assert.deepEqual(logs.map(log => log.day), ['2026-12-01', '2026-12-31'])
    const recorded = calendarEntry(logs[0].day, today, saved, logs[0])
    assert.equal(recorded.kind, 'recorded')
    if (recorded.kind !== 'recorded') throw new Error('Missing recorded workout')
    assert.equal(recorded.workout.name, 'Push')
    assert.deepEqual(recorded.workout.exercises.map(slot => slot.targets), [[12, 8, 8], [5]])
    assert.deepEqual(recorded.workout.results[cell.slotId], [
      { kg: 32.5, rep: null }, { kg: null, rep: null }, { kg: null, rep: null },
    ])
    assert.deepEqual(logs[1].results[cell.slotId][0], { kg: null, rep: null })
    assert.deepEqual(calendarEntry(logs[1].day, today, saved, logs[1]), {
      kind: 'planned', workout: scheduled(plan, '2026-12-31'),
    })
    assert.deepEqual((await loadMonth('2027-01-14')).logs.map(log => log.day), ['2027-01-01'])
    assert.deepEqual(await snapshot(), before)
  } finally {
    db.close()
  }
})

test('removal saves an empty daily copy, keeps the weekly plan and rejects a stale slot write', async t => {
  const day = '2027-02-01'
  t.mock.timers.enable({ apis: ['Date'], now: new Date(day + 'T12:00:00') })
  const plan = schedule()
  await savePlan(plan)
  const initial = scheduled(plan, day)!
  const first = await removeExercise(initial, 'bench-a', false)
  assert.deepEqual(first.exercises.map(slot => slot.id), ['bench-b'])
  assert.deepEqual(Object.keys(first.results), ['bench-b'])
  const cell = { slotId: 'bench-b', index: 0, field: 'rep' } as const
  await writeCell(initial, cell, 0)
  await assert.rejects(removeExercise(first, 'bench-b', false), { code: 'confirm' })
  assert.equal((await loadDay(day)).workout?.results['bench-b'][0].rep, 0)
  const empty = await removeExercise(first, 'bench-b', true)
  assert.deepEqual(empty.exercises, [])
  assert.deepEqual(empty.results, {})
  assert.equal(empty.cursor, null)
  await assert.rejects(writeCell(initial, cell, 7), { code: 'missing' })
  const saved = await loadDay(day)
  assert.deepEqual(saved.workout, empty)
  assert.deepEqual(saved.plan, plan)
  assert.deepEqual(calendarEntry(day, day, plan, saved.workout!), { kind: 'recorded', workout: empty })
  assert.equal((await loadDay('2027-02-08')).workout?.exercises.length, 2)
})

test('an old log can be completed with partial results, then refuses all stale mutations', async t => {
  const day = '2027-02-08'
  t.mock.timers.enable({ apis: ['Date'], now: new Date(day + 'T23:59:59') })
  const plan = schedule()
  const initial = scheduled(plan, day)!
  const cell = { slotId: 'bench-a', index: 0, field: 'kg' } as const
  await writeCell(initial, cell, 0)
  const legacy = (await loadDay(day)).workout!
  assert.equal('outcome' in legacy, false)
  await assert.rejects(finishWorkout(legacy, { kind: 'off', reason: 'Mệt' }), { code: 'results' })
  const complete = finishWorkout(legacy, { kind: 'completed' })
  const late = writeCell(legacy, cell, 40)
  await assert.rejects(late, { code: 'closed' })
  const final = await complete
  assert.deepEqual(final.results['bench-a'][0], { kg: 0, rep: null })
  assert.equal(final.cursor, null)
  await assert.rejects(writeCell(legacy, cell), { code: 'closed' })
  await assert.rejects(removeExercise(legacy, 'bench-a', true), { code: 'closed' })
  await assert.rejects(finishWorkout(legacy, { kind: 'completed' }), { code: 'closed' })
  await savePlan(emptyPlan())
  assert.deepEqual((await loadDay(day)).workout, final)
  assert.deepEqual(calendarEntry(day, '2027-02-09', undefined, final), { kind: 'completed', workout: final })
})

test('off trims the reason, appears on the calendar without sets and refuses yesterday’s writes', async t => {
  const day = '2027-02-15'
  t.mock.timers.enable({ apis: ['Date'], now: new Date(day + 'T23:59:59') })
  const plan = schedule()
  const initial = scheduled(plan, day)!
  await assert.rejects(finishWorkout(initial, { kind: 'off', reason: ' \n ' }), { code: 'reason' })
  const off = await finishWorkout(initial, { kind: 'off', reason: '  Có việc bận  ' })
  assert.deepEqual(off.outcome, { kind: 'off', reason: 'Có việc bận' })
  assert.deepEqual(calendarEntry(day, '2027-02-16', undefined, off), { kind: 'off', workout: off })
  assert.deepEqual((await loadDay(day)).workout, off)
  t.mock.timers.tick(1000)
  const yesterday = scheduled(plan, '2027-02-09')!
  const cell = { slotId: 'bench-a', index: 0, field: 'rep' } as const
  await assert.rejects(writeCell(yesterday, cell, 10), { code: 'day' })
  await assert.rejects(finishWorkout(initial, { kind: 'completed' }), { code: 'day' })
})

test('calendar actions persist on the selected day and preserve adjacent workouts', async t => {
  const day = '2027-03-01'
  t.mock.timers.enable({ apis: ['Date'], now: new Date(day + 'T12:00:00') })
  const plan = schedule()
  await savePlan(plan)
  const next = scheduled(plan, '2027-03-08')!
  const { generation } = await loadMonth(day)
  const adjusted = await removeExercise(next, 'bench-b', false, generation, 'calendar')
  assert.equal(adjusted.exercises.length, 1)
  await finishWorkout(adjusted, { kind: 'off', reason: 'Đi xa' }, generation, 'calendar')
  const logs = (await loadMonth(day)).logs
  assert.equal(logs.find(log => log.day === next.day)?.outcome?.kind, 'off')
  assert.equal((await loadDay(day)).workout?.exercises.length, 2)
  await assert.rejects(removeExercise(next, 'bench-a', true, generation, 'calendar'), { code: 'closed' })
  const first = scheduled(plan, day)!
  await writeCell(first, { slotId: 'bench-a', index: 0, field: 'rep' }, 8)
  t.mock.timers.tick(86400000)
  await assert.rejects(removeExercise(first, 'bench-a', false, generation, 'calendar'), { code: 'confirm' })
  await assert.rejects(finishWorkout(first, { kind: 'off', reason: 'Nghỉ' }, generation, 'calendar'), { code: 'results' })
  const done = await finishWorkout(first, { kind: 'completed' }, generation, 'calendar')
  assert.equal(done.results['bench-a'][0].rep, 8)
  assert.deepEqual((await loadDay(day)).workout, done)
})

test('calendar rejects a stale preview when another tab changes the weekly plan', async t => {
  const day = '2027-04-05'
  t.mock.timers.enable({ apis: ['Date'], now: new Date(day + 'T12:00:00') })
  const plan = schedule()
  await savePlan(plan)
  const preview = scheduled(plan, day)!
  await savePlan(emptyPlan())
  await assert.rejects(finishWorkout(preview, { kind: 'completed' }, undefined, 'calendar'), { code: 'missing' })
  assert.equal((await loadDay(day)).workout, null)
})
