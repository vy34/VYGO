import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { authApi } from '../api/authApi'
import { useAuth } from '../providers/AuthProvider'
import AuthBrandStory from '../components/AuthBrandStory'
import '../styles/AuthPage.css'
import '../styles/PasswordResetPage.css'

export default function PasswordResetPage() {
  const { locale, t, errorText } = useLocale()
  const vi = locale === 'vi'
  const { user, clearSession } = useAuth()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [sent, setSent] = useState(false)
  const [resetToken, setResetToken] = useState('')
  const [expiresAt, setExpiresAt] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const remaining = Math.max(0, Math.ceil((expiresAt - now) / 1000))

  useEffect(() => {
    if (!sent || done || resetToken) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [sent, done, resetToken])

  function showError(e: unknown) {
    if (e instanceof ApiError && e.code === 'ACCOUNT_TOKEN_INVALID') {
      setError(
        resetToken
          ? vi
            ? 'Phiên đặt lại mật khẩu đã hết hạn. Vui lòng xác nhận mã mới.'
            : 'Your password reset session expired. Please verify a new code.'
          : vi
            ? 'Mã không đúng, đã hết hạn hoặc đã nhập sai quá 5 lần. Vui lòng yêu cầu mã mới.'
            : 'The code is incorrect, expired, or has reached 5 failed attempts. Request a new code.',
      )
      setResetToken('')
    } else if (e instanceof ApiError && Object.keys(e.errors).length)
      setError(Object.values(e.errors).flat().map(errorText).join(' '))
    else setError(e instanceof ApiError ? errorText(e.code) : t.connectionError)
  }

  async function sendCode() {
    if (busy || (sent && remaining > 0)) return
    setBusy(true)
    setError('')
    setNotice('')
    const requestedAt = Date.now()
    try {
      await authApi.forgotPassword(email.trim())
      setSent(true)
      setCode('')
      setNow(Date.now())
      setExpiresAt(requestedAt + 60_000)
      setNotice(
        vi
          ? 'Nếu email khớp với tài khoản, mã 6 số sẽ được gửi đến email đó. Kiểm tra cả thư rác. Mã có hiệu lực trong 1 phút.'
          : 'If the email matches an account, a 6-digit code will be sent. Check your spam folder. The code expires in 1 minute.',
      )
    } catch (e) {
      showError(e)
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!sent) {
      await sendCode()
      return
    }
    setError('')
    setNotice('')
    if (!resetToken) {
      if (remaining === 0) {
        setError(vi ? 'Mã đã hết hạn. Vui lòng gửi lại mã.' : 'The code has expired. Please resend the code.')
        return
      }
      setBusy(true)
      try {
        const result = await authApi.verifyResetCode(email.trim(), code)
        setResetToken(result.token)
        setCode('')
        setNotice(
          vi
            ? 'Email đã được xác nhận. Vui lòng đặt mật khẩu mới trong 5 phút.'
            : 'Email verified. Please set your new password within 5 minutes.',
        )
      } catch (e) {
        showError(e)
      } finally {
        setBusy(false)
      }
      return
    }
    if (password !== confirmation) {
      setError(errorText('PASSWORD_MISMATCH'))
      return
    }
    setBusy(true)
    try {
      await authApi.resetPassword(email.trim(), resetToken, password)
      if (user?.email.toLowerCase() === email.trim().toLowerCase()) clearSession()
      setDone(true)
      setCode('')
      setPassword('')
      setConfirmation('')
      setNotice(
        vi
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
    <div className="auth-layout auth-layout-editorial auth-reset-layout">
      <AuthBrandStory />
      <section className="auth-panel auth-lifecycle auth-reset-panel" aria-labelledby="reset-title">
        <header className="auth-form-heading">
          <h1 id="reset-title">
            {resetToken
              ? vi
                ? 'Đặt mật khẩu mới'
                : 'Set new password'
              : sent
                ? vi
                  ? 'Xác nhận mã'
                  : 'Verify code'
                : vi
                  ? 'Quên mật khẩu'
                  : 'Forgot password'}
          </h1>
          <p className="auth-description">
            {resetToken
              ? vi
                ? 'Tạo mật khẩu mới để đăng nhập vào tài khoản.'
                : 'Create a new password to sign in to your account.'
              : vi
                ? 'Nhận mã xác nhận qua email để đặt lại mật khẩu. Mã hết hiệu lực sau 1 phút.'
                : 'Receive an email code to reset your password. The code expires after 1 minute.'}
          </p>
        </header>
        {notice && <ToastNotice>{notice}</ToastNotice>}
        {error && <ToastNotice variant="error">{error}</ToastNotice>}
        {!done && (
          <form
            key={resetToken ? 'password' : sent ? 'code' : 'email'}
            onSubmit={(e) => {
              void submit(e)
            }}
          >
            <fieldset className="form-fields" disabled={busy}>
              <div className="form-field" data-field-size="standard">
                <label htmlFor="reset-email">{t.email}</label>
                <input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={email}
                  readOnly={sent}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              {sent && !resetToken && (
                <>
                  <div className="reset-code-group">
                    <div className="form-field" data-field-size="code">
                      <label htmlFor="reset-code">{vi ? 'Mã xác nhận' : 'Verification code'}</label>
                      <input
                        id="reset-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        required
                        pattern="[0-9]{6}"
                        maxLength={6}
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        aria-describedby="reset-code-hint"
                      />
                    </div>
                    <button
                      className="reset-text-button reset-resend"
                      type="button"
                      disabled={remaining > 0}
                      onClick={() => {
                        void sendCode()
                      }}
                    >
                      {vi ? 'Gửi lại mã' : 'Resend code'}
                    </button>
                    <p id="reset-code-hint">
                      {remaining > 0
                        ? vi
                          ? `Mã còn hiệu lực ${remaining} giây.`
                          : `Code expires in ${remaining} seconds.`
                        : vi
                          ? 'Mã đã hết hạn. Hãy gửi lại mã.'
                          : 'Code expired. Please resend the code.'}
                    </p>
                  </div>
                </>
              )}
              {resetToken && (
                <>
                  <div className="reset-password-group">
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
                  </div>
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
              <div className="reset-actions">
                <button className="button" type="submit" disabled={sent && !resetToken && remaining === 0}>
                  {busy
                    ? vi
                      ? 'Đang xử lý…'
                      : 'Please wait…'
                    : resetToken
                      ? vi
                        ? 'Đặt lại mật khẩu'
                        : 'Reset password'
                      : sent
                        ? vi
                          ? 'Xác nhận mã'
                          : 'Verify code'
                        : vi
                          ? 'Gửi mã xác nhận'
                          : 'Send code'}
                </button>
              </div>
            </fieldset>
          </form>
        )}
        <div className="auth-lifecycle-links">
          <Link to="/login">{t.signIn}</Link>
        </div>
      </section>
    </div>
  )
}
