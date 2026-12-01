import { civil } from '../tasks/schedule.ts'

export interface ExerciseSlot { id: string; exerciseId: string; targets: number[] }
export interface Template { id: string; name: string; exercises: ExerciseSlot[] }
export interface Plan { templates: Template[]; week: (string | null)[] }
export type Field = 'kg' | 'rep'
export interface Cell { slotId: string; index: number; field: Field }
export interface Result { kg: number | null; rep: number | null }
export type WorkoutOutcome = { kind: 'off'; reason: string } | { kind: 'completed' }
export interface Workout extends Template {
  day: string
  results: Record<string, Result[]>
  cursor: Cell | null
  outcome?: WorkoutOutcome
  adjusted?: true
}

export type CalendarEntry =
  | { kind: 'recorded' | 'planned' | WorkoutOutcome['kind']; workout: Workout }
  | { kind: 'no-history' | 'rest' | 'no-plan' }

export function emptyPlan(): Plan { return { templates: [], week: Array(7).fill(null) } }

export function scheduled(plan: Plan, day: string): Workout | null {
  const id = plan.week[civil(day).getUTCDay()]
  const template = plan.templates.find(item => item.id === id)
  if (!template) return null
  const results = Object.fromEntries(template.exercises.map(slot => [
    slot.id, slot.targets.map(() => ({ kg: null, rep: null })),
  ]))
  return { ...structuredClone(template), day, results, cursor: null }
}

export function calendarEntry(day: string, today: string, plan?: Plan, log?: Workout): CalendarEntry {
  if (log?.outcome) return { kind: log.outcome.kind, workout: log }
  if (log && (log.adjusted || Object.values(log.results).some(hasResults))) {
    return { kind: 'recorded', workout: log }
  }
  if (day < today) return { kind: 'no-history' }
  if (!plan) return { kind: 'no-plan' }
  const workout = scheduled(plan, day)
  return workout ? { kind: 'planned', workout } : { kind: 'rest' }
}

export function hasResults(sets: Result[]) {
  return sets.some(set => set.kg !== null || set.rep !== null)
}

export function attendanceStatus(day: string, plan?: Plan, log?: Workout) {
  if (log?.outcome?.kind === 'off') return 'off'
  if (log?.outcome?.kind === 'completed' || (log && Object.values(log.results).some(hasResults))) return 'trained'
  if (!log && plan?.week[civil(day).getUTCDay()] === null) return 'rest'
  return 'unmarked'
}

export function previous(logs: Workout[], today: Workout) {
  return logs.reduce<Workout | null>((best, log) => {
    if (log.id !== today.id || log.day >= today.day || (best && log.day <= best.day)) return best
    return Object.values(log.results).some(sets => sets.some(set => set.rep !== null)) ? log : best
  }, null)
}

// undefined is invalid input; null clears an existing value.
export function parseValue(raw: string, field: Field): number | null | undefined {
  if (raw === '') return null
  const valid = field === 'kg' ? /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/ : /^\d+$/
  const value = Number(raw.replace(',', '.'))
  return valid.test(raw) && Number.isFinite(value) && (field === 'kg' || Number.isSafeInteger(value))
    ? value : undefined
}
