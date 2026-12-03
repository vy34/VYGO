import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { memberRequired, memberToolsApi, type SellerFollowUps } from '../../trade/api/memberToolsApi'
import { tradeError } from '../../trade/api/tradeApi'
import { shipmentResponseDeadlineLabel } from '../../trade/model/shipmentDeadline'
import '../styles/work-queue.css'

export default function SellerFollowUps() {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [attempt, setAttempt] = useState(0)
  const [response, setResponse] = useState<{ attempt: number; data?: SellerFollowUps; error?: unknown }>()
  const current = response?.attempt === attempt ? response : undefined
  const data = current?.data
  const error = current?.error ? tradeError(current.error, vi) : ''

  useEffect(() => {
    const controller = new AbortController()
    void memberToolsApi
      .followUps(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setResponse({ attempt, data: result })
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setResponse({ attempt, error: failure })
      })
    return () => controller.abort()
  }, [attempt])

  if (!response || memberRequired(current?.error)) return null

  const refresh = () => setAttempt((value) => value + 1)
  const groups = [
    {
      items: data?.requests ?? [],
      path: '/seller/requests',
      state: vi ? 'Chờ báo giá' : 'Awaiting quote',
      tone: 'Pending',
    },
    {
      items: data?.quotations ?? [],
      path: '/seller/sales',
      state: vi ? 'Báo giá sắp hết hạn' : 'Quote expiring soon',
      tone: 'Upcoming',
    },
  ]

  return (
    <section className="work-queue quotation-follow-ups" aria-labelledby="seller-follow-ups-heading">
      <header className="work-queue-header">
        <h2 id="seller-follow-ups-heading" className="work-queue-title">
          <OverviewIcon name="document" size={16} />
          {vi ? 'Theo dõi báo giá' : 'Quotation follow-up'}
        </h2>
      </header>
      {error && (
        <p className="work-queue-error" role="alert">
          {error}
          <button type="button" onClick={refresh}>
            {vi ? 'Thử lại' : 'Try again'}
          </button>
        </p>
      )}
      {!data && !error ? (
        <p className="work-queue-empty" role="status">
          {vi ? 'Đang tải danh sách…' : 'Loading follow-ups…'}
        </p>
      ) : groups.some(({ items }) => items.length > 0) ? (
        <>
          <div className="work-queue-columns" aria-hidden="true">
            <span>{vi ? 'Tình trạng' : 'Status'}</span>
            <span>{vi ? 'Chứng từ' : 'Document'}</span>
            <span>{vi ? 'Người mua' : 'Buyer'}</span>
            <span>{vi ? 'Hạn xử lý' : 'Deadline'}</span>
          </div>
          <ul className="work-queue-list">
            {groups.flatMap(({ items, path, state, tone }) =>
              items.map((item) => {
                const title = item.subject || item.number || (vi ? 'Mở chứng từ' : 'Open document')
                const number = item.subject ? item.number : ''
                const href = `${path}/${item.id}`
                return (
                  <li key={href} data-tone={tone}>
                    <Link to={href} data-who={[title, item.buyerName, number].filter(Boolean).join(' · ')}>
                      <span className="work-queue-state">{state}</span>
                      <strong className="work-queue-order">{title}</strong>
                      <span className="work-queue-partner">
                        {item.buyerName}
                        {number && <span>{item.buyerName ? ` · ${number}` : number}</span>}
                      </span>
                      <span className="work-queue-amount">
                        {item.dueAt ? (
                          <time dateTime={item.dueAt}>{shipmentResponseDeadlineLabel(item.dueAt, vi)}</time>
                        ) : vi ? (
                          'Không đặt hạn'
                        ) : (
                          'No deadline'
                        )}
                      </span>
                      <OverviewIcon name="arrow" size={15} />
                    </Link>
                  </li>
                )
              }),
            )}
          </ul>
        </>
      ) : data ? (
        <p className="work-queue-empty" role="status">
          <OverviewIcon name="check" size={16} />
          {vi
            ? 'Chưa có yêu cầu chờ báo giá hay báo giá sắp hết hạn.'
            : 'No requests awaiting a quote or quotations expiring soon.'}
        </p>
      ) : null}
    </section>
  )
}
