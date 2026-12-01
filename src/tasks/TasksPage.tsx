import { useDroppable } from '@dnd-kit/core'
import PageHeader from '../PageHeader'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { displayDay, localDay, monthBounds, occurrences, overdue, type Occurrence, type Records } from './schedule'
import { loadRecords, StaleFormError, subscribeStore, type ChecklistParent, type Mutation } from './store'
import TaskForm, { type DuplicateSource } from './TaskForm'
import TaskDetails, { SubtaskProgress, TaskMenu } from './TaskDetails'
import MonthCalendar from './MonthCalendar'
import { TaskDrag, Grip, InsertionPoint, WaitingList } from './TaskDrag'
import './tasks.css'

export default function TasksPage() {
  const [today, setToday] = useState(localDay)
  const [calendar, setCalendar] = useState(false)
  const [selected, setSelected] = useState(today)
  const [filter, setFilter] = useState('')
  const [data, setData] = useState<{ records: Records; generation: number }>()
  const records = data?.records
  const generation = data?.generation ?? 0
  const [editor, setEditor] = useState<{ row?: Occurrence; duplicate?: DuplicateSource; unscheduled?: boolean; generation: number }>()
  const [detail, setDetail] = useState<{ parent: ChecklistParent; generation: number }>()
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState('')
  const returnPoint = useRef<{ scroll: number; buttonId: string } | null>(null)
  useLayoutEffect(() => {
    if (detail || !returnPoint.current) return
    const { scroll, buttonId } = returnPoint.current
    document.getElementById(buttonId)?.focus({ preventScroll: true })
    window.scrollTo(0, scroll)
    returnPoint.current = null
  }, [detail])
  function openDetail(parent: ChecklistParent, buttonId: string) {
    returnPoint.current = { scroll: window.scrollY, buttonId }
    setError('')
    setDetail({ parent, generation })
  }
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
    if (writing.current) return false
    writing.current = true
    ++version.current
    setBusy(true)
    setError('')
    try {
      const saved = await loadRecords(mutation, { snapshot: true, generation: detail?.generation ?? editor?.generation ?? generation })
      setData(saved)
      setEditor(undefined)
      return true
    } catch (cause) {
      setError(cause instanceof StaleFormError ? cause.message : 'Chưa lưu được thay đổi. Hãy thử lại.')
      return false
    } finally {
      writing.current = false
      setBusy(false)
      refresh()
    }
  }
  const tasksById = new Map(records?.tasks.map(task => [task.id, task]))
  function openDuplicate(name: string, groupId: string, items: { name: string }[], unscheduled = false) {
    setError('')
    setEditor({ generation, unscheduled, duplicate: { name, groupId, checklist: items.map(item => item.name) } })
  }
  function list(rows: Occurrence[], old = false) {
    const done = rows.filter(row => row.done).length
    return <DayList date={date} old={old}>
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
        <ul>{rows.map(row => {
          const parent = { taskId: row.taskId, origin: row.origin }
          const buttonId = 'detail-' + JSON.stringify(parent)
          const items = tasksById.get(row.taskId)?.subtasks ?? []
          return <li className="task-row" key={row.taskId + '/' + row.origin}>
            <Grip source={parent} name={row.name} date={row.date} done={row.done} disabled={busy} />
            {!old && <>
              <InsertionPoint name={row.name} date={date} anchor={parent} />
              <InsertionPoint name={row.name} date={date} anchor={parent} after />
            </>}
            <div className="task-check"><label className="task-checkbox-target"><input type="checkbox" checked={row.done} disabled={busy} aria-label={row.name + ', ' + displayDay(row.origin)}
              onChange={e => void save({ change: { ...parent, done: e.target.checked } })} /></label>
              <button className="task-name" id={buttonId} disabled={busy} onClick={() => openDetail(parent, buttonId)}>
              <strong className={row.done ? 'finished' : ''}>{row.name}</strong>
              <small>{records?.groups.find(g => g.id === row.groupId)?.name}{items.length > 0 && <> · <SubtaskProgress items={items} /></>}{(old || row.date !== row.origin) && ' · Ngày gốc ' + displayDay(row.origin, { dateStyle: 'short' })}</small></button></div>
            <TaskMenu name={row.name} disabled={busy} actions={[
              { label: 'Sửa', run: () => setEditor({ row, generation }) },
              { label: 'Nhân bản', run: () => openDuplicate(row.name, row.groupId, items) },
              { label: 'Xoá', danger: true, run: () => {
                if (window.confirm('Xoá riêng lượt “' + row.name + '” ngày ' + displayDay(row.date) + ' cùng ' + items.length + ' việc con?')) {
                  void save({ change: { ...parent, deleted: true } })
                }
              } },
            ]} />
        </li>})}</ul>}
    </DayList>
  }
  function changeView(month: boolean) {
    setCalendar(month)
    setSelected(today)
    setEditor(undefined)
  }
  if (detail && records) {
    const { parent } = detail
    const current = detail.generation === generation
    const task = !current ? undefined : 'waiting' in parent
      ? records.unscheduledTasks.find(item => item.id === parent.waiting)
      : tasksById.get(parent.taskId)
    const change = 'taskId' in parent ? records.changes.find(item => item.taskId === parent.taskId && item.origin === parent.origin) : undefined
    const effectiveDate = 'origin' in parent ? change?.date ?? parent.origin : undefined
    const scheduled = 'taskId' in parent ? tasksById.get(parent.taskId) : undefined
    const validOrigin = scheduled?.rule.kind !== 'once' || ('origin' in parent && scheduled.start === parent.origin)
    const row = effectiveDate && 'taskId' in parent && task && validOrigin && !change?.deleted
      ? { ...parent, date: effectiveDate, name: change?.name ?? task.name, groupId: change?.groupId ?? task.groupId, done: change?.done ?? false }
      : undefined
    const name = 'waiting' in parent ? task?.name : row?.name
    const supportsChecklist = 'waiting' in parent || scheduled?.rule.kind === 'once'
    return <TaskDetails parent={parent} name={name} row={row} group={records.groups.find(g => g.id === (row?.groupId ?? task?.groupId))?.name}
      items={supportsChecklist ? task?.subtasks ?? [] : undefined} busy={busy} error={error} save={save}
      back={() => { setDetail(undefined); setError('') }} />
  }
  const waiting = records?.unscheduledTasks.filter(task => !filter || task.groupId === filter) ?? []
  const [first, last] = monthBounds(date)
  const rows = records ? occurrences(records, calendar ? first : date, calendar ? last : date, filter) : []
  const backlog = records && !calendar ? overdue(records, today, filter) : []
  const counts = new Map<string, number>()
  for (const row of rows) counts.set(row.date, (counts.get(row.date) ?? 0) + 1)
  return <TaskDrag key={generation} unschedule={({ taskId, origin }) => void save({ unschedule: { id: taskId, origin } })} place={place => {
    if (calendar) setSelected(place.date)
    void save({ place })
  }}><main className="ds-page tasks ds-controls">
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
    {records && <WaitingList>
      <h2 className="ds-heading"><button className="waiting-toggle" aria-expanded={expanded} aria-controls="unscheduled-list"
        onClick={() => setExpanded(!expanded)}>
        Việc lớn <span className="waiting-count" aria-label={waiting.length + ' việc'}>{waiting.length}</span>
        <span className="waiting-chevron" aria-hidden="true" />
      </button></h2>
      <div id="unscheduled-list" className="waiting-body" hidden={!expanded}>
        {!editor && <button className="ds-primary waiting-add" disabled={busy} onClick={() => setEditor({ generation, unscheduled: true })}>Thêm việc lớn</button>}
        {waiting.length === 0 ? <p className="task-empty">Chưa có việc lớn{filter ? ' trong nhóm này' : ''}.</p> :
          <ul>{waiting.map(task => {
            const parent = { waiting: task.id }
            const buttonId = 'detail-' + JSON.stringify(parent)
            return <li key={task.id} className="task-row">
              <Grip source={parent} name={task.name} disabled={busy || !!editor} />
              <div className="task-check"><button className="task-name" id={buttonId} disabled={busy || !!editor} onClick={() => openDetail(parent, buttonId)}>
                <strong>{task.name}</strong><small>{records.groups.find(group => group.id === task.groupId)?.name}{!!task.subtasks?.length && <> · <SubtaskProgress items={task.subtasks} /></>}</small>
              </button></div>
              <TaskMenu name={task.name} disabled={busy || !!editor} actions={[
                { label: 'Nhân bản', run: () => openDuplicate(task.name, task.groupId, task.subtasks ?? [], true) },
              ]} />
          </li>})}</ul>}
      </div>
    </WaitingList>}
    {error && <div className="task-feedback"><span role="alert">{error}</span><button disabled={busy} onClick={() => { setEditor(undefined); setError(''); refresh() }}>Tải lại dữ liệu</button></div>}
    {records ? (
      editor ? <TaskForm duplicate={editor.duplicate} unscheduled={editor.unscheduled} key={editor.row ? editor.row.taskId + editor.row.origin : 'new'} date={editor.duplicate ? today : date} groups={records.groups}
        groupId={filter} row={editor.row} busy={busy} save={save} cancel={() => setEditor(undefined)} /> : (
        <div className={calendar ? 'task-content task-content-month' : 'task-content'}>
          {calendar && <MonthCalendar date={date} today={today} counts={counts} busy={busy} select={setSelected} />}
          {list(rows.filter(row => row.date === date))}
          {backlog.length > 0 && list(backlog, true)}
        </div>
      )
    ) : !error && <p className="ds-surface ds-muted task-loading" role="status">Đang tải công việc…</p>}
  </main></TaskDrag>
}

function DayList({ date, old, children }: { date: string; old: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: (old ? 'backlog-' : 'day-') + date, data: { date }, disabled: old })
  return <section ref={old ? undefined : setNodeRef} className="ds-surface task-list" data-over={isOver}>{children}</section>
}
