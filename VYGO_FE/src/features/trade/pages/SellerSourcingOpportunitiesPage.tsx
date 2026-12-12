import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { tradeWorkspaceLabels } from '../../workspace/i18n/workspaceMessages'
import { memberRequired } from '../api/memberToolsApi'
import { sourcingApi, sourcingError, type SellerSourcingPage, type SourcingOpportunity } from '../api/sourcingApi'
import SalesActionDialog from '../components/SalesActionDialog'
import SourcingRequestFacts from '../components/SourcingRequestFacts'
import SourcingPagination from '../components/SourcingPagination'
import { unitLabel } from '../model/salesDraft'
import '../styles/sales.css'
import '../styles/sourcing.css'

function OpportunityStatus({
  proposalSent,
  quantityFits,
  vi,
}: Pick<SourcingOpportunity, 'proposalSent' | 'quantityFits'> & { vi: boolean }) {
  if (proposalSent) {
    return (
      <span className="sales-state" data-state="Responded">
        {vi ? 'Đã gửi đề xuất' : 'Proposal sent'}
      </span>
    )
  }
  return (
    <span className="sales-state" data-state={quantityFits ? 'Confirmed' : 'AwaitingSeller'}>
      {quantityFits ? (vi ? 'Khớp số lượng' : 'Quantity match') : vi ? 'Kiểm tra số lượng' : 'Check quantity'}
    </span>
  )
}

