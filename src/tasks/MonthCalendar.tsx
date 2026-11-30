import { civil, displayDay, monthBounds, shift } from './schedule'

import { useDroppable } from '@dnd-kit/core'

interface Props { date: string; today: string; counts: Map<string, number>; busy: boolean; select: (day: string) => void }
export default function MonthCalendar({ date, today, counts, busy, select }: Props) {
  const [first, last] = monthBounds(date)
  const offset = (civil(first).getUTCDay() + 6) % 7
  return <section className="ds-surface calendar" aria-label="Lịch tháng">
    <header className="calendar-head">
      <button disabled={busy || first === '0001-01-01'} aria-label="Tháng trước" onClick={() => select(shift(first, -1).slice(0, 7) + '-01')}>‹</button>
      <h2 className="ds-heading">{displayDay(first, { month: 'long', year: 'numeric' })}</h2>
      <button disabled={busy || last === '9999-12-31'} aria-label="Tháng sau" onClick={() => select(shift(last, 1))}>›</button>
    </header>
    <div className="calendar-grid">
      {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(label => <span key={label} aria-hidden="true">{label}</span>)}
      {Array.from({ length: offset }, (_, i) => <i key={i} />)}
      {Array.from({ length: civil(last).getUTCDate() }, (_, i) => {
        const day = first.slice(0, 8) + String(i + 1).padStart(2, '0')
        const count = counts.get(day) ?? 0
        return <CalendarDay key={day} day={day} count={count} date={date} today={today} busy={busy} select={select} />
      })}
    </div>
  </section>
}

function CalendarDay({ day, count, date, today, busy, select }: Omit<Props, 'counts'> & { day: string; count: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'calendar-' + day, data: { date: day, calendar: true } })
  return <button ref={setNodeRef} data-over={isOver} disabled={busy} aria-label={displayDay(day) + (count ? ', ' + count + ' công việc' : '')}
    aria-current={day === today ? 'date' : undefined} aria-pressed={day === date} onClick={() => select(day)}>
    {Number(day.slice(-2))}{count > 0 && <i className="calendar-dot" />}</button>
}
