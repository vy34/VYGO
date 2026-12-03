import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { memberRequired } from '../../trade/api/memberToolsApi'
import { sourcingApi, sourcingError, type SellerSourcingPage } from '../../trade/api/sourcingApi'
import { unitLabel } from '../../trade/model/salesDraft'
import { tradeWorkspaceLabels } from '../i18n/workspaceMessages'
import '../styles/work-queue.css'

const opportunitiesPath = '/seller/opportunities'
const previewLimit = 3

type Preview = { status: 'ready'; data: SellerSourcingPage } | { status: 'error'; error: unknown }

export default function SellerSourcingPreview() {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [preview, setPreview] = useState<Preview>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void sourcingApi
      .opportunities(1, null, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setPreview({ status: 'ready', data })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setPreview({ status: 'error', error })
      })
    return () => controller.abort()
  }, [attempt])

  const data = preview?.status === 'ready' ? preview.data : undefined
  const items = data?.items.slice(0, previewLimit) ?? []
  const locked = preview?.status === 'error' && memberRequired(preview.error)
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 })

  return (
    <section className="work-queue seller-sourcing-preview" aria-labelledby="seller-sourcing-preview-heading">
      <header className="work-queue-header">
        <h2 id="seller-sourcing-preview-heading" className="work-queue-title">
          <OverviewIcon name="request" size={16} />
          {tradeWorkspaceLabels.sellerOpportunities[locale]}
        </h2>
        <Link className="work-queue-all" to={opportunitiesPath}>
          {vi ? 'Xem tất cả nhu cầu' : 'View all requests'}
          <OverviewIcon name="arrow" size={14} />
        </Link>
      </header>

      {!preview ? (
        <p className="work-queue-empty" role="status">
          {vi ? 'Đang tải nhu cầu…' : 'Loading requests…'}
        </p>
      ) : locked ? (
        <p className="work-queue-empty" role="status">
          {vi
            ? 'Gói Member cho phép xem và gửi đề xuất cho nhu cầu phù hợp.'
            : 'Member access lets you view matching requests and send proposals.'}
        </p>
      ) : preview.status === 'error' ? (
        <p className="work-queue-error" role="alert">
          {sourcingError(preview.error, vi)}
          <button
            type="button"
            onClick={() => {
              setPreview(undefined)
              setAttempt((value) => value + 1)
            }}
          >
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </p>
      ) : items.length ? (
        <>
          <div className="work-queue-columns" aria-hidden="true">
            <span>{vi ? 'Tình trạng' : 'Status'}</span>
            <span>{vi ? 'Mặt hàng' : 'Product'}</span>
            <span>{vi ? 'Nơi giao' : 'Destination'}</span>
            <span>{vi ? 'Số lượng' : 'Quantity'}</span>
          </div>
          <ul className="work-queue-list">
            {items.map(({ request, proposalSent }) => (
              <li key={request.id} data-tone={proposalSent ? undefined : 'Pending'}>
                <Link
                  to={`${opportunitiesPath}?request=${encodeURIComponent(request.id)}`}
                  data-who={`${request.productName} · ${request.destination}`}
                >
                  <span className="work-queue-state">
                    {proposalSent ? (vi ? 'Đã gửi đề xuất' : 'Proposal sent') : vi ? 'Đang mở' : 'Open'}
                  </span>
                  <strong className="work-queue-order">{request.productName}</strong>
                  <span className="work-queue-partner">{request.destination}</span>
                  <span className="work-queue-amount">
                    {number.format(request.quantity)} {unitLabel(request.unit, vi)}
                  </span>
                  <OverviewIcon name="arrow" size={15} />
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="work-queue-empty" role="status">
          {preview.data.hasPublishedProfile
            ? vi
              ? 'Chưa có nhu cầu đang mở phù hợp với ngành hàng của bạn.'
              : 'No open requests match your categories yet.'
            : vi
              ? 'Công khai gian hàng để xem nhu cầu phù hợp.'
              : 'Publish your storefront to see matching requests.'}
        </p>
      )}
    </section>
  )
}
