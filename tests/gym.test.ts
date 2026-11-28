import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyPlan, parseValue, previous, scheduled } from '../src/gym/model.ts'
import type { Plan } from '../src/gym/model.ts'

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
