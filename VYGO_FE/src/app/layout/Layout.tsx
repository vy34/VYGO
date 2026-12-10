import ToastNotice from '../../shared/components/notifications/ToastNotice'
import SupplierChatProvider from '../../features/trade/providers/SupplierChatProvider'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../features/auth/providers/AuthProvider'
import { workspacePath } from '../../features/auth/api/authApi'
import { useLocale } from '../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../shared/components/icons/OverviewIcon'
import LanguageFlag from '../../shared/components/icons/LanguageFlag'
import { useRegisterCellLabels } from '../../shared/hooks/useRegisterCellLabels'
import NotificationBell from '../../features/trade/components/NotificationBell'
import OverviewFooter from './OverviewFooter'
import PublicPageMotion from './PublicPageMotion'
import { overviewMessages } from '../../features/overview/i18n/overviewMessages'
import { plansMessages } from '../../features/plans/i18n/plansMessages'
import { guideLabels } from '../../features/guide/i18n/guideMessages'
// Shared navigation must be styled even when the lazy homepage is never loaded.
import '../../features/overview/styles/overview.css'
import '../styles/overview-theme.css'
import './home-header.css'

export default function Layout() {
  const { locale, setLocale, t } = useLocale()
  const { user, loading, logout } = useAuth()
  const [signingOut, setSigningOut] = useState(false)
  const [logoutError, setLogoutError] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const isOverview = location.pathname === '/'
  const isCommerceWorkspace = /^\/(seller|buyer)(\/|$)/.test(location.pathname)
  const isAuthPage = ['/login', '/register', '/verify-email', '/forgot-password', '/reset-password'].includes(
    location.pathname,
  )
  const isPublicPage =
    isOverview ||
    location.pathname === '/guide' ||
    location.pathname === '/plans' ||
    location.pathname === '/suppliers' ||
    location.pathname.startsWith('/suppliers/') ||
    location.pathname === '/products' ||
    location.pathname.startsWith('/products/')
  const isWorkspacePage = /^\/(seller|buyer|admin)(\/|$)/.test(location.pathname)
  const sharedNavigation = isPublicPage || isWorkspacePage
  const copy = overviewMessages[locale]
  const [menuOpen, setMenuOpen] = useState(false)
  useRegisterCellLabels()
  const menuButton = useRef<HTMLButtonElement>(null)
  const headerRef = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const header = headerRef.current
    const shell = header?.parentElement
    if ((!isOverview && !isCommerceWorkspace) || !header || !shell) return

    const heightProperty = isOverview ? '--home-header-height' : '--workspace-header-height'
    const updateOverlay = () => {
      const overlay = String(window.scrollY <= 32 && !menuOpen)
      if (header.dataset.overlay !== overlay) header.dataset.overlay = overlay
    }
    const updateHeight = () => {
      shell.style.setProperty(heightProperty, `${header.getBoundingClientRect().height}px`)
    }
    if (isOverview) {
      updateOverlay()
      window.addEventListener('scroll', updateOverlay, { passive: true })
    }
    updateHeight()
    const observer = new ResizeObserver(updateHeight)
    observer.observe(header)
    return () => {
      observer.disconnect()
      if (isOverview) {
        window.removeEventListener('scroll', updateOverlay)
        delete header.dataset.overlay
      }
      shell.style.removeProperty(heightProperty)
    }
  }, [isOverview, isCommerceWorkspace, menuOpen])
  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])
  useEffect(() => {
    const previous = window.history.scrollRestoration
    window.history.scrollRestoration = 'manual'
    return () => {
      window.history.scrollRestoration = previous
    }
  }, [])
  useLayoutEffect(() => {
    if (location.hash) return
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [location.pathname])
  useEffect(() => {
    if (!menuOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        menuButton.current?.focus()
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])
  async function signOut() {
    setSigningOut(true)
    setLogoutError(false)
    try {
      await logout()
      void navigate('/login', { replace: true })
    } catch {
      setLogoutError(true)
    } finally {
      setSigningOut(false)
    }
  }
  const languageSwitch = (
    <div className="language-switch" role="group" aria-label={t.language}>
      {(['vi', 'en'] as const).map((language) => (
        <button
          type="button"
          key={language}
          aria-label={language === 'vi' ? 'Tiếng Việt' : 'English'}
          title={language === 'vi' ? 'Tiếng Việt' : 'English'}
          aria-pressed={locale === language}
          onClick={() => setLocale(language)}
        >
          <LanguageFlag locale={language} />
          <span>{language.toUpperCase()}</span>
        </button>
      ))}
    </div>
  )
  return (
    <SupplierChatProvider>
      <div
        className={`shell app-shell ${sharedNavigation || isAuthPage ? 'overview-shell' : ''}${isPublicPage ? ' public-shell' : ''}${isAuthPage ? ' auth-shell' : ''}${isWorkspacePage ? ' workspace-shell' : ''}${isOverview ? ' hero-header-shell' : ''}`}
      >
        {isPublicPage && <PublicPageMotion />}
        <a className="skip-link" href="#main-content">
          {copy.skip}
        </a>
        <header ref={headerRef} className={`header app-header${sharedNavigation ? ' has-menu' : ''}`}>
          <Link className="brand" to="/" aria-label="VYGO">
            <span className="brand-symbol" aria-hidden="true">
              V
            </span>
            <span>
              <strong>VYGO</strong>
            </span>
          </Link>
          {sharedNavigation && (
            <>
              <button
                className="overview-menu-toggle"
                type="button"
                ref={menuButton}
                aria-label={menuOpen ? copy.menuClose : copy.menuOpen}
                aria-expanded={menuOpen}
                aria-controls="overview-navigation"
                onClick={() => setMenuOpen((current) => !current)}
              >
                <OverviewIcon name={menuOpen ? 'close' : 'menu'} />
              </button>
              <nav
                id="overview-navigation"
                className={`overview-navigation ${menuOpen ? 'is-open' : ''}`}
                aria-label={copy.nav.overview}
              >
                <Link to={isOverview ? '#overview' : '/'} onClick={() => setMenuOpen(false)}>
                  {copy.nav.overview}
                </Link>
                <Link
                  to="/suppliers"
                  aria-current={location.pathname.startsWith('/suppliers') ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {copy.nav.suppliers}
                </Link>
                <Link
                  to="/products"
                  aria-current={
                    location.pathname === '/products' || location.pathname.startsWith('/products/') ? 'page' : undefined
                  }
                  onClick={() => setMenuOpen(false)}
                >
                  {copy.nav.products}
                </Link>
                <Link
                  to="/plans"
                  aria-current={location.pathname === '/plans' ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {plansMessages[locale].nav}
                </Link>
                <Link
                  to="/guide"
                  aria-current={location.pathname === '/guide' ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {guideLabels[locale]}
                </Link>
                {/* Phones keep the bar to one row; these header actions move into the menu. */}
                <div className="overview-navigation-extras">
                  {!loading &&
                    (user ? (
                      <div className="overview-navigation-account">
                        <Link to={workspacePath(user)} className="nav-link" onClick={() => setMenuOpen(false)}>
                          {t.account}
                        </Link>
                        <button
                          type="button"
                          className="nav-button"
                          onClick={() => {
                            setMenuOpen(false)
                            void signOut()
                          }}
                          disabled={signingOut}
                        >
                          {signingOut ? t.signingOut : t.signOut}
                        </button>
                      </div>
                    ) : (
                      <Link to="/register" className="button button-small" onClick={() => setMenuOpen(false)}>
                        {t.signUp}
                      </Link>
                    ))}
                  {languageSwitch}
                </div>
              </nav>
            </>
          )}
          <div className="header-actions app-header-actions">
            {languageSwitch}
            <nav className="account-nav" aria-label={t.account}>
              {!loading &&
                (user ? (
                  <>
                    <NotificationBell key={user.id} />
                    <Link to={workspacePath(user)} className="nav-link">
                      {t.account}
                    </Link>
                    <button
                      type="button"
                      className="nav-button"
                      onClick={() => {
                        void signOut()
                      }}
                      disabled={signingOut}
                    >
                      {signingOut ? t.signingOut : t.signOut}
                    </button>
                  </>
                ) : (
                  <>
                    <Link to="/login" className="nav-link">
                      {t.signIn}
                    </Link>
                    <Link to="/register" className="button button-small">
                      {t.signUp}
                    </Link>
                  </>
                ))}
            </nav>
          </div>
        </header>
        {logoutError && <ToastNotice variant="error">{t.connectionError}</ToastNotice>}
        <main className="app-main" id="main-content">
          <Outlet />
        </main>
        {isPublicPage ? (
          <OverviewFooter />
        ) : (
          <footer>
            <span>© {new Date().getFullYear()} VYGO</span>
            <span>{t.publicFooter}</span>
          </footer>
        )}
      </div>
    </SupplierChatProvider>
  )
}
