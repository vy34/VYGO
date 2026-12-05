import { useEffect, useLayoutEffect, useRef } from 'react'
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
import { overviewMessages } from '../i18n/overviewMessages'
import '../styles/HeroBackdrop.css'
import '../styles/home-chapters.css'

export default function HomePage() {
  const { locale, t } = useLocale()
  const { user } = useAuth()
  const pageRef = useRef<HTMLDivElement>(null)
  const heroRef = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const hero = heroRef.current
    const opening = hero?.parentElement
    if (!hero || !opening) return

    const measure = () => opening.style.setProperty('--home-hero-height', `${hero.getBoundingClientRect().height}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(hero)
    return () => {
      observer.disconnect()
      opening.style.removeProperty('--home-hero-height')
    }
  }, [])

  useEffect(() => {
    const shell = pageRef.current?.closest('.hero-header-shell')
    if (!shell || !('IntersectionObserver' in window)) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const groups = Array.from(
      shell.querySelectorAll<HTMLElement>('[data-home-reveal], .footer-main-layout > *, .footer-utility-content'),
    )
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.setAttribute('data-reveal', 'visible')
        observer.unobserve(entry.target)
      })
    })
    const clearReveals = () => {
      observer.disconnect()
      groups.forEach((group) => delete group.dataset.reveal)
    }
    const updateMotion = () => {
      if (reducedMotion.matches) {
        clearReveals()
        return
      }
      // Leave groups already in view or above the viewport visible on entry.
      const belowViewport = groups.filter((group) => group.getBoundingClientRect().top >= window.innerHeight)
      belowViewport.forEach((group) => {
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
        <section ref={heroRef} id="overview" className="overview-hero" aria-labelledby="overview-title">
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
        <div className="overview-map-transition">
          <ConnectionExplorer />
        </div>
      </div>

      <SolutionsShowcase />
      <TradeJourney />

      <TrustShowcase />

      <HomeFaq />
    </div>
  )
}
