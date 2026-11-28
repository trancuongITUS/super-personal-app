import type { ReactNode } from 'react'

export default function PageHeader({ title, navigation, action }: {
  title: string
  navigation?: ReactNode
  action?: ReactNode
}) {
  return <header className="ds-page-header">
    <nav className="ds-page-navigation" aria-label="Điều hướng ứng dụng">
      <a className="ds-link ds-back" href="?"><span aria-hidden="true">←</span> Super Personal</a>
      {navigation}
    </nav>
    <div className="ds-page-title">
      <h1 className="ds-display">{title}</h1>
      {action}
    </div>
  </header>
}
