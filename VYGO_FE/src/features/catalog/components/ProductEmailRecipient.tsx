import { useEffect, useId, useRef, useState } from 'react'
import { ApiError, request } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import '../styles/product-email-recipient.css'

type Settings = { recipient: string | null; pendingRecipient: string | null; verificationExpiresAt: string | null }
export default function ProductEmailRecipient() {
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const id = useId()
  const emailInput = useRef<HTMLInputElement>(null)
  const [data, setData] = useState<Settings | null>(null)
  const [editing, setEditing] = useState(false)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void request<Settings>('/api/v1/product-emails', { signal: controller.signal })
      .then((value) => {
        if (controller.signal.aborted) return
        setData(value)
        setEmail(value.pendingRecipient ?? value.recipient ?? user?.email ?? '')
        setEditing(!!value.pendingRecipient)
        setError('')
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(vi ? 'Chưa tải được email nhận bản tin.' : 'Could not load your newsletter email.')
      })
    return () => controller.abort()
  }, [user?.id, user?.email, vi, retry])
  function message(e: unknown) {
    const messages: Record<string, [string, string]> = {
      EMAIL_INVALID: ['Nhập địa chỉ email hợp lệ.', 'Enter a valid email address.'],
      NEWSLETTER_EMAIL_UNCHANGED: ['Đây là email đang nhận bản tin.', 'This is already your newsletter email.'],
      NEWSLETTER_CODE_COOLDOWN: [
        'Vui lòng đợi 1 phút trước khi gửi lại mã.',
        'Please wait one minute before requesting another code.',
      ],
      NEWSLETTER_CODE_RATE_LIMIT: [
        'Đã gửi mã quá nhiều lần. Vui lòng thử lại sau 1 giờ.',
        'Too many code requests. Please try again in one hour.',
      ],
      NEWSLETTER_CODE_EXPIRED: [
        'Mã đã hết hạn hoặc vượt số lần thử. Hãy gửi lại mã.',
        'The code has expired or reached the attempt limit. Request a new code.',
      ],
      NEWSLETTER_CODE_INVALID: ['Mã xác minh chưa đúng.', 'The verification code is incorrect.'],
      EMAIL_DELIVERY_UNAVAILABLE: [
        'Chưa gửi được mã xác minh. Vui lòng thử lại.',
        'Could not send the verification code. Please try again.',
      ],
      EMAIL_TEST_RECIPIENT_RESTRICTED: [
        'Dịch vụ email đang ở chế độ thử nghiệm nên chưa gửi được tới địa chỉ này. Vui lòng liên hệ quản trị viên.',
        'The email service is in test mode and cannot send to this address. Please contact an administrator.',
      ],
      EMAIL_SENDER_NOT_VERIFIED: [
        'Địa chỉ gửi email của hệ thống chưa được xác minh. Vui lòng liên hệ quản trị viên.',
        'The system sender address is not verified. Please contact an administrator.',
      ],
      EMAIL_PROVIDER_NOT_CONFIGURED: [
        'Dịch vụ gửi email chưa được cấu hình. Vui lòng liên hệ quản trị viên.',
        'The email service is not configured. Please contact an administrator.',
      ],
      EMAIL_PROVIDER_AUTH_FAILED: [
        'Cấu hình dịch vụ gửi email chưa hợp lệ. Vui lòng liên hệ quản trị viên.',
        'The email service configuration is invalid. Please contact an administrator.',
      ],
      EMAIL_PROVIDER_RATE_LIMITED: [
        'Dịch vụ email đang bận. Vui lòng thử lại sau.',
        'The email service is busy. Please try again later.',
      ],
    }
    return e instanceof ApiError && messages[e.code]
      ? messages[e.code][vi ? 0 : 1]
      : vi
        ? 'Chưa lưu được thay đổi. Vui lòng thử lại.'
        : 'Could not save the change. Please try again.'
  }
  async function run(action: 'send' | 'confirm' | 'cancel') {
    if (busy) return
    if (action === 'send' && (!email.trim() || !emailInput.current?.checkValidity())) {
      setError(vi ? 'Nhập địa chỉ email hợp lệ.' : 'Enter a valid email address.')
      emailInput.current?.focus()
      return
    }
    if (action === 'confirm' && !/^[0-9]{6}$/.test(code)) {
      setError(vi ? 'Nhập đủ 6 số của mã xác minh.' : 'Enter the six-digit verification code.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await request<Settings>(
        `/api/v1/product-emails/recipient${action === 'confirm' ? '/confirm' : ''}`,
        {
          method: action === 'cancel' ? 'DELETE' : 'POST',
          body: action === 'send' ? { email: email.trim(), locale } : action === 'confirm' ? { code } : undefined,
        },
      )
      setData(result)
      setCode('')
      setEditing(!!result.pendingRecipient)
      setEmail(result.pendingRecipient ?? result.recipient ?? user?.email ?? '')
      setNotice(
        action === 'send'
          ? vi
            ? 'Đã gửi mã xác minh tới email mới. Mã có hiệu lực trong 15 phút.'
            : 'A code was sent to your new email. It expires in 15 minutes.'
          : action === 'confirm'
            ? vi
              ? 'Đã đổi email nhận bản tin.'
              : 'Newsletter email updated.'
            : vi
              ? 'Đã hủy đổi email. Bản tin sẽ tiếp tục gửi tới địa chỉ hiện tại nếu bạn đã đăng ký nhận.'
              : 'Email change cancelled. Updates will resume at your current address if you are subscribed.',
      )
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="product-email-recipient">
      <div className="per-current">
        <span>{vi ? 'Email nhận bản tin' : 'Newsletter email'}</span>
        <strong>{data?.recipient ?? user?.email}</strong>
        {!editing && (
          <button
            type="button"
            disabled={!data || busy}
            onClick={() => {
              setEditing(true)
              setError('')
              setNotice('')
            }}
          >
            {vi ? 'Đổi email' : 'Change email'}
          </button>
        )}
      </div>
      {editing && (
        <div className="per-editor">
          <label htmlFor={`${id}-email`} data-field-size="text">
            <span>{vi ? 'Email mới' : 'New email'}</span>
            <input
              ref={emailInput}
              id={`${id}-email`}
              type="email"
              autoComplete="email"
              maxLength={254}
              value={email}
              disabled={busy}
              onChange={(event) => setEmail(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void run('send')
                }
              }}
            />
          </label>
          <div className="per-actions">
            <button type="button" disabled={busy} onClick={() => void run('send')}>
              {data?.pendingRecipient
                ? vi
                  ? 'Gửi lại mã'
                  : 'Send new code'
                : vi
                  ? 'Gửi mã xác minh'
                  : 'Send verification code'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (data?.pendingRecipient) void run('cancel')
                else {
                  setEditing(false)
                  setEmail(data?.recipient ?? user?.email ?? '')
                  setError('')
                }
              }}
            >
              {vi ? 'Hủy đổi' : 'Cancel change'}
            </button>
          </div>
          {data?.pendingRecipient && (
            <>
              <p>
                {vi ? 'Đang chờ xác minh: ' : 'Awaiting verification: '}
                <strong>{data.pendingRecipient}</strong>.{' '}
                {vi
                  ? 'Bản tin đang tạm dừng cho tới khi xác minh xong. Hủy đổi để tiếp tục dùng địa chỉ hiện tại.'
                  : 'Newsletters are paused until verification. Cancel to keep your current address.'}
              </p>
              <label htmlFor={`${id}-code`} data-field-size="short">
                <span>{vi ? 'Mã xác minh' : 'Verification code'}</span>
                <input
                  id={`${id}-code`}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  disabled={busy}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void run('confirm')
                    }
                  }}
                />
              </label>
              <div className="per-actions">
                <button
                  type="button"
                  data-tone="primary"
                  disabled={busy || code.length !== 6}
                  onClick={() => void run('confirm')}
                >
                  {vi ? 'Xác minh & lưu email' : 'Verify & save email'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {notice && (
        <p className="per-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="per-error" role="alert">
          {error}{' '}
          {!data && (
            <button type="button" onClick={() => setRetry((value) => value + 1)}>
              {vi ? 'Tải lại' : 'Retry'}
            </button>
          )}
        </p>
      )}
    </div>
  )
}
