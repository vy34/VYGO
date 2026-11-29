import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { salesApi } from '../../trade/api/salesApi'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../styles/seller-commission-attention.css'

export default function SellerCommissionAttention() {
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [data, setData] = useState<Awaited<ReturnType<typeof salesApi.list>> | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const compact = !error && !data?.totalCount
  useEffect(() => {
    const controller = new AbortController()
    void salesApi
      .list('Order', '', '', 1, controller.signal, undefined, undefined, undefined, 'Commission')
      .then((value) => {
        if (!controller.signal.aborted) {
          setData(value)
          setError(false)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [user?.id, attempt])
  return (
    <section
      className={`seller-commission-attention${compact ? ' workspace-work-notice' : ''}`}
      aria-label={vi ? 'Hoa hồng cần tất toán' : 'Commission awaiting settlement'}
    >
      <header className="sca-heading">
        {compact ? (
          <p className="workspace-work-notice-text" role="status">
            {!data
              ? vi
                ? 'Đang tải thông tin hoa hồng…'
                : 'Loading commission information…'
              : vi
                ? 'Không có đơn chờ tất toán hoa hồng.'
                : 'No orders awaiting commission settlement.'}
          </p>
        ) : (
          <div className="sca-heading-title">
            <h3>{vi ? 'Hoa hồng VYGO' : 'VYGO commission'}</h3>
            {!!data?.totalCount && (
              <span className="sca-count">
                {data.totalCount} {vi ? 'đơn chờ tất toán' : 'orders awaiting settlement'}
              </span>
            )}
          </div>
        )}
        <div className="sca-heading-actions">
          <button
            className="sca-refresh"
            type="button"
            disabled={!data && !error}
            aria-label={vi ? 'Tải lại hoa hồng' : 'Refresh commission'}
            title={vi ? 'Tải lại' : 'Refresh'}
            onClick={() => {
              setData(null)
              setError(false)
              setAttempt((value) => value + 1)
            }}
          >
            <OverviewIcon name="refresh" size={16} />
          </button>
          <Link className="sca-view-all" to="/seller/sales?work=Commission">
            {vi ? 'Xem hoa hồng' : 'View commission'}
          </Link>
        </div>
      </header>
      {error ? (
        <p role="alert">{vi ? 'Chưa tải được thông tin hoa hồng.' : 'Could not load commission information.'}</p>
      ) : data && data.totalCount > 0 ? (
        <ul className="sca-orders">
          {data.items.slice(0, 5).map((order) => (
            <li key={order.id}>
              <div className="sca-order">
                <span className="sca-order-icon" aria-hidden="true">
                  <OverviewIcon name="document" size={20} />
                </span>
                <div>
                  <Link to={`/seller/sales/${order.id}?tab=commission`}>{order.number}</Link>
                  <span className="sca-partner">{order.buyerName}</span>
                </div>
              </div>
              <span className="sca-status" data-state={order.workflowStatus}>
                {order.workflowStatus === 'AwaitingCommissionConfirmation'
                  ? vi
                    ? 'Chờ VYGO xác nhận'
                    : 'Awaiting VYGO confirmation'
                  : order.workflowStatus === 'AwaitingCommissionPolicy'
                    ? vi
                      ? 'Chờ chính sách hoa hồng'
                      : 'Awaiting commission policy'
                    : vi
                      ? 'Chưa thanh toán'
                      : 'Awaiting payment'}
              </span>
              <div className="sca-amount">
                <span>{vi ? 'Còn phải trả' : 'Outstanding'}</span>
                <strong>
                  {order.workflowStatus === 'AwaitingCommissionPolicy'
                    ? '—'
                    : new Intl.NumberFormat(locale, { style: 'currency', currency: order.currency }).format(
                        order.commissionOutstanding ?? 0,
                      )}
                </strong>
              </div>
              <Link className="sca-action" to={`/seller/sales/${order.id}?tab=commission`}>
                {order.workflowStatus === 'AwaitingCommissionPayment'
                  ? vi
                    ? 'Thanh toán'
                    : 'Pay commission'
                  : vi
                    ? 'Xem chi tiết'
                    : 'View details'}
                <OverviewIcon name="arrow" size={15} />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
