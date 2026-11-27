import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useEffect, useState } from 'react'
import { ApiError } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { l3Api, l3Error } from '../api/l3Api'
import type { L3MfaStatus } from '../api/l3Api'

export default function L3MfaPanel({ onStatus }: { onStatus: (status: L3MfaStatus) => void }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [status, setStatus] = useState<L3MfaStatus | null>(null)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [recovery, setRecovery] = useState(false)
  const [key, setKey] = useState('')
  const [codes, setCodes] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    void l3Api
      .mfa()
      .then((value) => {
        if (active) {
          setStatus(value)
          onStatus(value)
        }
      })
      .catch((e) => {
        if (active) setError(l3Error(e instanceof ApiError ? e.code : '', vi))
      })
    return () => {
      active = false
    }
  }, [onStatus, attempt, vi])
  async function submit(action: string) {
    setBusy(true)
    setError('')
    setCodes([])
    try {
      if (action === 'setup') setKey((await l3Api.setup(password)).key)
      else if (action === 'rotate') {
        setKey((await l3Api.rotate(password, code, recovery)).key)
        setRecovery(false)
        setCode('')
      } else {
        setCodes(await l3Api.verify(action, password, code, recovery))
        setKey('')
        setCode('')
      }
      setAttempt((v) => v + 1)
    } catch (e) {
      setError(l3Error(e instanceof ApiError ? e.code : '', vi))
    } finally {
      setBusy(false)
      setPassword('')
    }
  }
  return (
    <section className="l3-mfa" aria-labelledby="l3-security-title">
      <header className="l3-mfa-heading">
        <h3 id="l3-security-title">
          <OverviewIcon name="shield" size={18} />
          {vi ? 'Bảo mật thẩm định L3' : 'L3 review security'}
        </h3>
        {status && (
          <div className="l3-mfa-status" role="status">
            <span>
              {vi ? 'Thẩm định' : 'Reviewer'}:{' '}
              {status.reviewer ? (vi ? 'Có' : 'Yes') : vi ? 'Chưa cấp' : 'Not assigned'}
            </span>
            <span>
              {vi ? 'Phê duyệt' : 'Approver'}:{' '}
              {status.approver ? (vi ? 'Có' : 'Yes') : vi ? 'Chưa cấp' : 'Not assigned'}
            </span>
            <span className="l3-mfa-session" data-verified={status.recent}>
              {status.recent
                ? vi
                  ? 'Đã xác thực gần đây'
                  : 'Recently verified'
                : vi
                  ? 'Cần xác thực'
                  : 'Verification required'}
            </span>
          </div>
        )}
      </header>
      <div className="l3-mfa-settings">
        {(!status || status.reviewer || status.approver) && (
          <form
            data-auth-step={key ? 'enable' : status?.enabled ? 'verify' : 'setup'}
            onSubmit={(e) => {
              e.preventDefault()
              void submit(status?.enabled ? 'verify' : key ? 'enable' : 'setup')
            }}
          >
            <label data-field-size="standard">
              {vi ? 'Mật khẩu hiện tại' : 'Current password'}
              <input
                type="password"
                autoComplete="current-password"
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={busy}
              />
            </label>
            {key && (
              <div role="status">
                <p>
                  {vi
                    ? 'Thêm khóa này vào ứng dụng Authenticator, rồi nhập mã 6 số để hoàn tất. Không chia sẻ khóa.'
                    : 'Add this key to your authenticator app, then enter its 6-digit code. Do not share the key.'}
                </p>
                <code className="l3-secret">{key}</code>
              </div>
            )}
            {(status?.enabled || key) && (
              <>
                <label data-field-size="code">
                  {recovery ? (vi ? 'Mã khôi phục' : 'Recovery code') : vi ? 'Mã Authenticator' : 'Authenticator code'}
                  <input
                    autoComplete="one-time-code"
                    maxLength={100}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    required
                    disabled={busy}
                  />
                </label>
                {status?.enabled && (
                  <label className="l3-check">
                    <input
                      type="checkbox"
                      checked={recovery}
                      onChange={(e) => {
                        setRecovery(e.target.checked)
                        setCode('')
                      }}
                      disabled={busy}
                    />
                    {vi ? 'Dùng mã khôi phục một lần' : 'Use a one-time recovery code'}
                  </label>
                )}
              </>
            )}
            <div className="l3-actions">
              <button type="submit" disabled={busy || !status}>
                {busy
                  ? vi
                    ? 'Đang xử lý…'
                    : 'Working…'
                  : status?.enabled
                    ? vi
                      ? 'Xác thực phiên này'
                      : 'Verify this session'
                    : key
                      ? vi
                        ? 'Bật xác thực bảo mật'
                        : 'Enable security verification'
                      : vi
                        ? 'Thiết lập Authenticator'
                        : 'Set up authenticator'}
              </button>
              {status?.enabled && (
                <button
                  type="button"
                  disabled={busy || !password || !code}
                  onClick={() => {
                    void submit('recovery-codes')
                  }}
                >
                  {vi ? 'Tạo lại mã khôi phục' : 'Regenerate recovery codes'}
                </button>
              )}
            </div>
            {status?.enabled && (
              <p>
                <button
                  type="button"
                  disabled={busy || !password || !code}
                  onClick={() => {
                    if (
                      window.confirm(
                        vi
                          ? 'Đổi khóa Authenticator sẽ đăng xuất các phiên khác. Bạn cần hoàn tất thiết lập khóa mới để tiếp tục thẩm định.'
                          : 'Changing the authenticator key signs out other sessions. You must finish setting up the new key before reviewing applications.',
                      )
                    )
                      void submit('rotate')
                  }}
                >
                  {vi ? 'Đổi / khôi phục ứng dụng Authenticator' : 'Change / recover authenticator app'}
                </button>
              </p>
            )}
          </form>
        )}
      </div>
      {codes.length > 0 && (
        <div role="status">
          <p>
            {vi
              ? 'Lưu các mã này ở nơi an toàn. Mỗi mã dùng một lần; các mã khôi phục cũ đã hết hiệu lực.'
              : 'Store these codes securely. Each works once; previous recovery codes are now invalid.'}
          </p>
          <pre className="l3-secret">{codes.join('\n')}</pre>
          <button onClick={() => setCodes([])}>{vi ? 'Đã lưu, ẩn mã' : 'Saved, hide codes'}</button>
        </div>
      )}
      {error && (
        <ToastNotice variant="error">
          {error}{' '}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError('')
              setAttempt((v) => v + 1)
            }}
          >
            {vi ? 'Tải lại trạng thái' : 'Refresh status'}
          </button>
        </ToastNotice>
      )}
    </section>
  )
}
