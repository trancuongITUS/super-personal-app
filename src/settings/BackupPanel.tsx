import { useEffect, useRef, useState } from 'react'
import { readBackupStatus, readBackupSnapshot, recordExport, restoreRecords, subscribeStore } from '../tasks/store'
import { createBackup, parseBackup, type Backup } from './backup'

type BackupStatus = Awaited<ReturnType<typeof readBackupStatus>>
type Prepared = { file: File; revision: number }
const localTime = (at: string) => new Date(at).toLocaleString('vi-VN')

function download(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  try { link.click() } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
}

export default function BackupPanel({ appVersion }: { appVersion: string }) {
  const [snapshot, setSnapshot] = useState<BackupStatus>()
  const [prepared, prepare] = useState<Prepared>()
  const [preview, setPreview] = useState<{ backup: Backup; revision: number; subtaskCount: number }>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let sequence = 0
    const refresh = () => {
      const id = ++sequence
      readBackupStatus().then(result => { if (id === sequence) setSnapshot(result) },
        () => { if (id === sequence) setMessage('Chưa đọc được trạng thái sao lưu.') })
    }
    const unsubscribe = subscribeStore(refresh)
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    refresh()
    return () => {
      sequence++
      unsubscribe()
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])

  async function run(action: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setMessage('')
    try { await action() } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') setMessage('Đã hủy thao tác.')
      else setMessage(err instanceof Error ? err.message : 'Thao tác thất bại. Vui lòng thử lại.')
    } finally { lock.current = false; setBusy(false) }
  }

  async function deliver(item: Prepared, share: boolean) {
    if (share) await navigator.share({ files: [item.file] })
    else download(item.file)
    prepare(undefined)
    try { await recordExport(new Date().toISOString(), item.revision) }
    catch { setMessage('Đã giao tệp cho trình duyệt nhưng chưa lưu được mốc xuất.'); return }
    setMessage('Đã giao tệp sao lưu cho trình duyệt.')
  }
  async function startExport() {
    const { records, gym, revision } = await readBackupSnapshot()
    const backup = createBackup(records, appVersion, gym)
    const file = new File([JSON.stringify(backup, null, 2)], 'super-personal-' + backup.exportedAt.replace(/:/g, '-') + '.json', { type: 'application/json' })
    if (navigator.canShare?.({ files: [file] })) prepare({ file, revision })
    else await deliver({ file, revision }, false)
  }
  async function inspect(file: File) {
    setPreview(undefined)
    const backup = parseBackup(await file.text())
    const { revision } = await readBackupStatus()
    const { tasks, unscheduledTasks } = backup.records
    const subtaskCount = [...tasks, ...unscheduledTasks].reduce((total, task) => total + (task.subtasks?.length ?? 0), 0)
    setPreview({ backup, revision, subtaskCount })
  }
  async function confirmRestore() {
    if (!preview) return
    try { await restoreRecords(preview.backup.records, preview.revision, preview.backup.gym) }
    catch (err) { setPreview(undefined); throw err }
    setPreview(undefined)
    prepare(undefined)
    setMessage(preview.backup.gym ? 'Đã khôi phục công việc và Gym.' : 'Đã khôi phục dữ liệu công việc.')
  }

  return <section className="ds-surface"><h2 className="ds-heading">Sao lưu và khôi phục</h2>
    {snapshot && <p className="ds-muted">{snapshot.lastExport
      ? <>Lần xuất gần nhất · {localTime(snapshot.lastExport.at)}{snapshot.revision !== snapshot.lastExport.revision && <><br/><strong>Có thay đổi mới</strong></>}</>
      : 'Chưa xuất bản sao trên thiết bị này'}</p>}
    <div className="settings-actions">
      {prepared ? <>
        <button className="export-button" disabled={busy} onClick={() => run(() => deliver(prepared, true))}>Chia sẻ hoặc lưu vào Tệp</button>
        <button disabled={busy} onClick={() => run(() => deliver(prepared, false))}>Tải xuống JSON</button>
        <button disabled={busy} onClick={() => prepare(undefined)}>Hủy xuất</button></>
        : <button className="export-button" disabled={busy} onClick={() => run(startExport)}>Xuất bản sao JSON</button>}
      <button disabled={busy} onClick={() => picker.current?.click()}>Chọn tệp khôi phục</button>
      <input hidden ref={picker} type="file" accept=".json,application/json" onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void run(() => inspect(file))
      }}/>
    </div>
    {preview && <div className="restore-preview">
      <h3>Xem trước bản sao</h3>
      <p>Tạo lúc {localTime(preview.backup.exportedAt)}<br/>{preview.backup.records.groups.length} nhóm · {preview.backup.records.tasks.length} việc đã xếp lịch · {preview.backup.records.unscheduledTasks.length} việc chưa xếp lịch · {preview.subtaskCount} việc con</p>
      {preview.backup.gym && <p>{preview.backup.gym.plan ? `${preview.backup.gym.plan.templates.length} buổi mẫu trong giáo án tuần` : 'Chưa có giáo án tuần'} · {preview.backup.gym.logs.length} buổi trong nhật ký Gym</p>}
      <p>{preview.backup.gym ? 'Công việc, giáo án và nhật ký Gym trên thiết bị sẽ được thay thế.' : 'Bản sao cũ chỉ thay thế công việc. Dữ liệu Gym trên thiết bị được giữ lại.'}{!preview.backup.records.tasks.length && !preview.backup.records.unscheduledTasks.length && ' Danh sách công việc sẽ trống.'}</p>
      <div className="settings-actions"><button disabled={busy} onClick={() => { setPreview(undefined); setMessage('Đã hủy khôi phục.') }}>Hủy</button>
        <button className="replace-button" disabled={busy} onClick={() => run(confirmRestore)}>Thay thế dữ liệu hiện tại</button></div>
    </div>}
    <div role="status">{message && <p>{message}</p>}</div>
  </section>
}
