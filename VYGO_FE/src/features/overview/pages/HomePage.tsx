import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import { workspacePath } from '../../auth/api/authApi'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ConnectionExplorer from '../components/ConnectionExplorer'
import SolutionsShowcase from '../components/SolutionsShowcase'
import TradeJourney from '../components/TradeJourney'
import HomeFaq from '../components/HomeFaq'
import TrustShowcase from '../components/TrustShowcase'
import HeroBackdrop from '../components/HeroBackdrop'
import MarketTrendsSection, { HeroTrendBoard } from '../components/MarketTrends'
import { useMarketTrends } from '../model/useMarketTrends'
import { overviewMessages } from '../i18n/overviewMessages'
import '../styles/HeroBackdrop.css'
import '../styles/home-chapters.css'

const repeatRevealThreshold = 0.24

export default function HomePage() {
  const { locale, t } = useLocale()
  const { user } = useAuth()
  const pageRef = useRef<HTMLDivElement>(null)
  const trends = useMarketTrends()

  useEffect(() => {
    const shell = pageRef.current?.closest('.hero-header-shell')
    if (!shell || !('IntersectionObserver' in window)) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const groups = Array.from(
      shell.querySelectorAll<HTMLElement>('[data-home-reveal], .footer-main-layout > *, .footer-utility-content'),
    )
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const group = entry.target as HTMLElement
          const repeats = group.dataset.homeReveal === 'repeat'
          if (!entry.isIntersecting) {
            if (repeats) group.dataset.reveal = 'pending'
            return
          }
          // Let the closed curtain come into view first, including on short screens.
          const viewportHeight = entry.rootBounds?.height ?? 0
          const canReachThreshold = entry.boundingClientRect.height * repeatRevealThreshold < viewportHeight
          if (repeats && canReachThreshold && entry.intersectionRatio < repeatRevealThreshold) return
          if (group.dataset.reveal === 'pending') group.dataset.reveal = 'visible'
          if (!repeats) observer.unobserve(group)
        })
      },
      { threshold: [0, repeatRevealThreshold] },
    )
    const clearReveals = () => {
      observer.disconnect()
      groups.forEach((group) => delete group.dataset.reveal)
    }
    const updateMotion = () => {
      if (reducedMotion.matches) {
        clearReveals()
        return
      }
      groups.forEach((group) => {
        const belowViewport = group.getBoundingClientRect().top >= window.innerHeight
        if (!belowViewport && group.dataset.homeReveal !== 'repeat') return
        group.dataset.reveal = 'pending'
        observer.observe(group)
      })
    }
    updateMotion()
    reducedMotion.addEventListener('change', updateMotion)
    return () => {
      reducedMotion.removeEventListener('change', updateMotion)
      clearReveals()
    }
  }, [])
  const copy = overviewMessages[locale]

  return (
    <div className="overview-page" ref={pageRef}>
      <div className="overview-opening">
        <HeroBackdrop />
        <section id="overview" className="overview-hero" aria-labelledby="overview-title">
          <div className="overview-container overview-hero-layout">
            <div className="overview-hero-copy">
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
            <HeroTrendBoard state={trends} />
          </div>
        </section>
        <ConnectionExplorer />
      </div>

      <MarketTrendsSection state={trends} />

      <SolutionsShowcase>
        <div className="journey-trust-transition">
          <TradeJourney />
          <div id="trust" className="trust-anchor" aria-hidden="true" />
          <TrustShowcase />
        </div>
      </SolutionsShowcase>

      <HomeFaq />
    </div>
  )
}
