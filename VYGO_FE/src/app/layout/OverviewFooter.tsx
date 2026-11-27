import { Link } from 'react-router'
import { useAuth } from '../../features/auth/providers/AuthProvider'
import { workspacePath } from '../../features/auth/api/authApi'
import { useLocale } from '../../shared/i18n/LocaleProvider'
import { overviewMessages } from '../../features/overview/i18n/overviewMessages'
import OverviewIcon from '../../shared/components/icons/OverviewIcon'
import './OverviewFooter.css'
import { plansMessages } from '../../features/plans/i18n/plansMessages'
import { guideLabels } from '../../features/guide/i18n/guideMessages'

export default function OverviewFooter() {
  const { locale, setLocale, t } = useLocale()
  const { user } = useAuth()
  const copy = overviewMessages[locale]
  function backToTop() {
    document.querySelector<HTMLAnchorElement>('header .brand')?.focus({ preventScroll: true })
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  return (
    <footer className="overview-footer vygo-footer" aria-label={copy.footer.label}>
      <div className="overview-container footer-main-layout">
        <div className="footer-brand-block">
          <Link className="footer-wordmark" to="/" aria-label="VYGO">
            <span className="footer-wordmark-symbol" aria-hidden="true">
              V
            </span>
            <strong>VYGO</strong>
          </Link>
          <p className="footer-tagline">
            <span>{copy.footer.tagline}</span>
          </p>
          <p className="footer-description">{copy.footer.description}</p>
          <span className="footer-market-scope">
            <OverviewIcon name="globe" size={15} />
            {copy.footer.coverage}
          </span>
          <Link className="footer-discover-link" to="/suppliers">
            {copy.footer.discover}
            <OverviewIcon name="arrow" size={17} />
          </Link>
        </div>
        <nav className="footer-nav-group" aria-labelledby="footer-platform-title">
          <h2 id="footer-platform-title">{copy.footer.platform}</h2>
          <Link to="/suppliers">{copy.nav.suppliers}</Link>
          <Link to="/plans">{plansMessages[locale].nav}</Link>
        </nav>
        <nav className="footer-nav-group" aria-labelledby="footer-information-title">
          <h2 id="footer-information-title">{copy.footer.information}</h2>
          <Link to="/">{copy.nav.overview}</Link>
          <a href="/#faq">{copy.nav.faq}</a>
          <Link to="/guide">{guideLabels[locale]}</Link>
        </nav>
        <nav className="footer-community" aria-labelledby="footer-community-title">
          <h2 id="footer-community-title">{copy.footer.account}</h2>
          <div className="footer-account-links">
            <div className="footer-role-options">
              {user ? (
                <Link className="footer-role-link" to={workspacePath(user)}>
                  {t.account}
                  <OverviewIcon name="arrow" size={15} />
                </Link>
              ) : (
                <>
                  <Link className="footer-role-link" to="/register?role=Buyer">
                    {t.Buyer}
                    <OverviewIcon name="arrow" size={15} />
                  </Link>
                  <Link className="footer-role-link" to="/register?role=Seller">
                    {t.Seller}
                    <OverviewIcon name="arrow" size={15} />
                  </Link>
                </>
              )}
            </div>
            {!user && (
              <Link className="footer-signin-link" to="/login">
                {t.signIn}
                <OverviewIcon name="arrow" size={15} />
              </Link>
            )}
          </div>
        </nav>
      </div>
      <div className="footer-utility">
        <div className="overview-container footer-utility-content">
          <p>
            © {new Date().getFullYear()} <strong>VYGO.</strong> {copy.footer.rights}
          </p>
          <div className="footer-utility-actions">
            <label className="footer-locale">
              <OverviewIcon name="globe" size={16} />
              <span className="sr-only">{t.language}</span>
              <select
                aria-label={t.language}
                value={locale}
                onChange={(event) => setLocale(event.target.value === 'en' ? 'en' : 'vi')}
              >
                <option value="vi">Tiếng Việt</option>
                <option value="en">English</option>
              </select>
            </label>
            <button className="footer-back-top" type="button" onClick={backToTop}>
              {copy.footer.backTop}
              <OverviewIcon name="arrow" size={15} />
            </button>
          </div>
        </div>
      </div>
    </footer>
  )
}
