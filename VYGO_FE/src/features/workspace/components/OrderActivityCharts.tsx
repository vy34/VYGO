import { useEffect, useState } from 'react'
import { workspaceApi } from '../api/workspaceApi'
import type { OrderActivity } from '../api/workspaceApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../styles/buyer-order-charts.css'

export default function OrderActivityCharts({ workspace }: { workspace: 'buyer' | 'seller' }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const { user } = useAuth()
  const [months, setMonths] = useState(6)
  const [data, setData] = useState<OrderActivity | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void workspaceApi
      .orderActivity(workspace, months, controller.signal)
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
  }, [months, user?.id, attempt, workspace])
  const labels: Record<string, string> = {
    AwaitingConfirmation: vi ? 'Chờ xác nhận' : 'Awaiting confirmation',
    InProgress: vi ? 'Đang thực hiện' : 'In progress',
    Completed: vi ? 'Đã hoàn thành giao dịch' : 'Trade completed',
    Cancelled: vi ? 'Đã hủy / Từ chối' : 'Cancelled / Declined',
  }
  const highest = Math.max(1, ...(data?.months.map((row) => row.count) ?? []))
  const number = (value: number) => new Intl.NumberFormat(locale).format(value)
  return (
    <section className="buyer-order-charts" aria-label={vi ? 'Biểu đồ giao dịch' : 'Order charts'}>
      <header>
        <div>
          <h2>
            {workspace === 'seller' && <OverviewIcon name="list" size={19} />}
            {workspace === 'seller'
              ? vi
                ? 'Giao dịch bán hàng'
                : 'Sales order activity'
              : vi
                ? 'Giao dịch của bạn'
                : 'Your order activity'}
          </h2>
        </div>
        <div className="buyer-chart-controls">
          <label>
            {vi ? 'Thời gian' : 'Period'}{' '}
            <select
              value={months}
              onChange={(event) => {
                setMonths(Number(event.target.value))
                setData(null)
                setError(false)
              }}
            >
              {[3, 6, 12].map((value) => (
                <option key={value} value={value}>
                  {value} {vi ? 'tháng gần nhất' : 'recent months'}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>
      {error ? (
        <p role="alert">
          {vi ? 'Chưa tải được biểu đồ.' : 'Could not load charts.'}{' '}
          <button
            type="button"
            onClick={() => {
              setError(false)
              setAttempt((value) => value + 1)
            }}
          >
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </p>
      ) : !data ? (
        <p role="status">{vi ? 'Đang tải biểu đồ…' : 'Loading charts…'}</p>
      ) : workspace === 'seller' && data.total === 0 ? (
        <p className="seller-chart-empty">
          <OverviewIcon name="info" size={19} />
          {vi ? 'Chưa có đơn hàng trong khoảng thời gian này.' : 'No orders in this period yet.'}
        </p>
      ) : (
        <>
          <div className="buyer-chart-grid">
            <article>
              <h3>
                {vi ? 'Đơn hàng theo tháng' : 'Orders by month'}{' '}
                <span>
                  {number(data.total)} {vi ? 'đơn' : 'orders'}
                </span>
              </h3>
              <div
                className="buyer-month-chart"
                role="img"
                tabIndex={workspace === 'seller' && months === 12 ? 0 : undefined}
                aria-label={data.months.map((row) => `${row.month}: ${row.count} ${vi ? 'đơn' : 'orders'}`).join('; ')}
              >
                {data.months.map((row) => (
                  <div key={row.month} className="buyer-month-column">
                    <div className="buyer-month-track">
                      <span className="buyer-month-bar" style={{ height: `${(row.count / highest) * 100}%` }}>
                        <strong>{number(row.count)}</strong>
                      </span>
                    </div>
                    <span className="buyer-month-label">
                      {row.month.slice(5)}/{row.month.slice(2, 4)}
                    </span>
                  </div>
                ))}
              </div>
            </article>
            <article>
              <h3>{vi ? 'Trạng thái đơn trong kỳ' : 'Order status in the period'}</h3>
              <div className="buyer-status-chart">
                {data.statuses.map((row) => (
                  <div className="buyer-status-row" key={row.status}>
                    <div>
                      <span>{labels[row.status] ?? row.status}</span>
                      <strong>
                        {number(row.count)}{' '}
                        <small>({data.total ? Math.round((row.count / data.total) * 100) : 0}%)</small>
                      </strong>
                    </div>
                    <div
                      className="buyer-status-track"
                      role="meter"
                      aria-label={labels[row.status] ?? row.status}
                      aria-valuenow={row.count}
                      aria-valuemin={0}
                      aria-valuemax={Math.max(1, data.total)}
                    >
                      <span
                        data-status={row.status}
                        style={{ width: `${data.total ? (row.count / data.total) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </div>
          {data.total === 0 && (
            <p className="buyer-chart-empty">
              {vi ? 'Chưa có đơn hàng trong khoảng thời gian này.' : 'No orders in this period yet.'}
            </p>
          )}
        </>
      )}
    </section>
  )
}
