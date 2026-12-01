import { useEffect, useState } from 'react'
import MonthCalendar from '../MonthCalendar'
import { displayDay, localDay, monthBounds } from '../tasks/schedule'
import WorkoutTable from './WorkoutTable'
import { calendarEntry } from './model'
import type { CalendarEntry } from './model'
import { loadMonth } from './store'
import GymAttendance from './GymAttendance'

const labels: Record<CalendarEntry['kind'], string> = {
  recorded: 'Đang ghi',
  off: 'Nghỉ đột xuất',
  completed: 'Đã hoàn thành',
  planned: 'Dự kiến',
  'no-history': 'Chưa có lịch sử tập cho ngày này',
  rest: 'Ngày nghỉ',
  'no-plan': 'Chưa có giáo án',
}

const markedKinds = ['recorded', 'completed', 'off', 'planned'] as const

export default function GymCalendar({ today, revision }: { today: string; revision: number }) {
  const [date, setDate] = useState(localDay)
  const [attempt, retry] = useState(0)
  const [loaded, setLoaded] = useState<{
    attempt: number
    month: string
    revision: number
    result: Awaited<ReturnType<typeof loadMonth>> | null
  }>()
  const [month] = monthBounds(date)
  const data = loaded?.month === month && loaded.revision === revision && loaded.attempt === attempt ? loaded.result : undefined

  useEffect(() => {
    let live = true
    const accept = (result: Awaited<ReturnType<typeof loadMonth>> | null) => {
      if (live) setLoaded({ attempt, month, revision, result })
    }
    loadMonth(month).then(accept, () => accept(null))
    return () => { live = false }
  }, [month, revision, attempt])

  const logs = new Map(data?.logs.map(log => [log.day, log]))
  function entry(day: string) {
    return data && calendarEntry(day, today, data.plan, logs.get(day))
  }
  const selected = entry(date)

  return <div className="gym-month">
    <MonthCalendar date={date} select={setDate} renderDay={day => {
      const kind = entry(day)?.kind
      const marked = markedKinds.some(mark => mark === kind)
      return <button key={day} aria-label={displayDay(day) + (kind ? ', ' + labels[kind] : '')}
        aria-current={day === today ? 'date' : undefined} aria-pressed={day === date} onClick={() => setDate(day)}>
        {Number(day.slice(-2))}
        {marked && <span className="gym-calendar-dot" data-kind={kind} aria-hidden="true" />}
      </button>
    }} legend={<ul className="gym-calendar-legend">
      {markedKinds.map(kind => <li key={kind}><span className="gym-calendar-dot" data-kind={kind} aria-hidden="true" />{labels[kind]}</li>)}
    </ul>} />
    {data && <GymAttendance date={date} today={today} plan={data.plan} logs={logs} />}
    <section className="ds-surface gym-calendar-detail" aria-labelledby="gym-calendar-date">
      <h2 className="ds-heading" id="gym-calendar-date"><time dateTime={date}>{displayDay(date)}</time></h2>
      {data === undefined && <p role="status" className="ds-muted">Đang tải lịch tháng…</p>}
      {data === null && <p role="alert">Chưa đọc được lịch tháng. <button onClick={() => retry(n => n + 1)}>Thử lại</button></p>}
      {selected && data && ('workout' in selected ? <>
        <div className="gym-calendar-summary">
          <h3 className="ds-heading">{selected.workout.name}</h3>
          <span className="ds-tag">{labels[selected.kind]}</span>
        </div>
        <WorkoutTable key={date} calendar initial={selected.workout} prior={null} generation={data.generation}
          onClosed={() => retry(n => n + 1)} />
      </> : <p className="ds-muted">{labels[selected.kind]}</p>)}
    </section>
  </div>
}
