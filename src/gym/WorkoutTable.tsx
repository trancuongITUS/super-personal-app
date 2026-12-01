import { useCallback, useEffect, useRef, useState } from 'react'
import { displayDay, localDay } from '../tasks/schedule'
import catalog from './exercises.json'
import { hasResults, parseValue } from './model'
import type { Cell, Field, Workout } from './model'
import { finishWorkout, loadDay, removeExercise, watchWorkoutChanges, WorkoutConflict, writeCell } from './store'

const keyOf = (c: Cell) => [c.slotId, c.index, c.field].join('/')
type Change = { cell: Cell; value?: number | null }
type Action = { kind: 'off' | 'completed' } | { kind: 'remove'; slotId: string }
type WorkoutTableProps = {
  initial: Workout
  generation: number
  prior: Workout | null
  calendar?: boolean
  onDayChange?: () => void
  onClosed: () => void
}

const resultFields: Field[] = ['kg', 'rep']
const todayColumnWidths = [9, 18, 15, 15, 21.5, 21.5]

export default function WorkoutTable({
  initial, prior, generation, calendar = false, onDayChange, onClosed,
}: WorkoutTableProps) {
  const [workout, setWorkout] = useState(initial)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [cursor, setCursor] = useState(initial.cursor)
  const [saveError, setSaveError] = useState('')
  const [action, setAction] = useState<Action | null>(null)
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const latest = useRef(new Map<string, Change>())
  const pending = useRef(new Set<Promise<void>>())
  const failed = useRef(new Map<string, Change>())
  const acting = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const cells = workout.exercises.flatMap(slot => slot.targets.flatMap((_, index) =>
    (['kg', 'rep'] as const).map(field => ({ slotId: slot.id, index, field }))))
  const currentIndex = cursor ? cells.findIndex(c => keyOf(c) === keyOf(cursor)) : -1
  const invalid = new Set(cells.filter(cell => {
    const raw = draft[keyOf(cell)]
    return raw !== undefined && parseValue(raw, cell.field) === undefined
  }).map(keyOf))
  const scope = calendar ? 'calendar' : 'today'
  const outcome = workout.outcome
  const showPrior = !calendar
  const showInputs = !calendar && !outcome
  const unitHeaders = calendar ? ['rep', 'kg', 'rep'] : ['rep', 'kg', 'rep', 'kg', 'rep']
  const currentUnitsStart = calendar ? 1 : 3
  const adoptWorkout = useCallback((saved: Workout) => {
    for (const [key, change] of latest.current) {
      if (saved.results[change.cell.slotId]) continue
      latest.current.delete(key)
      failed.current.delete(key)
    }
    setSaveError(failed.current.size ? 'Chưa lưu được dữ liệu.' : '')
    setCursor(old => old && !saved.outcome && saved.results[old.slotId] ? old : null)
    setWorkout(old => old.outcome ? old : saved)
    if (saved.outcome) {
      dialog.current?.close()
      setAction(null)
    }
  }, [])

  useEffect(() => {
    if (!initial.cursor || initial.outcome) return
    const input = inputs.current.get(keyOf(initial.cursor))
    input?.focus({ preventScroll: true })
    input?.scrollIntoView({ block: 'center' })
  }, [initial])
  useEffect(() => {
    let live = true
    const stop = watchWorkoutChanges(day => {
      if (day !== initial.day) return
      void loadDay(day).then(({ workout }) => { if (live && workout) adoptWorkout(workout) }, () => {})
    })
    return () => { live = false; stop() }
  }, [initial.day, adoptWorkout])
  useEffect(() => {
    if (action && !dialog.current?.open) dialog.current?.showModal()
  }, [action])

  function handleConflict(error: unknown) {
    if (!(error instanceof WorkoutConflict)) return false
    if (error.code === 'day') onDayChange?.()
    else if (error.code === 'closed' || (calendar && error.code === 'missing')) onClosed()
    else if (error.code === 'missing') {
      void loadDay(workout.day).then(({ workout }) => { if (workout) adoptWorkout(workout) }, onClosed)
      setPendingAction(null)
    }
    else return false
    return true
  }

  function persist(change: Change) {
    if (acting.current) return
    const key = change.value === undefined ? 'cursor' : keyOf(change.cell)
    latest.current.set(key, change)
    const recordSave = (error?: unknown) => {
      if (error && handleConflict(error)) return
      if (latest.current.get(key) !== change) return
      if (error) failed.current.set(key, change)
      else failed.current.delete(key)
      setSaveError(failed.current.size ? 'Chưa lưu được dữ liệu.' : '')
    }
    const write = writeCell(workout, change.cell, change.value, generation)
      .then(() => recordSave(), recordSave).finally(() => pending.current.delete(write))
    pending.current.add(write)
  }

  function setPendingAction(next: Action | null) {
    if (!next) dialog.current?.close()
    setActionError('')
    setAction(next)
  }

  async function applyAction(next: Action, confirmed = false, reason = '') {
    if (acting.current) return
    acting.current = true
    setBusy(true)
    setActionError('')
    try {
      await Promise.all(pending.current)
      if (next.kind === 'remove') {
        const saved = await removeExercise(workout, next.slotId, confirmed, generation, scope)
        adoptWorkout(saved)
      } else {
        if (invalid.size || failed.current.size) {
          setActionError('Hủy xác nhận để sửa hoặc thử lưu lại các ô trước khi chốt.')
          return
        }
        const saved = await finishWorkout(workout, next.kind === 'off' ? { kind: 'off', reason } : { kind: 'completed' }, generation, scope)
        adoptWorkout(saved)
      }
      setPendingAction(null)
      if (calendar) onClosed()
    } catch (error) {
      if (handleConflict(error)) return
      if (error instanceof WorkoutConflict && error.code === 'confirm') {
        setPendingAction(next)
      } else {
        setActionError(error instanceof WorkoutConflict ? error.message : 'Thao tác chưa được lưu. Hãy thử lại.')
      }
    } finally {
      acting.current = false
      setBusy(false)
    }
  }
  function advance(index: number) {
    const next = cells[index + 1]
    if (next) inputs.current.get(keyOf(next))?.focus()
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }
  function renderInput(cell: Cell, name: string, saved: number | null) {
    const key = keyOf(cell)
    const index = cells.findIndex(c => keyOf(c) === key)
    return <input ref={el => { if (el) inputs.current.set(key, el); else inputs.current.delete(key) }}
      aria-label={`${name}, set ${cell.index + 1}, ${cell.field}`}
      aria-invalid={invalid.has(key) || undefined} inputMode={cell.field === 'kg' ? 'decimal' : 'numeric'}
      readOnly={busy}
      enterKeyHint={index + 1 === cells.length ? 'done' : 'next'} autoComplete="off"
      value={draft[key] ?? saved ?? ''}
      onFocus={() => {
        if (localDay() !== workout.day) { onDayChange?.(); return }
        setCursor(cell); persist({ cell })
      }}
      onChange={e => {
        if (localDay() !== workout.day) { onDayChange?.(); return }
        const raw = e.target.value
        setDraft(old => ({ ...old, [key]: raw }))
        const value = parseValue(raw, cell.field)
        if (value !== undefined) persist({ cell, value })
      }}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!invalid.has(key)) advance(index) } }} />
  }
  return <div className="gym-log">
    {outcome
      ? <section className="ds-surface gym-outcome" aria-live="polite">
        <strong>{outcome.kind === 'off' ? 'Nghỉ đột xuất' : 'Đã hoàn thành'}</strong>
        {outcome.kind === 'off' && <p>{outcome.reason}</p>}
      </section>
      : <div className="gym-actions"><button disabled={busy} onClick={() => setPendingAction({ kind: 'off' })}>Off tập</button></div>}
    {!workout.exercises.length && <p className="ds-muted">Buổi này không còn bài tập.</p>}
    {workout.exercises.map(slot => {
      const name = catalog.find(e => e.id === slot.exerciseId)?.name ?? slot.exerciseId
      return <section className="ds-surface gym-exercise" key={slot.id}><div className="gym-row"><h3 className="ds-heading">{name}</h3><span className="ds-tag">{slot.targets.length} set</span></div>
        <table aria-label={name}>
          {showPrior && <colgroup>{todayColumnWidths.map((width, index) =>
            <col key={index} style={{ width: width + '%' }} />)}</colgroup>}
          <thead><tr><th rowSpan={2}>Set</th><th>Giáo án</th>
            {showPrior && <th colSpan={2}>Gần nhất{prior && <small><time dateTime={prior.day}>{displayDay(prior.day, { day: '2-digit', month: '2-digit', year: 'numeric' })}</time></small>}</th>}
            <th className="gym-current" colSpan={2}>{calendar ? 'Kết quả' : 'Hôm nay'}</th></tr>
            <tr>{unitHeaders.map((unit, index) =>
              <th className={index >= currentUnitsStart ? 'gym-current' : undefined} key={index}>{unit}</th>)}</tr></thead>
          <tbody>{slot.targets.map((n, index) => {
            const last = prior?.results[slot.id]?.[index]
            return <tr key={index}><th scope="row">{index + 1}</th><td>{n}</td>
              {showPrior && <><td>{last?.kg ?? '—'}</td><td>{last?.rep ?? '—'}</td></>}
              {resultFields.map(field => {
                const saved = workout.results[slot.id][index][field]
                return <td key={field}>{showInputs
                  ? renderInput({ slotId: slot.id, index, field }, name, saved)
                  : saved ?? '—'}</td>
              })}</tr>
          })}</tbody>
        </table>
        {!outcome && <button className="gym-remove" aria-label={`Xóa khỏi buổi này: ${name}`} disabled={busy} onClick={() => {
          const next = { kind: 'remove', slotId: slot.id } as const
          const entered = cells.some(cell => cell.slotId === slot.id && draft[keyOf(cell)])
          if (entered || hasResults(workout.results[slot.id])) setPendingAction(next)
          else void applyAction(next)
        }}>Xóa khỏi buổi này</button>}
      </section>
    })}
    {!outcome && <>
      {invalid.size > 0 && <p role="alert">Nhập kg không âm và rep nguyên không âm.</p>}
      {saveError && <p role="alert">{saveError} <button disabled={busy} onClick={() => {
        for (const [key, change] of failed.current) {
          if (latest.current.get(key) === change && !invalid.has(key)) persist(change)
        }
      }}>Thử lại</button></p>}
      {!calendar && cursor && currentIndex >= 0 && <button className="ds-primary gym-next" disabled={busy || invalid.has(keyOf(cursor))} onMouseDown={e => e.preventDefault()} onClick={() => advance(currentIndex)}>{currentIndex === cells.length - 1 ? 'Hoàn tất' : 'Tiếp'}</button>}
      <div className="gym-actions"><button className="ds-primary" disabled={busy} onClick={() => setPendingAction({ kind: 'completed' })}>Hoàn thành</button></div>
      {!action && actionError && <p role="alert">{actionError}</p>}
    </>}
    {action && <dialog className="ds-surface gym-confirm" ref={dialog} aria-labelledby="gym-confirm-title" onCancel={event => {
      event.preventDefault()
      if (!acting.current) setPendingAction(null)
    }}>
      <form onSubmit={event => {
        event.preventDefault()
        const reason = new FormData(event.currentTarget).get('reason')
        void applyAction(action, true, typeof reason === 'string' ? reason : '')
      }}>
        <h3 className="ds-heading" id="gym-confirm-title">
          {action.kind === 'off' ? 'Xác nhận nghỉ đột xuất' : action.kind === 'completed' ? 'Xác nhận hoàn thành' : 'Xóa bài khỏi buổi này'}
        </h3>
        <p>{action.kind === 'remove'
          ? 'Các set đã ghi cho bài này sẽ bị xóa khỏi buổi tập này.'
          : 'Buổi tập sẽ được khóa vĩnh viễn. Sau khi chốt, bạn chỉ có thể xem lại.'}</p>
        {action.kind === 'off' && <label>Lý do nghỉ<input name="reason" required readOnly={busy} /></label>}
        {actionError && <p role="alert">{actionError}</p>}
        <div className="gym-actions">
          <button type="button" disabled={busy} onClick={() => setPendingAction(null)}>Hủy</button>
          <button className="ds-primary" disabled={busy} type="submit">{action.kind === 'remove' ? 'Xóa bài' : 'Xác nhận chốt'}</button>
        </div>
      </form>
    </dialog>}
  </div>
}
