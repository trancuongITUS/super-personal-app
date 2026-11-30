import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { displayDay, type Occurrence, type Subtask } from './schedule'
import type { ChecklistAction, ChecklistParent, Mutation } from './store'

export function SubtaskProgress({ items }: { items: Subtask[] }) {
  return items.filter(item => item.done).length + '/' + items.length + ' việc con'
}

interface MenuAction { label: string; run: () => void; danger?: boolean }

export function TaskMenu({ name, disabled, actions }: { name: string; disabled: boolean; actions: MenuAction[] }) {
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }
  useLayoutEffect(() => {
    if (open) wrapper.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true })
  }, [open])
  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  return <div ref={wrapper} className="task-menu" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }} onKeyDown={event => {
    if (open && event.key === 'Escape') { event.preventDefault(); close() }
  }}>
    <button ref={trigger} className="ds-quiet task-menu-trigger" type="button" disabled={disabled}
      aria-label={'Tuỳ chọn cho ' + name} aria-haspopup="menu" aria-controls={open ? id : undefined}
      aria-expanded={open} onClick={() => setOpen(!open)} onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true) }
      }}>⋮</button>
    {open && <div id={id} role="menu" aria-label={'Thao tác với ' + name} className="task-menu-items" onKeyDown={event => {
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'))
      const index = items.indexOf(document.activeElement as HTMLButtonElement)
      const keys: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 }
      if (event.key in keys) {
        event.preventDefault()
        items[(keys[event.key] + items.length) % items.length].focus()
      }
    }}>{actions.map(action => <button type="button" key={action.label} role="menuitem" tabIndex={-1}
      className={action.danger ? 'ds-delete' : ''} onClick={() => { close(); action.run() }}>{action.label}</button>)}</div>}
  </div>
}

export default function TaskDetails({ name, group, row, parent, items, busy, error, save, back }: {
  name?: string; group?: string; row?: Occurrence; parent: ChecklistParent; items?: Subtask[]; busy: boolean; error: string
  save: (mutation: Mutation) => Promise<boolean>; back: () => void
}) {
  const [draft, setDraft] = useState('')
  const [rename, setRename] = useState<{ id: string; name: string }>()
  const addInput = useRef<HTMLInputElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [])
  function write(action: ChecklistAction) { return save({ checklist: { parent, action } }) }
  return <main className="ds-page tasks ds-controls task-details">
    <button type="button" className="ds-quiet task-back" disabled={busy} onClick={back}>← Quay lại danh sách</button>
    <h1 ref={title} tabIndex={-1} className="ds-display">Chi tiết công việc</h1>
    {error && <p className="task-feedback" role="alert">{error}</p>}
    {!name ? <p className="ds-surface">Công việc đã thay đổi. Hãy quay lại danh sách.</p> :
      <section className="ds-surface">
        <h2 className="ds-heading">{name}</h2>
        <p className="ds-muted">{group} · {row ? displayDay(row.date) : 'Chưa xếp lịch'}</p>
        {row && <label className="task-details-done"><input type="checkbox" checked={row.done} disabled={busy}
          onChange={e => void save({ change: { taskId: row.taskId, origin: row.origin, done: e.target.checked } })} />Hoàn thành công việc</label>}
        {items !== undefined && <section className="task-checklist" aria-labelledby="subtask-heading">
          <header><h3 id="subtask-heading">Việc con</h3>{items.length > 0 && <small><SubtaskProgress items={items} /></small>}</header>
          {items.length === 0 ? <p className="ds-muted">Chưa có việc con.</p> : <ul>
            {items.map(item => <li key={item.id}>
              {rename?.id === item.id ? <form className="task-subtask-form" onSubmit={async event => {
                event.preventDefault()
                if (rename.name.trim() && await write({ kind: 'rename', id: item.id, name: rename.name.trim() })) setRename(undefined)
              }}>
                <input required autoFocus aria-label="Tên việc con" value={rename.name} readOnly={busy}
                  onChange={e => setRename({ id: item.id, name: e.target.value })}
                  onKeyDown={e => { if (e.key === 'Escape') setRename(undefined) }} />
                <button disabled={busy || !rename.name.trim()}>Lưu</button>
                <button type="button" disabled={busy} onClick={() => setRename(undefined)}>Huỷ</button>
              </form> : <>
                <label className="task-subtask-check"><input type="checkbox" checked={item.done} disabled={busy}
                  onChange={e => void write({ kind: 'toggle', id: item.id, done: e.target.checked })} />
                  <span className={item.done ? 'finished' : ''}>{item.name}</span></label>
                <TaskMenu name={item.name} disabled={busy} actions={[
                  { label: 'Đổi tên', run: () => setRename({ id: item.id, name: item.name }) },
                  { label: 'Xoá', danger: true, run: () => {
                    if (window.confirm('Xoá việc con “' + item.name + '”?')) void write({ kind: 'delete', id: item.id })
                  } },
                ]} />
              </>}
            </li>)}
          </ul>}
          <form className="task-subtask-form" onSubmit={async event => {
            event.preventDefault()
            if (draft.trim() && await write({ kind: 'add', name: draft.trim() })) {
              setDraft('')
              addInput.current?.focus()
            }
          }}>
            <input ref={addInput} required aria-label="Thêm việc con" placeholder="Thêm việc con…" value={draft}
              readOnly={busy} onChange={e => setDraft(e.target.value)} />
            <button className="ds-primary" disabled={busy || !draft.trim()}>Thêm</button>
          </form>
        </section>}
      </section>}
  </main>
}
