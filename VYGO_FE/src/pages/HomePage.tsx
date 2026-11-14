import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router'
import { useLocale } from '../shared/i18n/LocaleProvider'
import { useAuth } from '../features/auth/AuthProvider'
import { workspacePath } from '../features/auth/authApi'
import OverviewIcon from '../shared/components/OverviewIcon'
import ConnectionExplorer from '../shared/components/ConnectionExplorer'
import SolutionsShowcase from '../features/overview/SolutionsShowcase'
import TradeJourney from '../features/overview/TradeJourney'
import FaqCarousel from '../features/overview/FaqCarousel'
import TrustShowcase from '../features/overview/TrustShowcase'
import { overviewMessages } from '../shared/i18n/overviewMessages'
import './overview.css'
import './overview-theme.css'

export default function HomePage() {
  const { locale, t } = useLocale()
  const { user } = useAuth()
  const { hash } = useLocation()
  const pageRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const page = pageRef.current
    if (!page || !('IntersectionObserver' in window)) return
    const sections = page.querySelectorAll<HTMLElement>(':scope > section:not(.overview-hero)')
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return
        entry.target.setAttribute('data-reveal', 'visible')
        observer.unobserve(entry.target)
      })
    }, { threshold: 0, rootMargin: '0px 0px -24px 0px' })
    sections.forEach(section => {
      section.dataset.reveal = 'pending'
      observer.observe(section)
    })
    return () => {
      observer.disconnect()
      sections.forEach(section => delete section.dataset.reveal)
    }
  }, [])
  useEffect(() => {
    if (!hash) return
    const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [hash])
  const copy = overviewMessages[locale]

  return <div className="overview-page" ref={pageRef}>
    <section id="overview" className="overview-hero" aria-labelledby="overview-title">
      <div className="overview-container">
        <div className="overview-eyebrow"><OverviewIcon name="sprout" size={16} /><span>{copy.hero.badge}</span></div>
        <h1 id="overview-title">{copy.hero.title}<span>{copy.hero.accent}</span></h1>
        <p className="overview-hero-description">{copy.hero.description}</p>
        <div className="overview-hero-actions">
          <Link className="button overview-primary" to={user ? workspacePath(user) : '/register'}>
            {user ? t.account : copy.hero.start}<OverviewIcon name="arrow" size={19} />
          </Link>
          <Link className="overview-secondary" to="/suppliers">{copy.nav.suppliers}<OverviewIcon name="search" size={18} /></Link>
        </div>
      </div>
      <ConnectionExplorer />
    </section>

    <SolutionsShowcase />
    <TradeJourney />

    <TrustShowcase />

    <FaqCarousel />

  </div>
}
