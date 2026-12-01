import { useState, type FormEvent } from 'react'
import { civil, newTaskId, workdayRule, type Group, type Occurrence, type Rule } from './schedule'
import type { Mutation } from './store'

const weekdays = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']
type Cycle = Rule['kind'] | 'workdays'
export interface DuplicateSource { name: string; groupId: string; checklist: string[] }
interface Props {
  duplicate?: DuplicateSource
  date: string
  groups: Group[]
  groupId: string
  unscheduled?: boolean
  row?: Occurrence
  busy: boolean
  save: (mutation: Mutation) => void
  cancel: () => void
}
export default function TaskForm({ date, groups, groupId, row, duplicate, unscheduled, busy, save, cancel }: Props) {
  const [name, setName] = useState(row?.name ?? duplicate?.name ?? '')
  const [day, setDay] = useState(row?.date ?? date)
  const [group, setGroup] = useState(row?.groupId || duplicate?.groupId || groupId || groups[0]?.id || '')
  const [newGroup, setNewGroup] = useState('')
  const [kind, setKind] = useState<Cycle>('once')
  const [days, setDays] = useState<number[]>([])
  const [weekday, setWeekday] = useState(civil(date).getUTCDay())
  const [monthDay, setMonthDay] = useState(civil(date).getUTCDate())
  const [validation, setValidation] = useState('')
  const title = duplicate ? 'Nhân bản công việc' : row ? 'Sửa lượt công việc' : unscheduled ? 'Thêm việc lớn' : 'Thêm công việc'
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return setValidation('Hãy nhập tên công việc.')
    if (!group && !newGroup.trim()) return setValidation('Hãy nhập tên nhóm.')
    if (kind === 'weekly' && days.length === 0) return setValidation('Chọn ít nhất một thứ trong tuần.')
    const added = group ? undefined : { id: 'group-' + newGroup.trim().normalize().toLocaleLowerCase('vi'), name: newGroup.trim() }
    const selected = group || added!.id
    if (row) {
      save({ group: added, change: { taskId: row.taskId, origin: row.origin,
        ...(name.trim() !== row.name && { name: name.trim() }),
        ...(selected !== row.groupId && { groupId: selected }),
        ...(day !== row.date && { date: day }),
      } })
    } else {
      const id = newTaskId()
      const task = { id, name: name.trim(), groupId: selected,
        ...(duplicate && { subtasks: duplicate.checklist.map(name => ({ id: newTaskId(), name, done: false })) }),
      }
      if (unscheduled) return save({ group: added, unscheduled: task })
      let rule: Rule
      switch (kind) {
        case 'workdays': rule = workdayRule; break
        case 'weekly': rule = { kind, weekdays: days }; break
        case 'monthly': rule = { kind, day: monthDay }; break
        case 'last': rule = { kind, weekday }; break
        default: rule = { kind }
      }
      save({ group: added, task: { ...task, start: day, rule } })
    }
  }
  return <form className="ds-surface task-form" aria-labelledby="task-form-title" onSubmit={submit}>
    <h2 className="ds-heading" id="task-form-title">{title}</h2>
    <fieldset disabled={busy} className="task-fields">
      <label className="task-field-wide">Tên công việc<input autoFocus required value={name} onChange={e => setName(e.target.value)} /></label>
      {!unscheduled && <label>Ngày<input type="date" min="0001-01-01" max="9999-12-31" required value={day} onChange={e => setDay(e.target.value)} /></label>}
      <label>Nhóm<select className="ds-select" value={group} onChange={e => setGroup(e.target.value)}>
        {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}<option value="">Tạo nhóm mới</option>
      </select></label>
      {!group && <label className="task-field-wide">Tên nhóm mới<input required value={newGroup} onChange={e => setNewGroup(e.target.value)} /></label>}
      {duplicate && duplicate.checklist.length > 0 && <div className="task-field-wide">
        <strong>Việc con</strong><ul>{duplicate.checklist.map((name, index) => <li key={index}>{name}</li>)}</ul>
      </div>}
      {!row && !duplicate && !unscheduled && <>
        <label>Chu kỳ<select className="ds-select" value={kind} onChange={e => setKind(e.target.value as Cycle)}>
          <option value="once">Một lần</option><option value="daily">Hằng ngày</option>
          <option value="workdays">Ngày làm việc (Thứ Hai–Thứ Sáu)</option>
          <option value="weekly">Hằng tuần</option>
          <option value="monthly">Hằng tháng theo ngày</option><option value="last">Thứ cuối cùng trong tháng</option>
        </select></label>
        {kind === 'weekly' && <fieldset className="task-week"><legend>Ngày trong tuần</legend>{weekdays.map((label, i) =>
          <label key={label}><input type="checkbox" checked={days.includes(i)} onChange={e => setDays(e.target.checked ? [...days, i] : days.filter(d => d !== i))} />{label}</label>)}</fieldset>}
        {kind === 'monthly' && <label>Ngày trong tháng<select className="ds-select" value={monthDay} onChange={e => setMonthDay(Number(e.target.value))}>
          {Array.from({ length: 31 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
        </select><small className="ds-muted">Bỏ qua tháng thiếu ngày đã chọn.</small></label>}
        {kind === 'last' && <label>Thứ cuối tháng<select className="ds-select" value={weekday} onChange={e => setWeekday(Number(e.target.value))}>
          {weekdays.map((label, i) => <option value={i} key={label}>{label}</option>)}</select></label>}
      </>}
      {validation && <p role="alert">{validation}</p>}
      <div className="task-actions"><button type="button" onClick={cancel}>Huỷ</button><button className="ds-primary" type="submit">{busy ? 'Đang lưu…' : 'Lưu công việc'}</button></div>
    </fieldset>
  </form>
}
