import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { authApi } from '../api/authApi'
import type { AccountSession } from '../api/authApi'
import { useAuth } from '../providers/AuthProvider'
import '../styles/AccountSecurity.css'

export default function AccountSecurity() {
  const { locale, t } = useLocale()
  const vi = locale === 'vi'
  const { user, clearSession } = useAuth()
  const [sessions, setSessions] = useState<AccountSession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    void authApi
      .sessions()
      .then((value) => {
        if (active) setSessions(value)
      })
      .catch(() => {
        if (active) setError(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [attempt])
  async function revoke(id?: string) {
    setBusy(true)
    setError(false)
    try {
      await authApi.revokeSession(id)
      if (!id || sessions.find((s) => s.id === id)?.isCurrent) clearSession()
      else {
        setLoading(true)
        setAttempt((value) => value + 1)
      }
      setConfirm(null)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="ss-account-card account-security" aria-labelledby="account-security-title">
      <h2 id="account-security-title">{vi ? 'Bảo mật & phiên đăng nhập' : 'Security & sign-in sessions'}</h2>
      <p>
        {user?.emailConfirmed ? (
          vi ? (
            'Email đã xác minh'
          ) : (
            'Email verified'
          )
        ) : (
          <Link to="/verify-email">{vi ? 'Xác minh email' : 'Verify email'}</Link>
        )}
      </p>
      <p>
        <Link to="/forgot-password">{vi ? 'Đặt lại mật khẩu qua email' : 'Reset password by email'}</Link>
      </p>
      {loading && <p role="status">{t.checking}</p>}
      {error && (
        <ToastNotice variant="error">
          {t.connectionError}{' '}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setLoading(true)
              setError(false)
              setAttempt((value) => value + 1)
            }}
          >
            {t.retry}
          </button>
        </ToastNotice>
      )}
      <ul>
        {sessions.map((session) => (
          <li key={session.id}>
            <p>
              {session.isCurrent ? (vi ? 'Phiên hiện tại' : 'Current session') : vi ? 'Phiên khác' : 'Other session'} ·{' '}
              {vi ? 'Đăng nhập' : 'Signed in'}: {new Date(session.createdAt).toLocaleString(locale)}
            </p>
            <p>
              {vi ? 'Hết hạn' : 'Expires'}: {new Date(session.expiresAt).toLocaleString(locale)}
            </p>
            <button type="button" disabled={busy} onClick={() => setConfirm(session.id)}>
              {vi ? 'Đăng xuất phiên này' : 'Sign out this session'}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" disabled={busy || loading || !sessions.length} onClick={() => setConfirm('all')}>
        {vi ? 'Đăng xuất tất cả phiên' : 'Sign out all sessions'}
      </button>
      {confirm && (
        <div role="group" aria-label={vi ? 'Xác nhận đăng xuất' : 'Confirm sign out'}>
          <p>{vi ? 'Bạn muốn đăng xuất phiên đã chọn?' : 'Sign out the selected session(s)?'}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void revoke(confirm === 'all' ? undefined : confirm)
            }}
          >
            {vi ? 'Xác nhận' : 'Confirm'}
          </button>{' '}
          <button type="button" disabled={busy} onClick={() => setConfirm(null)}>
            {vi ? 'Hủy' : 'Cancel'}
          </button>
        </div>
      )}
    </section>
  )
}
