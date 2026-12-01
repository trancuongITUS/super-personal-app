import { useEffect, useState } from 'react'
import MonthCalendar from '../MonthCalendar'
import { displayDay, localDay, monthBounds } from '../tasks/schedule'
import catalog from './exercises.json'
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
      {selected && <DayDetails entry={selected} />}
    </section>
  </div>
}

function DayDetails({ entry }: { entry: CalendarEntry }) {
  if (!('workout' in entry)) return <p className="ds-muted">{labels[entry.kind]}</p>
  const { kind, workout } = entry
  const recorded = kind === 'recorded' || kind === 'completed'
  return <>
    <div className="gym-calendar-summary">
      <h3 className="ds-heading">{workout.name}</h3>
      <span className="ds-tag">{labels[kind]}</span>
    </div>
    {workout.outcome?.kind === 'off' && <p className="gym-reason">{workout.outcome.reason}</p>}
    {!workout.exercises.length && <p className="ds-muted">Buổi này không còn bài tập.</p>}
    <div className="gym-calendar-exercises">
      {workout.exercises.map(slot => {
        const name = catalog.find(exercise => exercise.id === slot.exerciseId)?.name ?? slot.exerciseId
        return <div key={slot.id}>
          <h4>{name}</h4>
          <table aria-label={name}>
            <thead><tr><th scope="col">Set</th><th scope="col">Mục tiêu (rep)</th>
              {recorded && <><th scope="col">Kg</th><th scope="col">Rep</th></>}
            </tr></thead>
            <tbody>{slot.targets.map((target, index) => {
              const result = workout.results[slot.id]?.[index]
              return <tr key={index}>
                <th scope="row">{index + 1}</th><td>{target}</td>
                {recorded && <><td>{result?.kg ?? '—'}</td><td>{result?.rep ?? '—'}</td></>}
              </tr>
            })}</tbody>
          </table>
        </div>
      })}
    </div>
  </>
}
