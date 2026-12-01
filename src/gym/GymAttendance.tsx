import { civil, displayDay, monthBounds, shift } from '../tasks/schedule'
import { attendanceStatus } from './model'
import type { Plan, Workout } from './model'

const statuses = {
  trained: 'Đã đi tập',
  off: 'Off tập',
  rest: 'Nghỉ theo giáo án',
  unmarked: 'Chưa có kết quả',
}

const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

export default function GymAttendance({ date, today, plan, logs }: {
  date: string
  today: string
  plan?: Plan
  logs: ReadonlyMap<string, Workout>
}) {
  const [first, last] = monthBounds(date)
  const offset = (civil(first).getUTCDay() + 6) % 7
  const days = Array.from({ length: civil(last).getUTCDate() }, (_, index) => shift(first, index))
  const selected = attendanceStatus(date, plan, logs.get(date))

  return <section className="ds-surface gym-attendance" aria-labelledby="gym-attendance-title">
    <h2 className="ds-heading" id="gym-attendance-title">Biểu đồ đi tập</h2>
    <div className="gym-attendance-chart">
      <div className="gym-attendance-weekdays" aria-hidden="true">
        {weekdays.map(day => <span key={day}>{day}</span>)}
      </div>
      <ol className="gym-attendance-days" role="list"
        aria-label={displayDay(first, { month: 'long', year: 'numeric' })}>
        {Array.from({ length: offset }, (_, index) => <li key={index} aria-hidden="true" />)}
        {days.map(day => {
          const status = attendanceStatus(day, plan, logs.get(day))
          const description = `${displayDay(day)} · ${statuses[status]}`
          return <li key={day}>
            <time dateTime={day} aria-current={day === today ? 'date' : undefined}
              title={description} data-status={status} data-selected={day === date}>
              <span role="img" aria-label={description}>{Number(day.slice(-2))}</span>
            </time>
          </li>
        })}
      </ol>
    </div>
    <p className="gym-attendance-selection">
      <time dateTime={date}>{displayDay(date, { day: 'numeric', month: 'numeric' })}</time> · {statuses[selected]}
    </p>
    <ul className="gym-calendar-legend" aria-label="Chú giải biểu đồ">
      {Object.entries(statuses).map(([status, label]) => <li key={status}>
        <span data-status={status} aria-hidden="true" />{label}
      </li>)}
    </ul>
    {plan && <p className="ds-muted gym-attendance-note">Ngày nghỉ được tính theo giáo án tuần hiện tại.</p>}
  </section>
}
