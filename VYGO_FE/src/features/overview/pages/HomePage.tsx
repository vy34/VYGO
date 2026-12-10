import { useEffect, useRef } from 'react'
import ConnectionExplorer from '../components/ConnectionExplorer'
import SolutionsShowcase from '../components/SolutionsShowcase'
import TradeJourney from '../components/TradeJourney'
import HomeFaq from '../components/HomeFaq'
import TrustShowcase from '../components/TrustShowcase'
import MarketTrendsSection from '../components/MarketTrends'
import { useMarketTrends } from '../model/useMarketTrends'
import '../styles/home-chapters.css'

const repeatRevealThreshold = 0.24

export default function HomePage() {
  const pageRef = useRef<HTMLDivElement>(null)
  const trends = useMarketTrends()

  useEffect(() => {
    const market = pageRef.current?.querySelector<HTMLElement>('.home-market-transition > .market-trends')
    if (!market || !('ResizeObserver' in window)) return

    const updateHeight = () => market.style.setProperty('--home-market-height', `${market.offsetHeight}px`)
    const observer = new ResizeObserver(updateHeight)
    observer.observe(market, { box: 'border-box' })
    updateHeight()
    return () => {
      observer.disconnect()
      market.style.removeProperty('--home-market-height')
    }
  }, [])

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
  return (
    <div className="overview-page" id="overview" ref={pageRef}>
      <div className="home-market-transition">
        <MarketTrendsSection state={trends} />
        <ConnectionExplorer />
      </div>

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
