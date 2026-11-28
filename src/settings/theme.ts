export type Theme = 'system' | 'light' | 'dark'

const key = 'super-personal-theme'
const system = matchMedia('(prefers-color-scheme: dark)')
let current: Theme = 'system'

function apply() {
  const resolved = current === 'system' ? (system.matches ? 'dark' : 'light') : current
  document.documentElement.dataset.theme = resolved
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#101822' : '#f2f7fc')
}

function update(value: string | null) {
  current = value === 'light' || value === 'dark' ? value : 'system'
  system.removeEventListener('change', apply)
  if (current === 'system') system.addEventListener('change', apply)
  apply()
  window.dispatchEvent(new Event('themechange'))
}

export function initializeTheme() {
  const read = () => {
    try { update(localStorage.getItem(key)) } catch { update(null) }
  }
  read()
  window.addEventListener('pageshow', read)
  window.addEventListener('storage', e => { if (!e.key || e.key === key) read() })
}

export const getTheme = () => current
export function setTheme(value: Theme) {
  localStorage.setItem(key, value)
  update(value)
}
