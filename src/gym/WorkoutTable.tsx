import { useEffect, useRef, useState } from 'react'
import { displayDay, localDay } from '../tasks/schedule'
import catalog from './exercises.json'
import { parseValue } from './model'
import type { Cell, Field, Workout } from './model'
import { writeCell } from './store'

const keyOf = (c: Cell) => [c.slotId, c.index, c.field].join('/')
type Change = { cell: Cell; value?: number | null }

export default function WorkoutTable({ workout, prior, onDayChange }: {
  workout: Workout; prior: Workout | null; onDayChange: () => void
}) {
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [cursor, setCursor] = useState(workout.cursor)
  const [failed, setFailed] = useState<Record<string, Change>>({})
  const [invalid, setInvalid] = useState<Record<string, boolean>>({})
  const latest = useRef(new Map<string, Change>())
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const cells = workout.exercises.flatMap(slot => slot.targets.flatMap((_, index) =>
    (['kg', 'rep'] as const).map(field => ({ slotId: slot.id, index, field }))))
  const currentIndex = cursor ? cells.findIndex(c => keyOf(c) === keyOf(cursor)) : -1

  useEffect(() => {
    if (!workout.cursor) return
    const input = inputs.current.get(keyOf(workout.cursor))
    input?.focus({ preventScroll: true })
    input?.scrollIntoView({ block: 'center' })
  }, [workout])
  function persist(change: Change) {
    const key = change.value === undefined ? 'cursor' : keyOf(change.cell)
    latest.current.set(key, change)
    const finish = (success: boolean) => {
      if (latest.current.get(key) !== change) return
      setFailed(old => {
        const next = { ...old }
        if (success) delete next[key]
        else next[key] = change
        return next
      })
    }
    writeCell(workout, change.cell, change.value).then(() => finish(true), () => finish(false))
  }
  function advance(index: number) {
    const next = cells[index + 1]
    if (next) inputs.current.get(keyOf(next))?.focus()
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }
  function input(cell: Cell, name: string, saved: number | null) {
    const key = keyOf(cell)
    const index = cells.findIndex(c => keyOf(c) === key)
    return <input ref={el => { if (el) inputs.current.set(key, el); else inputs.current.delete(key) }}
      aria-label={`${name}, set ${cell.index + 1}, ${cell.field}`}
      aria-invalid={invalid[key] || undefined} inputMode={cell.field === 'kg' ? 'decimal' : 'numeric'}
      enterKeyHint={index + 1 === cells.length ? 'done' : 'next'} autoComplete="off"
      value={draft[key] ?? saved ?? ''}
      onFocus={() => {
        if (localDay() !== workout.day) { onDayChange(); return }
        setCursor(cell); persist({ cell })
      }}
      onChange={e => {
        if (localDay() !== workout.day) { onDayChange(); return }
        const raw = e.target.value
        setDraft(old => ({ ...old, [key]: raw }))
        const value = parseValue(raw, cell.field)
        setInvalid(old => ({ ...old, [key]: value === undefined }))
        if (value !== undefined) persist({ cell, value })
      }}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!invalid[key]) advance(index) } }} />
  }
  return <div className="gym-log">
    {workout.exercises.map(slot => {
      const name = catalog.find(e => e.id === slot.exerciseId)?.name ?? slot.exerciseId
      return <section className="ds-surface gym-exercise" key={slot.id}><div className="gym-row"><h3 className="ds-heading">{name}</h3><span className="ds-tag">{slot.targets.length} set</span></div>
        <table aria-label={name}><colgroup>{[9, 18, 15, 15, 21.5, 21.5].map((w,i) => <col key={i} style={{ width: w + '%' }} />)}</colgroup>
          <thead><tr><th rowSpan={2}>Set</th><th>Giáo án</th><th colSpan={2}>Gần nhất{prior && <small><time dateTime={prior.day}>{displayDay(prior.day, { day: '2-digit', month: '2-digit', year: 'numeric' })}</time></small>}</th><th className="gym-current" colSpan={2}>Hôm nay</th></tr>
            <tr>{['rep', 'kg', 'rep', 'kg', 'rep'].map((u, i) => <th className={i >= 3 ? 'gym-current' : undefined} key={i}>{u}</th>)}</tr></thead>
          <tbody>{slot.targets.map((n, index) => {
            const last = prior?.results[slot.id]?.[index]
            return <tr key={index}><th scope="row">{index + 1}</th><td>{n}</td><td>{last?.kg ?? '—'}</td><td>{last?.rep ?? '—'}</td>
              {(['kg', 'rep'] as Field[]).map(field => <td key={field}>{input({ slotId: slot.id, index, field }, name, workout.results[slot.id][index][field])}</td>)}</tr>
          })}</tbody>
        </table></section>
    })}
    {Object.values(invalid).some(Boolean) && <p role="alert">Nhập kg không âm và rep nguyên không âm.</p>}
    {!!Object.keys(failed).length && <p role="alert">Chưa lưu được dữ liệu. <button onClick={() => Object.entries(failed).forEach(([key, change]) => { if (latest.current.get(key) === change) persist(change) })}>Thử lại</button></p>}
    {cursor && <button className="ds-primary gym-next" disabled={invalid[keyOf(cursor)]} onMouseDown={e => e.preventDefault()} onClick={() => advance(currentIndex)}>{currentIndex === cells.length - 1 ? 'Hoàn tất' : 'Tiếp'}</button>}
  </div>
}
