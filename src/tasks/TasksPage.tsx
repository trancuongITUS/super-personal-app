import { useCallback, useEffect, useRef, useState } from 'react'
import { displayDay, localDay, monthBounds, occurrences, overdue, type Occurrence, type Records } from './schedule'
import { loadRecords, type Mutation } from './store'
import TaskForm from './TaskForm'
import MonthCalendar from './MonthCalendar'
import './tasks.css'

export default function TasksPage() {
  const [today, setToday] = useState(localDay)
  const [calendar, setCalendar] = useState(false)
  const [selected, setSelected] = useState(today)
  const [filter, setFilter] = useState('')
  const [records, setRecords] = useState<Records>()
  const [editor, setEditor] = useState<{ row?: Occurrence }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const writing = useRef(false)
  const version = useRef(0)
  const date = calendar ? selected : today
  const refresh = useCallback(() => {
    if (writing.current) return
    const request = ++version.current
    void loadRecords().then(snapshot => {
      if (request !== version.current) return
      setRecords(snapshot)
      setError('')
    }, () => {
      if (request === version.current) setError('Không đọc được dữ liệu. Hãy thử tải lại.')
    })
  }, [])
  useEffect(() => {
    refresh()
    const onFocus = () => { setToday(localDay()); refresh() }
    const visible = () => { if (!document.hidden) onFocus() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', visible)
    const midnight = new Date()
    midnight.setHours(24, 0, 0, 0)
    const timer = window.setTimeout(() => setToday(localDay()), midnight.getTime() - Date.now() + 10)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [refresh, today])

  async function save(mutation: Mutation) {
    if (writing.current) return
    writing.current = true
    ++version.current
    setBusy(true)
    setError('')
    try {
      setRecords(await loadRecords(mutation))
      setEditor(undefined)
    } catch {
      setError('Chưa lưu được thay đổi. Hãy thử lại.')
    } finally {
      writing.current = false
      setBusy(false)
    }
  }
  function list(title: string, rows: Occurrence[], old = false) {
    return <section className="ds-surface task-list"><h2 className="ds-heading">{title}</h2>
      {rows.length === 0 ? <p className="ds-muted">Chưa có công việc cho ngày này.</p> :
        <ul>{rows.map(row => <li key={row.taskId + '/' + row.origin}>
          <label className="task-check"><input type="checkbox" checked={row.done} disabled={busy} aria-label={row.name + ', ' + displayDay(row.origin)}
            onChange={e => save({ change: { taskId: row.taskId, origin: row.origin, done: e.target.checked } })} />
            <span><strong className={row.done ? 'finished' : ''}>{row.name}</strong>
            <small>{records?.groups.find(g => g.id === row.groupId)?.name}{(old || row.date !== row.origin) && ' · Ngày gốc ' + displayDay(row.origin, { dateStyle: 'short' })}</small></span></label>
          <div className="row-actions"><button disabled={busy} onClick={() => setEditor({row})}>Sửa</button>
          <button disabled={busy} onClick={() => {
            if (window.confirm('Xoá riêng lượt “' + row.name + '” ngày ' + displayDay(row.date) + '?')) void save({ change: { taskId: row.taskId, origin: row.origin, deleted: true } })
          }}>Xoá</button></div>
        </li>)}</ul>}
    </section>
  }
  function changeView(month: boolean) {
    setCalendar(month)
    setSelected(today)
    setEditor(undefined)
  }
  const [first, last] = monthBounds(date)
  const rows = records ? occurrences(records, calendar ? first : date, calendar ? last : date, filter) : []
  const backlog = records && !calendar ? overdue(records, today, filter) : []
  const counts = new Map<string, number>()
  for (const row of rows) counts.set(row.date, (counts.get(row.date) ?? 0) + 1)
  return <main className="tasks">
    <a className="ds-link" href="?">← Super Personal</a>
    <h1 className="ds-display">Công việc</h1>
    <nav className="task-tabs" aria-label="Chế độ xem">
      <button aria-pressed={!calendar} disabled={busy} onClick={() => changeView(false)}>Hôm nay</button>
      <button aria-pressed={calendar} disabled={busy} onClick={() => changeView(true)}>Lịch tháng</button>
    </nav>
    {error && <div role="alert">{error} <button disabled={busy} onClick={refresh}>Tải lại dữ liệu</button></div>}
    {records ? <>
      <div className="task-toolbar"><label>Lọc theo nhóm<select disabled={busy} value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">Tất cả</option>{records.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        <button className="primary" disabled={busy} onClick={() => setEditor({})}>Thêm công việc</button></div>
      {editor ? <TaskForm key={editor.row ? editor.row.taskId + editor.row.origin : 'new'} date={date} groups={records.groups}
        groupId={filter} row={editor.row} busy={busy} save={save} cancel={() => setEditor(undefined)} /> : <>
        {calendar && <MonthCalendar date={date} today={today} counts={counts} select={setSelected} />}
        {backlog.length > 0 && list('Còn từ hôm trước', backlog, true)}
        {list(displayDay(date), rows.filter(row => row.date === date))}
      </>}
    </> : !error && <p role="status">Đang tải công việc…</p>}
  </main>
}
