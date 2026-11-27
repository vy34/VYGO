import { useEffect, useState } from 'react'
import { useSystemHealth } from '../hooks/useSystemHealth'
import { messages } from '../../../shared/i18n/messages'
import type { Locale } from '../../../shared/i18n/messages'
import LanguageFlag from '../../../shared/components/icons/LanguageFlag'

export default function FoundationPage() {
  const [locale, setLocale] = useState<Locale>('vi')
  const { health, retry, isChecking } = useSystemHealth()
  const t = messages[locale]

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  const pillars = [
    { number: '01', title: t.trust, text: t.trustText },
    { number: '02', title: t.domestic, text: t.domesticText },
    { number: '03', title: t.international, text: t.internationalText },
  ]
  const checks = [
    { label: t.frontend, status: 'ready' as const },
    { label: t.api, status: health.api },
    { label: t.database, status: health.database },
  ]

  return (
    <div className="shell">
      <header className="header">
        <a className="brand" href="/" aria-label="VYGO">
          <span className="brand-symbol" aria-hidden="true">
            V
          </span>
          <span>
            <strong>VYGO</strong>
          </span>
        </a>
        <div className="header-actions">
          <span className="environment">{t.environment}</span>
          <div className="language-switch" role="group" aria-label={t.language}>
            {(['vi', 'en'] as const).map((language) => (
              <button
                key={language}
                type="button"
                aria-pressed={locale === language}
                aria-label={language === 'vi' ? 'Tiếng Việt' : 'English'}
                onClick={() => setLocale(language)}
              >
                <LanguageFlag locale={language} />
                <span>{language.toUpperCase()}</span>
              </button>
            ))}
          </div>
        </div>
      </header>
      <main>
        <section className="intro" aria-labelledby="intro-title">
          <p className="eyebrow">{t.phase}</p>
          <h1 id="intro-title">{t.title}</h1>
          <p className="introduction">{t.introduction}</p>
          <div className="pillars">
            {pillars.map((pillar) => (
              <article className="pillar" key={pillar.number}>
                <span className="pillar-number" aria-hidden="true">
                  {pillar.number}
                </span>
                <h2>{pillar.title}</h2>
                <p>{pillar.text}</p>
              </article>
            ))}
          </div>
        </section>
        <aside className="setup" aria-labelledby="setup-title">
          <div className="status-card">
            <span className="card-marker" aria-hidden="true">
              ↗
            </span>
            <h2 id="setup-title">{t.statusTitle}</h2>
            <p className="card-description">{t.statusDescription}</p>
            <ul className="checks" aria-live="polite" aria-busy={isChecking}>
              {checks.map((check) => (
                <li key={check.label}>
                  <span>{check.label}</span>
                  <span className={`status ${check.status}`}>
                    <span className="dot" />
                    {t[check.status]}
                  </span>
                </li>
              ))}
            </ul>
            {health.api === 'unavailable' && <p className="hint">{t.apiHint}</p>}
            {health.database === 'unavailable' && <p className="hint">{t.databaseHint}</p>}
            <button className="retry-button" type="button" onClick={retry} disabled={isChecking}>
              {isChecking ? t.checking : t.retry}
              <span aria-hidden="true">↻</span>
            </button>
          </div>
          <div className="next-step">
            <h2>{t.nextTitle}</h2>
            <p>{t.nextDescription}</p>
          </div>
        </aside>
      </main>
      <footer>
        <span>© {new Date().getFullYear()} VYGO</span>
        <span>{t.footer}</span>
      </footer>
    </div>
  )
}
