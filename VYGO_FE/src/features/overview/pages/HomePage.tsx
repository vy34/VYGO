import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import { workspacePath } from '../../auth/api/authApi'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ConnectionExplorer from '../components/ConnectionExplorer'
import SolutionsShowcase from '../components/SolutionsShowcase'
import TradeJourney from '../components/TradeJourney'
import FaqCarousel from '../components/FaqCarousel'
import TrustShowcase from '../components/TrustShowcase'
import HeroBackdrop from '../components/HeroBackdrop'
import { overviewMessages } from '../../../shared/i18n/overviewMessages'
import '../styles/HeroBackdrop.css'

export default function HomePage() {
  const { locale, t } = useLocale()
  const { user } = useAuth()
  const pageRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const page = pageRef.current
    if (!page || !('IntersectionObserver' in window)) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    // Animate smaller content groups instead of compositing entire tall sections.
    const sections = page.querySelectorAll<HTMLElement>(
      [
        '.solutions-heading',
        '.solutions-toolbar',
        '.solutions-explorer',
        '.journey-heading',
        '.journey-flow-bar',
        '.journey-explorer',
        '.trust-introduction',
        '.trust-explorer',
        '.faq-introduction',
        '.faq-carousel',
        '.faq-controls',
      ].join(', '),
    )
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          entry.target.setAttribute('data-reveal', 'visible')
          observer.unobserve(entry.target)
        })
      },
      { threshold: 0, rootMargin: '0px 0px -16px 0px' },
    )
    sections.forEach((section) => {
      const bounds = section.getBoundingClientRect()
      // Never hide content already on screen or above a deep-link destination.
      if (reducedMotion.matches || bounds.top < window.innerHeight) return
      section.dataset.reveal = 'pending'
      observer.observe(section)
    })
    const showAll = () => {
      if (!reducedMotion.matches) return
      observer.disconnect()
      sections.forEach((section) => delete section.dataset.reveal)
    }
    reducedMotion.addEventListener('change', showAll)
    return () => {
      observer.disconnect()
      reducedMotion.removeEventListener('change', showAll)
      sections.forEach((section) => delete section.dataset.reveal)
    }
  }, [])
  const copy = overviewMessages[locale]

  return (
    <div className="overview-page" ref={pageRef}>
      <section id="overview" className="overview-hero" aria-labelledby="overview-title">
        <HeroBackdrop />
        <div className="overview-container">
          <div className="overview-eyebrow">
            <OverviewIcon name="sprout" size={16} />
            <span>{copy.hero.badge}</span>
          </div>
          <h1 id="overview-title">
            {copy.hero.title}
            <span>{copy.hero.accent}</span>
          </h1>
          <p className="overview-hero-description">{copy.hero.description}</p>
          <div className="overview-hero-actions">
            <Link className="button overview-primary" to={user ? workspacePath(user) : '/register'}>
              {user ? t.account : copy.hero.start}
              <OverviewIcon name="arrow" size={19} />
            </Link>
            <Link className="overview-secondary" to="/suppliers">
              {copy.nav.suppliers}
              <OverviewIcon name="search" size={18} />
            </Link>
          </div>
        </div>
      </section>
      <div className="overview-connections">
        <ConnectionExplorer />
      </div>

      <SolutionsShowcase />
      <TradeJourney />

      <TrustShowcase />

      <FaqCarousel />
    </div>
  )
}
