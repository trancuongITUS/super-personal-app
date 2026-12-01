import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyPlan, scheduled, type Plan, type Workout } from '../src/gym/model.ts'
import { loadDay, savePlan, writeCell } from '../src/gym/store.ts'
import { createBackup, parseBackup } from '../src/settings/backup.ts'
import { readBackupSnapshot, restoreRecords } from '../src/tasks/store.ts'

async function seedLegacyGym(plan: Plan, log: Workout) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('personal-gym', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('plan')
      request.result.createObjectStore('logs', { keyPath: 'day' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['plan', 'logs'], 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      tx.objectStore('plan').put(plan, 'week')
      tx.objectStore('logs').put(log)
    })
  } finally { db.close() }
}

test('existing Gym history survives migration, JSON round trip, and task-only restore', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00') })
  const plan = emptyPlan()
  plan.templates.push({ id: 'push', name: 'Push', exercises: [{ id: 'bench', exerciseId: 'bench-press', targets: [8] }] })
  plan.week.fill('push')
  const log = scheduled(plan, '2026-12-01')!
  log.results.bench[0] = { kg: 42.5, rep: 8 }
  log.cursor = { slotId: 'bench', index: 0, field: 'kg' }
  await seedLegacyGym(plan, log)

  const [snapshot, secondReader] = await Promise.all([readBackupSnapshot(), readBackupSnapshot()])
  assert.deepEqual(snapshot.gym, { plan, logs: [log] })
  assert.deepEqual(secondReader.gym, snapshot.gym)
  const backup = parseBackup(JSON.stringify(createBackup(snapshot.records, '1.5.0', snapshot.gym)))
  const otherRecords = { ...snapshot.records, groups: [{ id: 'g', name: 'Khác' }] }

  const beforeRestore = await loadDay(log.day)
  await restoreRecords(otherRecords, snapshot.revision, { plan: null, logs: [] })
  await assert.rejects(savePlan(plan, beforeRestore.generation))
  await assert.rejects(writeCell(beforeRestore.workout!, log.cursor, 70, beforeRestore.generation))
  assert.equal((await loadDay(log.day)).configured, false)
  const cleared = await readBackupSnapshot()
  assert.deepEqual(cleared.gym, { plan: null, logs: [] })
  assert.deepEqual(cleared.records, otherRecords)

  await restoreRecords(backup.records, cleared.revision, backup.gym)
  assert.deepEqual((await loadDay(log.day)).workout, log)
  const restored = await readBackupSnapshot()
  assert.deepEqual(restored.records, snapshot.records)
  assert.deepEqual(restored.gym, snapshot.gym)

  const legacy = parseBackup(JSON.stringify({ ...backup, schemaVersion: 3, gym: undefined }))
  await restoreRecords(otherRecords, restored.revision, legacy.gym)
  const tasksOnly = await readBackupSnapshot()
  assert.deepEqual(tasksOnly.records, otherRecords)
  assert.deepEqual(tasksOnly.gym, snapshot.gym)

  await savePlan(emptyPlan())
  await assert.rejects(restoreRecords(snapshot.records, tasksOnly.revision, backup.gym), /đã thay đổi/)
  const edited = await readBackupSnapshot()
  assert.deepEqual(edited.gym, { plan: emptyPlan(), logs: [log] })
  assert.deepEqual(edited.records, otherRecords)

  // Simulate an IndexedDB write failure after the transaction has started replacing records.
  const invalidLog = structuredClone(log)
  Reflect.deleteProperty(invalidLog, 'day')
  await assert.rejects(restoreRecords(snapshot.records, edited.revision, { plan, logs: [invalidLog] }))
  assert.deepEqual(await readBackupSnapshot(), edited)
})
