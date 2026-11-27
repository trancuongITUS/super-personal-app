import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')

function applySystemTheme() {
  document.documentElement.dataset.theme = systemTheme.matches ? 'dark' : 'light'
}

applySystemTheme()
systemTheme.addEventListener('change', applySystemTheme)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
