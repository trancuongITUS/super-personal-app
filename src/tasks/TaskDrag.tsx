import { useState, type ReactNode } from 'react'
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type Over } from '@dnd-kit/core'
import { displayDay } from './schedule'
import type { Placement, TaskRef } from './store'

type Target = Omit<Placement, 'source'>
type Source = Placement['source']

// Prefer a row's insertion point over the surrounding day surface.
const locate: CollisionDetection = args => {
  const point = args.pointerCoordinates ?? {
    x: args.collisionRect.left + args.collisionRect.width / 2,
    y: args.collisionRect.top + args.collisionRect.height / 2,
  }
  return pointerWithin({ ...args, pointerCoordinates: point }).filter(hit => {
    const data = hit.data?.droppableContainer.data.current
    const dragged = args.active.data.current
    if (!data || !dragged) return false
    if (data.waitingList) return 'taskId' in dragged.source && !dragged.done
    if (data.calendar) return 'waiting' in dragged.source
    return !dragged.date || dragged.date === data.date
  }).sort((left, right) => Number(!!right.data?.droppableContainer.data.current?.anchor) - Number(!!left.data?.droppableContainer.data.current?.anchor))
}

function destination(over: Over | null) {
  const data = over?.data.current
  if (!data) return 'Ngoài vùng thả'
  if (data.waitingList) return 'Việc lớn'
  return [data.name && (data.after ? 'Sau ' : 'Trước ') + data.name, displayDay(data.date)].filter(Boolean).join(', ')
}

export function TaskDrag({ children, place, unschedule }: { children: ReactNode; place: (drop: Placement) => void; unschedule: (source: TaskRef) => void }) {
  const [label, setLabel] = useState('')
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor))
  return <DndContext sensors={sensors} collisionDetection={locate}
    accessibility={{ announcements: {
      onDragStart: ({ active }) => 'Đang kéo ' + active.data.current?.name,
      onDragOver: ({ over }) => destination(over),
      onDragEnd: ({ active, over }) => over ? 'Đã thả ' + active.data.current?.name + ', ' + destination(over) : 'Đã huỷ kéo',
      onDragCancel: () => 'Đã huỷ kéo',
    }, screenReaderInstructions: { draggable: 'Nhấn phím cách để nhấc công việc. Dùng các phím mũi tên để di chuyển, phím cách để thả hoặc Escape để huỷ.' } }}
    onDragStart={({ active }) => setLabel(active.data.current!.name)}
    onDragCancel={() => setLabel('')}
    onDragEnd={({ active, over }) => {
      setLabel('')
      if (over?.data.current) {
        if (over.data.current.waitingList) {
          const dragged = active.data.current
          if (dragged && 'taskId' in dragged.source && !dragged.done) unschedule(dragged.source)
          return
        }
        const { date, anchor, after } = over.data.current as Target
        place({ source: active.data.current!.source, date, anchor, after })
      }
    }}>
    {children}
    <DragOverlay dropAnimation={null}>{label && <div className="task-ghost">{label}</div>}</DragOverlay>
  </DndContext>
}

export function Grip({ source, name, disabled, date, done }: { source: Source; name: string; disabled: boolean; date?: string; done?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: JSON.stringify(source), data: { source, name, date, done }, disabled,
  })
  return <button type="button" ref={setNodeRef} {...attributes} {...listeners} disabled={disabled}
    className="ds-quiet task-grip" data-dragging={isDragging} aria-label={'Kéo ' + name} title={'Kéo ' + name}>
    <svg width="16" height="20" viewBox="0 0 16 20" fill="currentColor" aria-hidden="true">
      {[4, 10, 16].flatMap(y => [5, 11].map(x => <circle key={x + '-' + y} cx={x} cy={y} r="1.6" />))}
    </svg>
  </button>
}

export function InsertionPoint({ date, anchor, name, after = false }: Target & { anchor: TaskRef; name: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: JSON.stringify([date, anchor.taskId, anchor.origin, after]), data: { date, anchor, name, after } })
  return <span ref={setNodeRef} aria-hidden="true" className={'task-insertion ' + (after ? 'after' : 'before')} data-over={isOver} />
}

export function WaitingList({ children }: { children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'waiting-list', data: { waitingList: true } })
  return <section ref={setNodeRef} className="ds-surface task-list" data-over={isOver}>{children}</section>
}
