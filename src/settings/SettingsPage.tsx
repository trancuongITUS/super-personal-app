import { useEffect, useState } from 'react'
import BackupPanel from './BackupPanel'
import { getTheme, setTheme, type Theme } from './theme'
import './settings.css'

declare const __APP_VERSION__: string
const choices: [Theme, string][] = [['system', 'Theo thiết bị'], ['light', 'Sáng'], ['dark', 'Tối']]

export default function SettingsPage() {
  const fromTasks = new URLSearchParams(location.search).get('from') === 'tasks'
  const [theme, select] = useState(getTheme)
  const [error, setError] = useState('')
  useEffect(() => {
    document.title = 'Cài đặt · Super Personal'
    const sync = () => select(getTheme())
    window.addEventListener('themechange', sync)
    return () => window.removeEventListener('themechange', sync)
  }, [])
  return <main className="settings">
    <header><a className="ds-link" href={fromTasks ? '?view=tasks' : '?'}>← {fromTasks ? 'Công việc' : 'Super Personal'}</a>
      <h1 className="ds-display">Cài đặt</h1></header>
    <section className="ds-surface"><h2 className="ds-heading" id="theme-label">Giao diện</h2>
      <div role="radiogroup" aria-labelledby="theme-label" className="theme-options">{choices.map(([value, label]) =>
        <label key={value}><input type="radio" name="theme" checked={theme === value} onChange={() => {
          try { setTheme(value); setError('') } catch { setError('Chưa lưu được lựa chọn giao diện trên thiết bị.') }
        }} />{label}</label>)}</div>
      {error && <p role="alert">{error}</p>}
    </section>
    <BackupPanel appVersion={__APP_VERSION__} />
    <section className="ds-surface"><h2 className="ds-heading">Thông tin ứng dụng</h2>
      <p className="ds-muted">Phiên bản {__APP_VERSION__}</p></section>
  </main>
}
