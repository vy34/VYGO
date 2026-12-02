import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { ApiError } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { authApi } from '../api/authApi'
import { useAuth } from '../providers/AuthProvider'
import AuthBrandStory from '../components/AuthBrandStory'
import '../styles/AuthPage.css'

export default function AccountLifecyclePage({ mode }: { mode: 'verify' | 'forgot' | 'reset' }) {
  const { locale, t, errorText } = useLocale()
  const vi = locale === 'vi'
  const { user, acceptSession, clearSession } = useAuth()
  const location = useLocation()
  const [link, setLink] = useState(() => new URLSearchParams(location.hash.slice(1)))
  const token = link.get('token') ?? ''
  const [enteredEmail, setEmail] = useState<string | undefined>(() => link.get('email') ?? undefined)
  const email = enteredEmail ?? (mode === 'verify' ? (user?.email ?? '') : '')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const title =
    mode === 'verify'
      ? vi
        ? 'Xác minh email'
        : 'Verify your email'
      : mode === 'forgot'
        ? vi
          ? 'Quên mật khẩu'
          : 'Forgot password'
        : vi
          ? 'Đặt lại mật khẩu'
          : 'Reset password'
  useEffect(() => {
    if (!location.hash) return
    const verificationLink = new URLSearchParams(location.hash.slice(1))
    setLink(verificationLink)
    setEmail(verificationLink.get('email') ?? undefined)
    setDone(false)
    setNotice('')
    setError('')
    window.history.replaceState(window.history.state, '', location.pathname + location.search)
  }, [location.hash, location.pathname, location.search])

  async function sendEmail() {
    setBusy(true)
    setError('')
    try {
      if (mode === 'forgot') await authApi.forgotPassword(email.trim())
      else await authApi.sendVerification(email.trim())
      setNotice(
        vi
          ? 'Nếu địa chỉ phù hợp với tài khoản, email hướng dẫn sẽ được gửi. Kiểm tra cả thư rác; liên kết có hiệu lực trong 1 giờ.'
          : 'If the address matches an eligible account, instructions will be emailed. Check your spam folder; the link expires in 1 hour.',
      )
    } catch (e) {
      showError(e)
    } finally {
      setBusy(false)
    }
  }
  function showError(e: unknown) {
    if (e instanceof ApiError && e.code === 'ACCOUNT_TOKEN_INVALID')
      setError(
        vi
          ? 'Liên kết không hợp lệ hoặc đã hết hạn. Hãy yêu cầu email mới.'
          : 'This link is invalid or expired. Request a new email.',
      )
    else if (e instanceof ApiError && Object.keys(e.errors).length)
      setError(Object.values(e.errors).flat().map(errorText).join(' '))
    else setError(e instanceof ApiError ? errorText(e.code) : t.connectionError)
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (mode === 'forgot' || (mode === 'verify' && !token)) {
      await sendEmail()
      return
    }
    setError('')
    setNotice('')
    if (!token) {
      setError(
        vi ? 'Thiếu liên kết đặt lại mật khẩu. Hãy yêu cầu email mới.' : 'Reset link is missing. Request a new email.',
      )
      return
    }
    if (mode === 'reset' && password !== confirmation) {
      setError(errorText('PASSWORD_MISMATCH'))
      return
    }
    setBusy(true)
    try {
      if (mode === 'verify') {
        await authApi.verifyEmail(email.trim(), token)
        if (user?.email.toLowerCase() === email.trim().toLowerCase()) acceptSession(await authApi.refresh())
      } else {
        await authApi.resetPassword(email.trim(), token, password)
        if (user?.email.toLowerCase() === email.trim().toLowerCase()) clearSession()
      }
      setPassword('')
      setConfirmation('')
      setDone(true)
      setNotice(
        mode === 'verify'
          ? vi
            ? 'Email đã được xác minh.'
            : 'Your email is verified.'
          : vi
            ? 'Đã đặt lại mật khẩu và đăng xuất tất cả phiên. Hãy đăng nhập bằng mật khẩu mới.'
            : 'Password reset. All sessions have been signed out. Sign in with your new password.',
      )
    } catch (e) {
      showError(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="auth-layout auth-layout-editorial">
      <AuthBrandStory />
      <section className="auth-panel auth-lifecycle" aria-labelledby="lifecycle-title">
        <header className="auth-form-heading">
          <h1 id="lifecycle-title">{title}</h1>
          <p className="auth-description">
            {mode === 'verify'
              ? vi
                ? 'Xác minh địa chỉ email của tài khoản VYGO.'
                : 'Verify the email address of your VYGO account.'
              : vi
                ? 'Bảo vệ tài khoản bằng liên kết gửi tới email đăng nhập.'
                : 'Secure your account using a link sent to your sign-in email.'}
          </p>
        </header>
        {notice && <ToastNotice>{notice}</ToastNotice>}
        {error && <ToastNotice variant="error">{error}</ToastNotice>}
        {!done && (
          <form
            onSubmit={(e) => {
              void submit(e)
            }}
          >
            <fieldset className="form-fields" disabled={busy}>
              <div className="form-field" data-field-size="standard">
                <label htmlFor="account-email">{t.email}</label>
                <input
                  id="account-email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={email}
                  readOnly={!!token}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              {mode === 'reset' && (
                <>
                  <div className="form-field" data-field-size="standard">
                    <label htmlFor="new-password">{t.password}</label>
                    <input
                      id="new-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={10}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      aria-describedby="reset-hint"
                    />
                  </div>
                  <p id="reset-hint">{t.passwordHint}</p>
                  <div className="form-field" data-field-size="standard">
                    <label htmlFor="confirm-password">{t.confirmPassword}</label>
                    <input
                      id="confirm-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={10}
                      maxLength={128}
                      value={confirmation}
                      onChange={(e) => setConfirmation(e.target.value)}
                    />
                  </div>
                </>
              )}
              <button className="button" type="submit">
                {busy
                  ? vi
                    ? 'Đang xử lý…'
                    : 'Please wait…'
                  : mode === 'reset'
                    ? title
                    : mode === 'verify' && token
                      ? title
                      : vi
                        ? 'Gửi email hướng dẫn'
                        : 'Send instructions'}
              </button>
            </fieldset>
          </form>
        )}
        <div className="auth-lifecycle-links">
          {mode === 'verify' && token && !done && (
            <Link to="/verify-email" reloadDocument>
              {vi ? 'Yêu cầu liên kết xác minh mới' : 'Request a new verification link'}
            </Link>
          )}
          {mode === 'reset' && <Link to="/forgot-password">{vi ? 'Yêu cầu liên kết mới' : 'Request a new link'}</Link>}
          <Link to={mode === 'verify' && user ? '/account' : '/login'}>
            {mode === 'verify' && user ? (vi ? 'Về tài khoản' : 'Back to account') : t.signIn}
          </Link>
        </div>
      </section>
    </div>
  )
}
