import { useDroppable } from '@dnd-kit/core'
import MonthCalendar from '../MonthCalendar'
import { displayDay } from './schedule'

interface Props { date: string; today: string; counts: Map<string, number>; busy: boolean; select: (day: string) => void }
export default function TaskMonthCalendar({ date, today, counts, busy, select }: Props) {
  return <MonthCalendar date={date} busy={busy} select={select} renderDay={day =>
    <CalendarDay key={day} day={day} count={counts.get(day) ?? 0} date={date} today={today} busy={busy} select={select} />
  } />
}

function CalendarDay({ day, count, date, today, busy, select }: Omit<Props, 'counts'> & { day: string; count: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'calendar-' + day, data: { date: day, calendar: true } })
  return <button ref={setNodeRef} data-over={isOver} disabled={busy} aria-label={displayDay(day) + (count ? ', ' + count + ' công việc' : '')}
    aria-current={day === today ? 'date' : undefined} aria-pressed={day === date} onClick={() => select(day)}>
    {Number(day.slice(-2))}{count > 0 && <i className="calendar-dot" />}</button>
}
