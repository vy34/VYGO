import { useEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { AuthNavigationState } from '../model/authNavigation'
import '../styles/login-required.css'

export default function LoginRequiredNotice({ destination }: { destination: string }) {
  const { t } = useLocale()
  const navigate = useNavigate()
  const dialog = useRef<HTMLDialogElement>(null)
  const loginLink = useRef<HTMLAnchorElement>(null)
  const state: AuthNavigationState = { from: destination, reason: 'login-required' }
  const registration = destination.startsWith('/seller') ? '/register?role=Seller' : '/register?role=Buyer'

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    loginLink.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      element.close()
      document.body.style.overflow = previousOverflow
    }
  }, [])

  function dismiss() {
    void navigate('/suppliers', { replace: true })
  }

  function keepFocus(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return
    const controls = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return (
    <>
      <div className="page-message">
        <p>{t.loginRequiredTitle}</p>
      </div>
      <dialog
        ref={dialog}
        className="login-required-dialog"
        aria-labelledby="login-required-title"
        aria-describedby="login-required-description"
        onKeyDown={keepFocus}
        onCancel={(event) => {
          event.preventDefault()
          dismiss()
        }}
      >
        <button type="button" className="login-required-close" aria-label={t.closeLoginNotice} onClick={dismiss}>
          <OverviewIcon name="close" size={20} />
        </button>
        <span className="login-required-symbol" aria-hidden="true">
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="4" y="10" width="16" height="11" rx="2" />
            <path d="M8 10V6a4 4 0 0 1 8 0v4M12 14v3" />
          </svg>
        </span>
        <h2 id="login-required-title">{t.loginRequiredTitle}</h2>
        <p id="login-required-description">{t.loginRequiredDescription}</p>
        <div className="login-required-actions">
          <Link ref={loginLink} className="button" to="/login" replace state={state}>
            {t.signIn}
            <OverviewIcon name="arrow" size={18} />
          </Link>
          <Link className="login-required-register" to={registration} replace state={state}>
            {t.signUp}
          </Link>
        </div>
        <button type="button" className="login-required-browse" onClick={dismiss}>
          {t.continueBrowsing}
        </button>
      </dialog>
    </>
  )
}
