import DesignSystem from './DesignSystem.tsx'

import TasksPage from './tasks/TasksPage'

import SettingsPage from './settings/SettingsPage'

import GymPage from './gym/GymPage'

const modules = [
  { view: 'tasks', label: 'Công việc', icon: <><rect x="3" y="3" width="18" height="18" rx="4" /><path d="m6 9 1.5 1.5L10 7.5M13 9h4M7 15h3m3 0h4" /></> },
  { view: 'gym', label: 'Gym', icon: <><path d="M7 12h10M4 9v6m3-9v12M17 6v12m3-9v6" /></> },
  { view: 'settings', label: 'Cài đặt', icon: <><path d="M4 7h6m5 0h5M4 17h10m5 0h1" /><circle cx="12.5" cy="7" r="2.5" /><circle cx="16.5" cy="17" r="2.5" /></> },
  { view: 'design-system', label: 'Design System', icon: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><circle cx="17.5" cy="6.5" r="3.5" /><path d="m6.5 13 4 7h-8z" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></> },
]

function App() {
  const view = new URLSearchParams(window.location.search).get('view')
  if (view === 'settings') return <SettingsPage />
  if (view === 'gym') return <GymPage />
  if (view === 'tasks') return <TasksPage />
  if (view === 'design-system') {
    return <DesignSystem />
  }

  return (
    <main className="welcome">
      <header className="welcome-intro">
        <img className="app-icon" src="/icons/icon-192.png?v=2" width="80" height="80" alt="" />
        <h1 className="ds-display">Super Personal</h1>
        <p className="ds-muted">Chào mừng bạn đến với không gian cá nhân của mình.</p>
      </header>

      <nav className="module-grid" aria-label="Các module">
        {modules.map(({ view, label, icon }) => (
          <a className="module-tile" key={view} href={`?view=${view}`}>
            <span className="module-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
            </span>
            {label}
          </a>
        ))}
      </nav>

      <section className="install ds-surface" aria-labelledby="install-title">
        <h2 className="ds-heading" id="install-title">Thêm vào màn hình chính</h2>
        <dl>
          <div>
            <dt className="ds-tag">iPhone</dt>
            <dd className="ds-muted">Trong Safari, chọn Chia sẻ, rồi chọn Thêm vào MH chính.</dd>
          </div>
          <div>
            <dt className="ds-tag">Android</dt>
            <dd className="ds-muted">Trong Chrome, mở menu rồi chọn Cài đặt ứng dụng hoặc Thêm vào màn hình chính.</dd>
          </div>
        </dl>
      </section>
    </main>
  )
}

export default App
