import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import './styles/library.css'

const colorGroups = [
  { title: 'Màu nhấn', tokens: [
    'accent', 'on-accent', 'accent-soft', 'accent-text', 'accent-hover', 'accent-pressed', 'focus',
  ] },
  { title: 'Nền, chữ và viền', tokens: [
    'canvas', 'surface', 'text', 'text-muted', 'divider', 'control-border',
  ] },
  { title: 'Trạng thái', tokens: [
    'success-soft', 'success-text', 'warning-soft', 'warning-text', 'danger-soft', 'danger-text',
  ] },
]

const typeSamples = [
  { token: '--text-display', label: 'Tiêu đề màn hình', sample: 'Không gian cá nhân', className: 'ds-display' },
  { token: '--text-heading', label: 'Tiêu đề nhóm', sample: 'Thêm vào màn hình chính', className: 'ds-heading' },
  { token: '--text-body', label: 'Nội dung', sample: 'Chào mừng bạn đến với Super Personal.' },
  { token: '--text-label', label: 'Nhãn', sample: 'iPhone', className: 'ds-tag' },
]

const spacingTokens = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16].map(step => '--space-' + step)
const radiusTokens = ['--radius-control', '--radius-card', '--radius-pill']
const shadowTokens = ['--shadow-surface', '--shadow-icon']
const motionTokens = ['--motion-fast', '--motion-standard', '--motion-ease']
const detailTokens = [
  '--font-sans', '--leading-body', '--leading-heading', '--weight-medium',
  '--weight-semibold', '--weight-bold', '--target-min', '--content-max',
]

const allTokens = [
  ...colorGroups.flatMap(group => group.tokens.map(token => '--color-' + token)),
  ...typeSamples.map(({ token }) => token),
  ...spacingTokens, ...radiusTokens, ...shadowTokens, ...motionTokens, ...detailTokens,
]

const themeOptions = [
  { value: 'system', label: 'Thiết bị' },
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
] as const

type Theme = (typeof themeOptions)[number]['value']

type TokenValueProps = {
  name: string
  value?: string
  sample?: ReactNode
}

function TokenValue({ name, value, sample }: TokenValueProps) {
  return (
    <div className="library-value">
      <dt>{sample}<code>{name}</code></dt>
      <dd>{value}</dd>
    </div>
  )
}

