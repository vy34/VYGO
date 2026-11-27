import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { tradeApi, tradeError } from '../api/tradeApi'
import type { Membership } from '../api/tradeApi'
import '../styles/trade.css'

export default function MemberPanel({
  activation = false,
  presentation = 'default',
}: {
  activation?: boolean
  presentation?: 'default' | 'account'
}) {
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [data, setData] = useState<Membership | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const allowed = user?.roles.some((r) => r === 'Buyer' || r === 'Seller')
  useEffect(() => {
    if (!allowed) return
    const controller = new AbortController()
    setData(null)
    setError('')
    void tradeApi
      .membership(controller.signal)
      .then(setData)
      .catch((e) => {
        if (!controller.signal.aborted) setError(tradeError(e, vi))
      })
    return () => controller.abort()
  }, [user?.id, allowed, attempt, vi])
  if (!allowed)
    return (
      <p>
        <Link to="/register">{vi ? 'Tạo tài khoản để dùng thử Member' : 'Create an account to try Member'}</Link>
      </p>
    )
  async function activate() {
    setBusy(true)
    setError('')
    try {
      setData(await tradeApi.activate())
      setConfirmed(false)
    } catch (e) {
      setError(tradeError(e, vi))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section
      className={`trade-member${presentation === 'account' ? ' trade-member-account' : ''}`}
      aria-label={vi ? 'Gói hiện tại' : 'Current plan'}
    >
      {data ? (
        <>
          {presentation === 'account' ? (
            <>
              <div className="ss-account-plan-name">
                <strong>{data.demo ? 'Member' : 'Free'}</strong>
                {data.demo && <span className="ss-account-demo">DEMO</span>}
              </div>
              {data.validUntil && (
                <dl className="ss-account-plan-expiry">
                  <div>
                    <dt>{vi ? 'Ngày hết hạn' : 'Valid until'}</dt>
                    <dd>
                      <time dateTime={data.validUntil}>{new Date(data.validUntil).toLocaleDateString(locale)}</time>
                    </dd>
                  </div>
                </dl>
              )}
            </>
          ) : (
            <p>
              <strong>{data.demo ? 'Member · DEMO' : 'Free'}</strong>
              {data.validUntil && ` · ${vi ? 'Đến' : 'Until'} ${new Date(data.validUntil).toLocaleDateString(locale)}`}
            </p>
          )}
          {user?.roles.includes('Buyer') && (
            <p>
              {vi ? 'RFQ đã gửi' : 'RFQs sent'}:{' '}
              <strong>
                {data.rfqUsed}/{data.rfqLimit}
              </strong>{' '}
              · {data.period} (UTC) · {vi ? 'Tối đa' : 'Up to'} {data.matchingLimit} {vi ? 'gợi ý phù hợp' : 'matches'}
            </p>
          )}
          {activation && !data.demo && (
            <>
              <label className="trade-consent">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                {vi
                  ? 'Tôi muốn dùng thử Member mô phỏng 30 ngày, không thu phí.'
                  : 'I want to try demo Member for 30 days, free of charge.'}
              </label>
              <button
                type="button"
                className="button"
                disabled={!confirmed || busy}
                onClick={() => {
                  void activate()
                }}
              >
                {busy
                  ? vi
                    ? 'Đang kích hoạt…'
                    : 'Activating…'
                  : vi
                    ? 'Kích hoạt Member mô phỏng'
                    : 'Activate demo Member'}
              </button>
            </>
          )}
          {!activation && !data.demo && presentation !== 'account' && (
            <Link to="/plans">{vi ? 'Xem quyền lợi Member mô phỏng' : 'Explore demo Member'}</Link>
          )}
        </>
      ) : (
        !error && <p role="status">{vi ? 'Đang tải gói tài khoản…' : 'Loading your plan…'}</p>
      )}
      {error && (
        <ToastNotice variant="error">
          <p>{error}</p>
          <button type="button" onClick={() => setAttempt((a) => a + 1)}>
            {vi ? 'Tải lại' : 'Reload'}
          </button>
        </ToastNotice>
      )}
    </section>
  )
}
