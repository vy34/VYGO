import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { workspacePath } from '../../auth/api/authApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import LanguageFlag from '../../../shared/components/icons/LanguageFlag'

export default function OnboardingHeader({
  role,
  beforeLogout,
  disabled = false,
}: {
  role: 'Buyer' | 'Seller'
  beforeLogout: () => Promise<unknown>
  disabled?: boolean
}) {
  const { user, logout } = useAuth()
  const { locale, setLocale, t } = useLocale()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function signOut() {
    if (busy || disabled) return
    setBusy(true)
    setError(false)
    try {
      await beforeLogout()
      await logout()
      void navigate('/login', { replace: true })
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <header className="onboarding-header">
      <div className="onboarding-header-inner">
        <Link className="brand" to="/" aria-label="VYGO">
          <span className="brand-symbol" aria-hidden="true">
            V
          </span>
          <strong>VYGO</strong>
        </Link>
        <div className="onboarding-header-actions">
          <div className="onboarding-account">
            <span className="onboarding-role">
              {role === 'Buyer' ? (locale === 'vi' ? 'Người mua' : 'Buyer') : locale === 'vi' ? 'Người bán' : 'Seller'}
            </span>
            <span className="onboarding-user" title={user?.email}>
              {user?.displayName}
            </span>
          </div>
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
          <nav className="onboarding-account-nav" aria-label={t.account}>
            {user && <Link to={workspacePath(user)}>{t.account}</Link>}
            <button
              type="button"
              disabled={busy || disabled}
              onClick={() => {
                void signOut()
              }}
            >
              {busy ? (locale === 'vi' ? 'Đang lưu…' : 'Saving…') : t.signOut}
            </button>
          </nav>
        </div>
      </div>
      {error && (
        <ToastNotice variant="error">
          {locale === 'vi'
            ? 'Chưa lưu được hồ sơ hoặc đăng xuất. Dữ liệu vẫn còn trên trang; vui lòng thử lại.'
            : 'Could not save or sign out. Your form is preserved; please retry.'}
        </ToastNotice>
      )}
    </header>
  )
}
