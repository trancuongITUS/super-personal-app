import type { ReactNode } from 'react'
import { civil, displayDay, monthBounds, shift } from './tasks/schedule'
import './styles/calendar.css'

interface Props {
  date: string
  busy?: boolean
  select: (day: string) => void
  renderDay: (day: string) => ReactNode
  legend?: ReactNode
}

export default function MonthCalendar({ date, busy, select, renderDay, legend }: Props) {
  const [first, last] = monthBounds(date)
  const offset = (civil(first).getUTCDay() + 6) % 7
  return <section className="ds-surface calendar" aria-label="Lịch tháng">
    <header className="calendar-head">
      <button disabled={busy || first === '0001-01-01'} aria-label="Tháng trước" onClick={() => select(monthBounds(shift(first, -1))[0])}>‹</button>
      <h2 className="ds-heading">{displayDay(first, { month: 'long', year: 'numeric' })}</h2>
      <button disabled={busy || last === '9999-12-31'} aria-label="Tháng sau" onClick={() => select(shift(last, 1))}>›</button>
    </header>
    <div className="calendar-grid">
      {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(label => <span key={label} aria-hidden="true">{label}</span>)}
      {Array.from({ length: offset }, (_, i) => <i key={i} />)}
      {Array.from({ length: civil(last).getUTCDate() }, (_, i) => renderDay(shift(first, i)))}
    </div>
    {legend}
  </section>
}
