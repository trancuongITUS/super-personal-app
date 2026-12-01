import { useState } from 'react'
import ExercisePreview from './ExercisePreview'
import catalog from './exercises.json'
import type { Plan, Template } from './model'
import { savePlan } from './store'

const days = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy']

export default function WeeklyPlan({ initial, generation, onSaved }: { initial: Plan; generation: number; onSaved: () => void }) {
  const [plan, setPlan] = useState(initial)
  const [selected, select] = useState(initial.templates[0]?.id)
  const [exercise, choose] = useState(catalog[0].id)
  const [query, setQuery] = useState('')
  const matches = catalog.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()))
  const picked = matches.find(item => item.id === exercise) ?? matches[0]
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const template = plan.templates.find(t => t.id === selected)

  function update(next: Template) {
    setPlan({ ...plan, templates: plan.templates.map(t => t.id === next.id ? next : t) })
  }
  function add() {
    const item = { id: crypto.randomUUID(), name: '', exercises: [] }
    setPlan({ ...plan, templates: [...plan.templates, item] })
    select(item.id)
  }
  async function save() {
    if (!plan.templates.length) {
      setError('Thêm một buổi tập trước khi lưu giáo án tuần.')
      return
    }
    const invalid = plan.templates.find(t => !t.name.trim() || !t.exercises.length ||
      t.exercises.some(e => !e.targets.length || e.targets.some(n => !Number.isSafeInteger(n) || n <= 0)))
    if (invalid) {
      select(invalid.id)
      setError('Mỗi buổi cần có tên, ít nhất một bài và số rep nguyên dương cho từng set.')
      return
    }
    setBusy(true)
    try { await savePlan(plan, generation); onSaved() }
    catch { setError('Chưa lưu được giáo án. Hãy thử lưu lại.'); setBusy(false) }
  }
  return <section className="gym-editor">
    <h2 className="ds-heading">Giáo án tuần</h2>
    <div className="gym-columns">
    <div className="ds-surface gym-card">
      <div className="gym-row"><h3 className="ds-heading">Buổi tập</h3><button onClick={add}>Thêm buổi</button></div>
      {!template && <p className="ds-muted">Thêm buổi đầu tiên để chọn bài tập và số rep cho từng set.</p>}
      {template && <>
        <label>Chọn buổi<select className="ds-select" value={selected} onChange={e => select(e.target.value)}>
          {plan.templates.map(t => <option key={t.id} value={t.id}>{t.name || 'Buổi mới'}</option>)}
        </select></label>
        <label>Tên buổi<input placeholder="Ví dụ: Thân trên" value={template.name} onChange={e => update({ ...template, name: e.target.value })} /></label>
        {template.exercises.map((slot, index) => {
          const name = catalog.find(e => e.id === slot.exerciseId)?.name ?? slot.exerciseId
          function targets(next: number[]) {
            update({ ...template!, exercises: template!.exercises.map(e => e.id === slot.id ? { ...e, targets: next } : e) })
          }
          function move(offset: number) {
            const next = [...template!.exercises]
            next.splice(index + offset, 0, ...next.splice(index, 1))
            update({ ...template!, exercises: next })
          }
          return <fieldset key={slot.id}><legend>{name}</legend>
            <div className="gym-actions">
              <button className="ds-quiet" aria-label={`Đưa ${name} lên`} disabled={!index} onClick={() => move(-1)}>↑</button>
              <button className="ds-quiet" aria-label={`Đưa ${name} xuống`} disabled={index === template.exercises.length - 1} onClick={() => move(1)}>↓</button>
              <button className="ds-quiet ds-delete" onClick={() => update({ ...template, exercises: template.exercises.filter(e => e.id !== slot.id) })}>Bỏ bài</button>
            </div>
            <div className="gym-targets">{slot.targets.map((n, i) => <label key={i}>Set {i + 1} · rep
              <input type="number" min="1" step="1" inputMode="numeric" value={Number.isFinite(n) ? n : ''} onChange={e => targets(slot.targets.map((v, j) => i === j ? e.target.valueAsNumber : v))} />
            </label>)}</div>
            <div className="gym-actions"><button onClick={() => targets([...slot.targets, slot.targets.at(-1) ?? 8])}>Thêm set</button>
              <button className="ds-quiet ds-delete" disabled={slot.targets.length <= 1} onClick={() => targets(slot.targets.slice(0, -1))}>Bỏ set cuối</button></div>
          </fieldset>
        })}
        <div className="gym-library">
        <label>Tìm bài tập<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Nhập tên bài tập" /></label>
        <label>Thư viện bài tập<select className="ds-select" disabled={!picked} value={picked?.id ?? ''} onChange={e => choose(e.target.value)}>
          {!picked && <option value="">Không tìm thấy bài tập</option>}
          {matches.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select></label>
        {picked && <ExercisePreview key={picked.id} id={picked.id} name={picked.name} />}
        <button disabled={!picked} onClick={() => picked && update({ ...template, exercises: [...template.exercises,
          { id: crypto.randomUUID(), exerciseId: picked.id, targets: [8] }] })}>Thêm bài</button>
        </div>
      </>}
    </div>
    <div className="ds-surface gym-card"><h3 className="ds-heading">Lịch tuần</h3>
      {[1, 2, 3, 4, 5, 6, 0].map(i => <label className="gym-weekday" key={i}>{days[i]}
        <select className="ds-select" disabled={!plan.templates.length} value={plan.week[i] ?? ''} onChange={e => setPlan({ ...plan, week: plan.week.map((v, j) => i === j ? e.target.value || null : v) })}>
          <option value="">Nghỉ</option>{plan.templates.map(t => <option key={t.id} value={t.id}>{t.name || 'Buổi mới'}</option>)}
        </select></label>)}
    </div>
    </div>
    {error && <p role="alert">{error}</p>}
    <button className="ds-primary" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu giáo án'}</button>
  </section>
}