function OpportunityDetail({
  item,
  onClose,
  onMembershipExpired,
}: {
  item: SourcingOpportunity
  onClose: () => void
  onMembershipExpired: () => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const proposalSent = item.proposalSent || sent

  return (
    <SalesActionDialog
      modal
      className="sourcing-dialog sourcing-opportunity-dialog"
      label={item.request.productName}
      busy={busy}
      onClose={onClose}
    >
      <div className="sourcing-detail">
        <div className="sourcing-detail-meta">
          <OpportunityStatus proposalSent={proposalSent} quantityFits={item.quantityFits} vi={vi} />
          <span>
            {vi ? 'Đăng ngày ' : 'Posted '}
            <time dateTime={item.request.createdAt}>{new Date(item.request.createdAt).toLocaleDateString(locale)}</time>
          </span>
        </div>
        <SourcingRequestFacts item={item.request} />
        <p className="sourcing-opportunity-guidance" role="status">
          {proposalSent
            ? vi
              ? 'Đã gửi đề xuất. Người mua có thể mời bạn báo giá.'
              : 'Proposal sent. The buyer can invite you to quote.'
            : item.quantityFits
              ? vi
                ? 'Ngành hàng và số lượng phù hợp với năng lực đã khai.'
                : 'The category and quantity match your declared capacity.'
              : vi
                ? 'Khớp ngành hàng. Kiểm tra số lượng trước khi gửi đề xuất.'
                : 'The category matches. Check the quantity before sending a proposal.'}
        </p>
      </div>
      {!proposalSent && (
        <div className="sales-action-box">
          <form
            onSubmit={async (event) => {
              event.preventDefault()
              if (busy) return
              const note = String(new FormData(event.currentTarget).get('note') ?? '').trim()
              setError('')
              setBusy(true)
              try {
                await sourcingApi.propose(item.request.id, note)
                setSent(true)
              } catch (failure) {
                if (memberRequired(failure)) onMembershipExpired()
                else setError(sourcingError(failure, vi))
              } finally {
                setBusy(false)
              }
            }}
          >
            <label data-field-size="text">
              <span>{vi ? 'Ghi chú cho người mua (tùy chọn)' : 'Note for the buyer (optional)'}</span>
              <textarea name="note" rows={3} maxLength={500} readOnly={busy} />
            </label>
            {error && <p role="alert">{error}</p>}
            <footer className="sales-action-footer">
              <button data-tone="primary" type="submit" disabled={busy}>
                {busy ? (vi ? 'Đang gửi…' : 'Sending…') : vi ? 'Gửi đề xuất' : 'Send proposal'}
              </button>
              <button type="button" disabled={busy} onClick={onClose}>
                {vi ? 'Hủy' : 'Cancel'}
              </button>
            </footer>
          </form>
        </div>
      )}
    </SalesActionDialog>
  )
}

export default function SellerSourcingOpportunitiesPage() {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [params, setParams] = useSearchParams()
  const id = params.get('request')
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{
    id: string | null
    page: number
    attempt: number
    data?: SellerSourcingPage
    error?: unknown
  }>()
  const currentPage = id ? 1 : page
  const current = result?.id === id && result.page === currentPage && result.attempt === attempt ? result : undefined
  const locked = memberRequired(current?.error)
  const data = current?.data
  const items = data?.hasPublishedProfile ? data.items : []
  const chosen = id ? items.find(({ request }) => request.id === id) : undefined
  const quantityFormat = new Intl.NumberFormat(locale)
  const dateFormat = new Intl.DateTimeFormat(locale)

  useEffect(() => {
    const controller = new AbortController()
    void sourcingApi
      .opportunities(currentPage, id, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        if (currentPage > Math.max(1, data.totalPages)) setPage(Math.max(1, data.totalPages))
        else setResult({ id, page: currentPage, attempt, data })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ id, page: currentPage, attempt, error })
      })
    return () => controller.abort()
  }, [id, currentPage, attempt])

  const refresh = () => setAttempt((value) => value + 1)
  const dismiss = () => setParams({}, { replace: true })

  return (
    <div className="sales-page list-page sales-register-page sourcing-register sourcing-opportunities">
      <header className="sales-heading">
        <h1>
          <OverviewIcon name="request" size={22} />
          {tradeWorkspaceLabels.sellerOpportunities[locale]}
        </h1>
      </header>
      <section className="sales-register">
        <div className="sales-toolbar">
          {id && (
            <button
              type="button"
              onClick={() => {
                setPage(1)
                dismiss()
              }}
            >
              <OverviewIcon name="list" size={16} />
              {vi ? 'Xem tất cả cơ hội' : 'View all opportunities'}
            </button>
          )}
          {locked && (
            <Link to="/plans?audience=seller">
              <OverviewIcon name="award" size={16} />
              {vi ? 'Xem gói Member' : 'View Member plan'}
            </Link>
          )}
          {data && !data.hasPublishedProfile && (
            <Link to="/seller/profile">
              <OverviewIcon name="briefcase" size={16} />
              {vi ? 'Mở hồ sơ' : 'Open profile'}
            </Link>
          )}
          <button type="button" onClick={refresh} disabled={!current}>
            <OverviewIcon name="refresh" size={16} />
            {vi ? 'Tải lại' : 'Refresh'}
          </button>
        </div>
        <div
          className="sales-grid"
          role="region"
          aria-label={tradeWorkspaceLabels.sellerOpportunities[locale]}
          aria-busy={!current}
          tabIndex={0}
        >
          <table className="sourcing-register-table">
            <thead>
              <tr>
                <th scope="col">{vi ? 'Mặt hàng' : 'Product'}</th>
                <th scope="col">{vi ? 'Trạng thái' : 'Status'}</th>
                <th scope="col" className="sourcing-quantity-cell">
                  {vi ? 'Số lượng' : 'Quantity'}
                </th>
                <th data-card="hide" scope="col">
                  {vi ? 'Nơi giao' : 'Destination'}
                </th>
                <th data-card="hide" scope="col">
                  {vi ? 'Ngày đăng' : 'Date posted'}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map(({ request, proposalSent, quantityFits }) => (
                <tr key={request.id}>
                  <th scope="row">
                    <Link to={`?request=${encodeURIComponent(request.id)}`} aria-haspopup="dialog">
                      {request.productName}
                    </Link>
                  </th>
                  <td>
                    <OpportunityStatus proposalSent={proposalSent} quantityFits={quantityFits} vi={vi} />
                  </td>
                  <td className="sourcing-quantity-cell">
                    {quantityFormat.format(request.quantity)} {unitLabel(request.unit, vi)}
                  </td>
                  <td>{request.destination}</td>
                  <td>
                    <time dateTime={request.createdAt}>{dateFormat.format(new Date(request.createdAt))}</time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!items.length && (
          <div className="sourcing-register-state">
            {!current ? (
              <p role="status">{vi ? 'Đang tải cơ hội…' : 'Loading opportunities…'}</p>
            ) : locked ? (
              <p>
                {vi
                  ? 'Dùng thử Member để nhận thông báo về nhu cầu mua phù hợp và chủ động gửi đề xuất.'
                  : 'Try Member to get notified of matching purchase requests and send proposals.'}
              </p>
            ) : !data ? (
              <p role="alert">{sourcingError(current.error, vi)}</p>
            ) : !data.hasPublishedProfile ? (
              <p>
                {vi
                  ? 'Công khai hồ sơ nhà cung cấp để VYGO tìm nhu cầu phù hợp với ngành hàng của bạn.'
                  : 'Publish your supplier profile so VYGO can find requests for your categories.'}
              </p>
            ) : (
              <p>
                {id
                  ? vi
                    ? 'Nhu cầu này đã đóng hoặc không còn phù hợp với hồ sơ của bạn.'
                    : 'This request is closed or no longer matches your profile.'
                  : vi
                    ? 'Chưa có nhu cầu đang mở phù hợp với ngành hàng của bạn.'
                    : 'No open requests match your categories yet.'}
              </p>
            )}
          </div>
        )}
        {data && !id && data.hasPublishedProfile && (
          <SourcingPagination page={page} total={data.totalPages} onPage={setPage} />
        )}
      </section>
      {chosen && (
        <OpportunityDetail key={chosen.request.id} item={chosen} onClose={dismiss} onMembershipExpired={refresh} />
      )}
    </div>
  )
}