function formatToken(name: string, value: string) {
  if (name.startsWith('--color-')) {
    return value.replace(/^#([\da-f])([\da-f])([\da-f])$/i, '#$1$1$2$2$3$3').toUpperCase()
  }
  if (name.startsWith('--motion-') && /^\d*\.?\d+s$/.test(value)) {
    return Number.parseFloat(value) * 1000 + 'ms'
  }
  return value
}

function DesignSystem() {
  const preview = useRef<HTMLDivElement>(null)
  const [theme, setTheme] = useState<Theme>('system')
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const previewTheme = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme
  const [values, setValues] = useState<Record<string, string>>({})
  const [motionAtEnd, setMotionAtEnd] = useState(false)

  useLayoutEffect(() => {
    document.title = 'Design system · Super Personal'
    const media = matchMedia('(prefers-color-scheme: dark)')
    const sync = () => setSystemDark(media.matches)
    media.addEventListener('change', sync)
    sync()
    return () => media.removeEventListener('change', sync)
  }, [])

  useLayoutEffect(() => {
    const element = preview.current
    if (!element) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

    const readTokens = () => {
      const styles = getComputedStyle(element)
      setValues(Object.fromEntries(allTokens.map(name => [
        name, formatToken(name, styles.getPropertyValue(name).trim()),
      ])))
    }

    readTokens()
    reducedMotion.addEventListener('change', readTokens)
    return () => reducedMotion.removeEventListener('change', readTokens)
  }, [previewTheme])

  return (
    <div className="library-shell" data-theme={previewTheme} ref={preview}>
      <header className="library-top">
        <div className="library-boundary library-top-inner">
          <a className="ds-link library-home" href="./">
            <img src="/icons/icon-192.png?v=2" width="32" height="32" alt="" />
            Super Personal
          </a>
          <fieldset className="library-theme" aria-label="Chế độ màu">
            {themeOptions.map(({ value, label }) => (
              <label key={value}>
                <input
                  type="radio"
                  name="theme"
                  value={value}
                  checked={theme === value}
                  onChange={() => setTheme(value)}
                />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
        </div>
      </header>

      <main className="library-boundary library-main">
        <header className="library-intro">
          <h1 className="ds-display">Design system</h1>
          <p className="ds-muted">Xem bảng màu, kiểu chữ và các token đang dùng trong Super Personal.</p>
          <nav className="library-nav" aria-label="Nội dung design system">
            <a className="ds-link" href="#colors">Màu sắc</a>
            <a className="ds-link" href="#typography">Kiểu chữ</a>
            <a className="ds-link" href="#layout">Bố cục</a>
            <a className="ds-link" href="#motion">Chuyển động</a>
          </nav>
        </header>

        <section className="ds-surface library-section" id="colors" aria-labelledby="colors-title">
          <h2 id="colors-title" className="ds-heading">Màu sắc</h2>
          {colorGroups.map(group => (
            <div className="library-palette" key={group.title}>
              <h3>{group.title}</h3>
              <dl className="library-swatches">
                {group.tokens.map(token => {
                  const name = '--color-' + token
                  return (
                    <TokenValue key={name} name={name} value={values[name]} sample={
                      <span className="library-swatch" aria-hidden="true" style={{ backgroundColor: 'var(' + name + ')' }} />
                    } />
                  )
                })}
              </dl>
            </div>
          ))}
        </section>

        <section className="ds-surface library-section" id="typography" aria-labelledby="typography-title">
          <h2 id="typography-title" className="ds-heading">Kiểu chữ</h2>
          <dl className="library-specimens">
            {typeSamples.map(({ token, label, sample, className }) => (
              <div key={token}>
                <dt>
                  <span className="library-type-sample"><span className={className}>{sample}</span></span>
                  {label}
                </dt>
                <dd><code>{token}</code> <span>{values[token]}</span></dd>
              </div>
            ))}
          </dl>
          <dl className="library-details">
            {detailTokens.slice(0, 6).map(name => <TokenValue key={name} name={name} value={values[name]} />)}
          </dl>
        </section>

        <section className="ds-surface library-section" id="layout" aria-labelledby="layout-title">
          <h2 id="layout-title" className="ds-heading">Bố cục</h2>
          <div className="library-palette">
            <h3>Khoảng cách</h3>
            <dl className="library-measures">
              {spacingTokens.map(name => (
                <TokenValue key={name} name={name} value={values[name]} sample={
                  <span className="library-space" aria-hidden="true" style={{ inlineSize: 'var(' + name + ')' }} />
                } />
              ))}
            </dl>
          </div>
          <div className="library-palette">
            <h3>Bo góc và đổ bóng</h3>
            <dl className="library-measures">
              {radiusTokens.map(name => (
                <TokenValue key={name} name={name} value={values[name]} sample={
                  <span className="library-shape" aria-hidden="true" style={{ borderRadius: 'var(' + name + ')' }} />
                } />
              ))}
              {shadowTokens.map(name => (
                <TokenValue key={name} name={name} value={values[name]} sample={
                  <span className="library-shape" aria-hidden="true" style={{ boxShadow: 'var(' + name + ')' }} />
                } />
              ))}
            </dl>
          </div>
          <dl className="library-details">
            {detailTokens.slice(6).map(name => <TokenValue key={name} name={name} value={values[name]} />)}
          </dl>
        </section>

        <section className="ds-surface library-section" id="motion" aria-labelledby="motion-title">
          <div className="library-section-header">
            <h2 id="motion-title" className="ds-heading">Chuyển động</h2>
            <button className="library-action" type="button" onClick={() => setMotionAtEnd(atEnd => !atEnd)}>
              Chạy chuyển động
            </button>
          </div>
          <dl className="library-details">
            {motionTokens.slice(0, 2).map(name => (
              <TokenValue key={name} name={name} value={values[name]} sample={
                <span className="library-motion" aria-hidden="true" data-at-end={motionAtEnd}
                  style={{ '--demo-duration': 'var(' + name + ')' } as CSSProperties}>
                  <span />
                </span>
              } />
            ))}
            <TokenValue name="--motion-ease" value={values['--motion-ease']} />
          </dl>
        </section>
      </main>
    </div>
  )
}

export default DesignSystem
