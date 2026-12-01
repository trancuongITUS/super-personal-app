import { subscribeGymRestore } from '../storage'
import PageHeader from '../PageHeader'
import { useEffect, useState } from 'react'
import { displayDay, localDay } from '../tasks/schedule'
import { loadDay, watchWorkoutChanges } from './store'
import type { Plan } from './model'
import GymCalendar from './GymCalendar'
import WeeklyPlan from './WeeklyPlan'
import WorkoutTable from './WorkoutTable'
import './gym.css'

export default function GymPage() {
  const [day, setDay] = useState(localDay)
  const [editor, edit] = useState<{ plan: Plan; generation: number } | null>(null)
  const [calendar, showCalendar] = useState(false)
  const [revision, refresh] = useState(0)
  const [loaded, setLoaded] = useState<{
    day: string; revision: number; result: Awaited<ReturnType<typeof loadDay>> | null
  }>()
  const current = loaded?.day === day && loaded.revision === revision ? loaded : undefined
  const data = current?.result
  function refreshWorkout() {
    edit(null)
    refresh(r => r + 1)
  }
  function today() {
    showCalendar(false)
    refreshWorkout()
  }
  function weekly(plan: Plan, generation: number) {
    showCalendar(false)
    edit({ plan, generation })
  }
  useEffect(() => subscribeGymRestore(refreshWorkout), [])
  useEffect(() => {
    if (calendar) return watchWorkoutChanges(() => refresh(r => r + 1))
  }, [calendar])
  useEffect(() => {
    document.title = 'Gym · Super Personal'
    let timer: number
    const sync = () => {
      window.clearTimeout(timer)
      const now = new Date()
      setDay(localDay(now))
      const midnight = new Date(now)
      midnight.setHours(24, 0, 0, 0)
      timer = window.setTimeout(sync, midnight.getTime() - now.getTime())
    }
    sync()
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])
  useEffect(() => {
    let live = true
    const accept = (result: Awaited<ReturnType<typeof loadDay>> | null) => {
      if (live) setLoaded({ day, revision, result })
    }
    loadDay(day).then(accept, () => accept(null))
    return () => { live = false }
  }, [day, revision])
  let content
  if (calendar) {
    content = <GymCalendar today={day} revision={revision} />
  } else if (editor) {
    content = <WeeklyPlan initial={editor.plan} generation={editor.generation} onSaved={refreshWorkout} />
  } else if (!current) {
    content = <p role="status" className="ds-muted">Đang tải buổi tập…</p>
  } else if (!data) {
    content = <p role="alert">Chưa đọc được dữ liệu. <button onClick={today}>Thử lại</button></p>
  } else {
    content = <>
      <h2 className="ds-heading">{data.workout?.name ?? 'Buổi tập hôm nay'}</h2>
      <time className="gym-date" dateTime={day}>{displayDay(day)}</time>
      {data.workout
        ? <WorkoutTable key={day} generation={data.generation} initial={data.workout} prior={data.prior}
          onDayChange={() => setDay(localDay())} onClosed={refreshWorkout} />
        : <section className="ds-surface gym-empty">
          <span className="module-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 10h18m-14 5h4" /></svg></span>
          <h3 className="ds-heading">{data.configured ? 'Hôm nay là ngày nghỉ' : 'Chưa có giáo án'}</h3>
          <p className="ds-muted">{data.configured ? 'Lịch tuần của bạn để trống hôm nay.' : 'Tạo buổi tập và chọn ngày trong tuần để bắt đầu ghi set.'}</p>
          <button className="ds-primary" onClick={() => weekly(data.plan, data.generation)}>{data.configured ? 'Xem lịch tuần' : 'Soạn giáo án tuần'}</button>
        </section>}
    </>
  }

  return <main className="ds-page gym ds-controls">
    <PageHeader title="Gym" />
    <div className="ds-toolbar">
      <nav className="ds-switch" aria-label="Gym">
        <button aria-pressed={!editor && !calendar} onClick={() => { if (editor || calendar) today() }}>Hôm nay</button>
        <button aria-pressed={!!editor} disabled={!data} onClick={() => { if (!editor && data) weekly(data.plan, data.generation) }}>Giáo án tuần</button>
        <button aria-pressed={calendar} onClick={() => { edit(null); showCalendar(true) }}>Lịch tháng</button>
      </nav>
    </div>
    {content}
  </main>
}
