import PageHeader from '../PageHeader'
import { useCallback, useEffect, useRef, useState } from 'react'
import { displayDay, localDay, monthBounds, occurrences, overdue, type Occurrence, type Records, type UnscheduledTask } from './schedule'
import { loadRecords, StaleFormError, subscribeStore, type Mutation } from './store'
import TaskForm from './TaskForm'
import MonthCalendar from './MonthCalendar'
import './tasks.css'

export default function TasksPage() {
  const [today, setToday] = useState(localDay)
  const [calendar, setCalendar] = useState(false)
  const [selected, setSelected] = useState(today)
  const [filter, setFilter] = useState('')
  const [data, setData] = useState<{ records: Records; generation: number }>()
  const records = data?.records
  const generation = data?.generation ?? 0
  const [editor, setEditor] = useState<{ row?: Occurrence; unscheduled?: boolean; schedule?: UnscheduledTask; generation: number }>()
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const writing = useRef(false)
  const version = useRef(0)
  const date = calendar ? selected : today
  const refresh = useCallback(() => {
    if (writing.current) return
    const request = ++version.current
    void loadRecords(undefined, { snapshot: true }).then(snapshot => {
      if (request !== version.current) return
      setData(snapshot)
      setFilter(previous => snapshot.records.groups.some(group => group.id === previous) ? previous : '')
    }, () => {
      if (request === version.current) setError('Không đọc được dữ liệu. Hãy thử tải lại.')
    })
  }, [])
  useEffect(() => {
    refresh()
    const onFocus = () => { setToday(localDay()); refresh() }
    const visible = () => { if (!document.hidden) onFocus() }
    const unsubscribe = subscribeStore(refresh)
    window.addEventListener('pageshow', onFocus)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', visible)
    const midnight = new Date()
    midnight.setHours(24, 0, 0, 0)
    const timer = window.setTimeout(() => setToday(localDay()), midnight.getTime() - Date.now() + 10)
    return () => {
      unsubscribe()
      window.removeEventListener('pageshow', onFocus)
      window.clearTimeout(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [refresh, today])
  useEffect(() => {
    const previousTitle = document.title
    document.title = 'Công việc · Super Personal'
    return () => { document.title = previousTitle }
  }, [])

  async function save(mutation: Mutation) {
    if (writing.current) return
    writing.current = true
    ++version.current
    setBusy(true)
    setError('')
    try {
      const saved = await loadRecords(mutation, { snapshot: true, generation: editor?.generation ?? generation })
      setData(saved)
      setEditor(undefined)
    } catch (cause) {
      setError(cause instanceof StaleFormError ? cause.message : 'Chưa lưu được thay đổi. Hãy thử lại.')
    } finally {
      writing.current = false
      setBusy(false)
      refresh()
    }
  }
  function list(rows: Occurrence[], old = false) {
    const done = rows.filter(row => row.done).length
    return <section className="ds-surface task-list">
      {old ? <header className="task-list-head task-backlog-head">
        <h2 className="ds-heading">Còn từ hôm trước</h2>
        <span className="task-count">{rows.length} việc</span>
      </header> : <header className="task-list-head task-day-head">
        <span className="task-day-number" aria-hidden="true">{date.slice(-2)}</span>
        <div className="task-day-detail">
          <h2 className="ds-heading" aria-label={displayDay(date)}><time dateTime={date}>{displayDay(date, { weekday: 'long' })}</time></h2>
          <p className="task-day-month" aria-hidden="true">{displayDay(date, { month: 'long', year: 'numeric' })}</p>
        </div>
        {rows.length > 0 && <div className="task-progress">
          <span id="task-progress-label">Đã xong {done}/{rows.length} việc</span>
          <progress aria-labelledby="task-progress-label" value={done} max={rows.length} />
        </div>}
      </header>}
      {rows.length === 0 ? <div className="task-empty">
        <span className="task-empty-icon" aria-hidden="true">✓</span>
        <p>{filter ? 'Nhóm này chưa có việc trong ngày.' : 'Chưa có công việc cho ngày này.'}</p>
        {filter && <button className="ds-quiet" disabled={busy} onClick={() => setFilter('')}>Xem tất cả nhóm</button>}
      </div> :
        <ul>{rows.map(row => <li className="task-row" key={row.taskId + '/' + row.origin}>
          <label className="task-check"><input type="checkbox" checked={row.done} disabled={busy} aria-label={row.name + ', ' + displayDay(row.origin)}
            onChange={e => save({ change: { taskId: row.taskId, origin: row.origin, done: e.target.checked } })} />
            <span><strong className={row.done ? 'finished' : ''}>{row.name}</strong>
            <small>{records?.groups.find(g => g.id === row.groupId)?.name}{(old || row.date !== row.origin) && ' · Ngày gốc ' + displayDay(row.origin, { dateStyle: 'short' })}</small></span></label>
          <div className="row-actions">{onceIds.has(row.taskId) && <button className="ds-quiet" disabled={busy}
            onClick={() => save({ unschedule: { id: row.taskId, origin: row.origin } })}>Đưa về Việc lớn</button>}
          <button className="ds-quiet" disabled={busy} aria-label={'Sửa ' + row.name} onClick={() => setEditor({ row, generation })}>Sửa</button>
          <button className="ds-quiet ds-delete" disabled={busy} aria-label={'Xoá ' + row.name} onClick={() => {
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
  const waiting = records?.unscheduledTasks.filter(task => !filter || task.groupId === filter) ?? []
  const onceIds = new Set(records?.tasks.filter(task => task.rule.kind === 'once').map(task => task.id))
  const [first, last] = monthBounds(date)
  const rows = records ? occurrences(records, calendar ? first : date, calendar ? last : date, filter) : []
  const backlog = records && !calendar ? overdue(records, today, filter) : []
  const counts = new Map<string, number>()
  for (const row of rows) counts.set(row.date, (counts.get(row.date) ?? 0) + 1)
  return <main className="ds-page tasks ds-controls">
    <PageHeader title="Công việc"
      navigation={<a className="ds-link" href="?view=settings&from=tasks">Cài đặt</a>}
      action={records && !editor && <button className="ds-primary task-add" disabled={busy} onClick={() => setEditor({ generation })}>
          <span aria-hidden="true">+</span> Thêm công việc
        </button>}
    />
    <div className="ds-toolbar">
      <nav className="ds-switch" aria-label="Chế độ xem">
        <button aria-pressed={!calendar} disabled={busy} onClick={() => changeView(false)}>Hôm nay</button>
        <button aria-pressed={calendar} disabled={busy} onClick={() => changeView(true)}>Lịch tháng</button>
      </nav>
      {records && !editor && <label className="task-filter">Nhóm<select className="ds-select" disabled={busy} value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">Tất cả nhóm</option>{records.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
    </div>
    {records && <section className="ds-surface task-list">
      <h2 className="ds-heading"><button className="waiting-toggle" aria-expanded={expanded} aria-controls="unscheduled-list"
        onClick={() => setExpanded(!expanded)}>
        Việc lớn <span className="waiting-count" aria-label={waiting.length + ' việc'}>{waiting.length}</span>
        <span className="waiting-chevron" aria-hidden="true" />
      </button></h2>
      <div id="unscheduled-list" className="waiting-body" hidden={!expanded}>
        {!editor && <button className="ds-primary waiting-add" disabled={busy} onClick={() => setEditor({ generation, unscheduled: true })}>Thêm việc lớn</button>}
        {waiting.length === 0 ? <p className="task-empty">Chưa có việc lớn{filter ? ' trong nhóm này' : ''}.</p> :
          <ul>{waiting.map(task => <li key={task.id} className="task-row">
            <span className="task-check"><span><strong>{task.name}</strong><small>{records.groups.find(group => group.id === task.groupId)?.name}</small></span></span>
            <button disabled={busy || !!editor} onClick={() => setEditor({ generation, schedule: task })}>Xếp lịch</button>
          </li>)}</ul>}
      </div>
    </section>}
    {error && <div className="task-feedback"><span role="alert">{error}</span><button disabled={busy} onClick={() => { setEditor(undefined); setError(''); refresh() }}>Tải lại dữ liệu</button></div>}
    {records ? (
      editor?.schedule ? <form className="ds-surface task-form" onSubmit={event => {
        event.preventDefault()
        const start = new FormData(event.currentTarget).get('start') as string
        void save({ schedule: { id: editor.schedule!.id, start } })
      }}>
        <h2 className="ds-heading">Xếp lịch · {editor.schedule.name}</h2>
        <fieldset className="task-fields" disabled={busy}>
          <label>Ngày<input autoFocus type="date" name="start" defaultValue={date} min="0001-01-01" max="9999-12-31" required /></label>
          <div className="task-actions"><button type="button" onClick={() => setEditor(undefined)}>Huỷ</button>
            <button className="ds-primary" type="submit">Lưu lịch</button></div>
        </fieldset>
      </form> : editor ? <TaskForm unscheduled={editor.unscheduled} key={editor.row ? editor.row.taskId + editor.row.origin : 'new'} date={date} groups={records.groups}
        groupId={filter} row={editor.row} busy={busy} save={save} cancel={() => setEditor(undefined)} /> : (
        <div className={calendar ? 'task-content task-content-month' : 'task-content'}>
          {calendar && <MonthCalendar date={date} today={today} counts={counts} busy={busy} select={setSelected} />}
          {list(rows.filter(row => row.date === date))}
          {backlog.length > 0 && list(backlog, true)}
        </div>
      )
    ) : !error && <p className="ds-surface ds-muted task-loading" role="status">Đang tải công việc…</p>}
  </main>
}
