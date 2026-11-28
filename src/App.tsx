import DesignSystem from './DesignSystem.tsx'

import TasksPage from './tasks/TasksPage'

import SettingsPage from './settings/SettingsPage'

function App() {
  const view = new URLSearchParams(window.location.search).get('view')
  if (view === 'settings') return <SettingsPage />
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
        <a className="ds-link" href="?view=tasks">Công việc <span aria-hidden="true">→</span></a>
        <a className="ds-link" href="?view=settings">Cài đặt <span aria-hidden="true">→</span></a>
        <a className="ds-link" href="?view=design-system">Design system <span aria-hidden="true">→</span></a>
      </header>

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
