import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import ConfirmDialog from '../../../shared/components/dialogs/ConfirmDialog'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { tradeWorkspaceLabels } from '../../workspace/i18n/workspaceMessages'
import { sourcingApi, sourcingError, type BuyerSourcingDetail, type BuyerSourcingPage } from '../api/sourcingApi'
import OpenSourcingForm from '../components/OpenSourcingForm'
import SalesActionDialog from '../components/SalesActionDialog'
import SourcingPagination from '../components/SourcingPagination'
import SourcingRequestFacts from '../components/SourcingRequestFacts'
import { unitLabel } from '../model/salesDraft'
import '../styles/member-tools.css'
import '../styles/sales.css'
import '../styles/sourcing.css'

function PostedDate({ value }: { value: string }) {
  const { locale } = useLocale()
  return <time dateTime={value}>{new Date(value).toLocaleDateString(locale)}</time>
}

function RequestStatus({ closed }: { closed: boolean }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  return (
    <span className="sales-state" data-state={closed ? 'Closed' : 'Open'}>
      {closed ? (vi ? 'Đã đóng' : 'Closed') : vi ? 'Đang mở' : 'Open'}
    </span>
  )
}

function RequestDetail({ id, onClosed, onDismiss }: { id: string; onClosed: () => void; onDismiss: () => void }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const navigate = useNavigate()
  const [attempt, setAttempt] = useState(0)
  const [response, setResponse] = useState<{ attempt: number; data?: BuyerSourcingDetail; error?: unknown }>()
  const [busy, setBusy] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const [actionError, setActionError] = useState('')
  const current = response?.attempt === attempt ? response : undefined
  const data = current?.data

  useEffect(() => {
    const controller = new AbortController()
    void sourcingApi
      .detail(id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResponse({ attempt, data })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResponse({ attempt, error })
      })
    return () => controller.abort()
  }, [id, attempt])

  async function close() {
    setConfirmClose(false)
    setActionError('')
    setBusy(true)
    try {
      await sourcingApi.close(id)
      onClosed()
      setAttempt((value) => value + 1)
    } catch (error) {
      setActionError(sourcingError(error, vi))
    } finally {
      setBusy(false)
    }
  }

  async function prepareRfq(proposalId: string) {
    setActionError('')
    setBusy(true)
    try {
      const { rfqId } = await sourcingApi.invite(id, proposalId)
      void navigate(`/buyer/requests/${rfqId}?edit=1`)
    } catch (error) {
      setActionError(sourcingError(error, vi))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SalesActionDialog
      modal
      className="sourcing-dialog sourcing-detail-dialog"
      label={response?.data?.request.productName ?? (vi ? 'Chi tiết nhu cầu' : 'Request details')}
      busy={busy}
      onClose={onDismiss}
    >
      <div className="sourcing-detail">
        {!current && <p role="status">{vi ? 'Đang tải nhu cầu…' : 'Loading request…'}</p>}
        {current && !data && (
          <div className="member-tools-state">
            <p role="alert">{sourcingError(current.error, vi)}</p>
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>
              {vi ? 'Thử lại' : 'Retry'}
            </button>
          </div>
        )}
        {data && (
          <>
            <div className="member-tools-panel-heading">
              <div className="sourcing-detail-meta">
                <RequestStatus closed={!!data.request.closedAt} />
                <span>
                  {vi ? 'Đăng ngày ' : 'Posted '}
                  <PostedDate value={data.request.createdAt} />
                </span>
              </div>
              <div className="sourcing-actions">
                <button type="button" disabled={busy} onClick={() => setAttempt((value) => value + 1)}>
                  {vi ? 'Tải lại' : 'Refresh'}
                </button>
                {!data.request.closedAt && (
                  <button type="button" disabled={busy} onClick={() => setConfirmClose(true)}>
                    {vi ? 'Đóng nhận đề xuất' : 'Close to new proposals'}
                  </button>
                )}
              </div>
            </div>
            <SourcingRequestFacts item={data.request} />
            <section className="sourcing-proposals">
              <h3>
                {vi ? 'Đề xuất đã nhận' : 'Proposals received'} ({data.proposals.length})
              </h3>
              {data.proposals.length ? (
                <div
                  className="sales-grid"
                  tabIndex={0}
                  role="region"
                  aria-label={vi ? 'Bảng đề xuất từ nhà cung cấp' : 'Supplier proposals table'}
                >
                  <table className="sourcing-proposal-table">
                    <thead>
                      <tr>
                        <th scope="col">{vi ? 'Nhà cung cấp' : 'Supplier'}</th>
                        <th data-card="hide" scope="col">
                          {vi ? 'Ngày gửi' : 'Date sent'}
                        </th>
                        <th scope="col">{vi ? 'Nội dung đề xuất' : 'Proposal'}</th>
                        <th scope="col">{vi ? 'Báo giá' : 'RFQ'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.proposals.map((proposal) => (
                        <tr key={proposal.id}>
                          <th scope="row">
                            {proposal.sellerAvailable ? (
                              <Link to={`/suppliers/${proposal.sellerProfileId}`}>{proposal.sellerName}</Link>
                            ) : (
                              proposal.sellerName
                            )}
                          </th>
                          <td>
                            <PostedDate value={proposal.createdAt} />
                          </td>
                          <td className="sourcing-request-details">{proposal.note || '—'}</td>
                          <td>
                            {proposal.rfqId ? (
                              <Link
                                to={`/buyer/requests/${proposal.rfqId}${proposal.rfqStatus === 'Draft' ? '?edit=1' : ''}`}
                              >
                                {proposal.rfqStatus === 'Draft'
                                  ? vi
                                    ? 'Mở nháp RFQ'
                                    : 'Open RFQ draft'
                                  : vi
                                    ? 'Xem RFQ'
                                    : 'View RFQ'}
                              </Link>
                            ) : proposal.sellerAvailable ? (
                              <button type="button" disabled={busy} onClick={() => void prepareRfq(proposal.id)}>
                                {vi ? 'Mời báo giá' : 'Request a quote'}
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>{vi ? 'Chưa có nhà cung cấp gửi đề xuất.' : 'No suppliers have responded yet.'}</p>
              )}
            </section>
          </>
        )}
        {actionError && <p role="alert">{actionError}</p>}
      </div>
      {confirmClose && (
        <ConfirmDialog
          title={vi ? 'Đóng nhu cầu này?' : 'Close this request?'}
          message={
            vi
              ? 'Bạn vẫn có thể xem đề xuất đã nhận và mời các nhà cung cấp đó báo giá.'
              : 'You can still review existing proposals and invite those suppliers to quote.'
          }
          confirmLabel={vi ? 'Đóng nhu cầu' : 'Close request'}
          cancelLabel={vi ? 'Quay lại' : 'Go back'}
          onConfirm={() => void close()}
          onCancel={() => setConfirmClose(false)}
        />
      )}
    </SalesActionDialog>
  )
}

export default function BuyerSourcingRequestsPage() {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [params, setParams] = useSearchParams()
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ page: number; attempt: number; data?: BuyerSourcingPage; error?: unknown }>()
  const current = result?.page === page && result.attempt === attempt ? result : undefined
  const list = current?.data
  const newRequested = params.get('new') === '1'
  const creating = newRequested && list?.openRequestId === null
  const chosen = params.get('request') ?? (newRequested ? list?.openRequestId : null)
  const quantityFormat = new Intl.NumberFormat(locale)

  useEffect(() => {
    const controller = new AbortController()
    void sourcingApi
      .requests(page, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        if (page > Math.max(1, data.totalPages)) setPage(Math.max(1, data.totalPages))
        else setResult({ page, attempt, data })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ page, attempt, error })
      })
    return () => controller.abort()
  }, [page, attempt])

  const refresh = () => setAttempt((value) => value + 1)
  const dismiss = () => setParams({}, { replace: true })

  return (
    <div className="sales-page list-page sales-register-page sourcing-register sourcing-buyer-register">
      <header className="sales-heading">
        <h1>
          <OverviewIcon name="request" size={22} />
          {tradeWorkspaceLabels.buyerSourcingPosts[locale]}
        </h1>
      </header>
      <section className="sales-register">
        <div className="sales-toolbar">
          <button
            type="button"
            disabled={!list || !!list.openRequestId}
            aria-describedby={list?.openRequestId ? 'sourcing-open-request' : undefined}
            aria-haspopup="dialog"
            onClick={() => setParams({ new: '1' })}
          >
            <OverviewIcon name="plus" size={16} />
            {vi ? 'Thêm nhu cầu' : 'New request'}
          </button>
          <button type="button" onClick={refresh} disabled={!current}>
            <OverviewIcon name="refresh" size={16} />
            {vi ? 'Tải lại' : 'Refresh'}
          </button>
          {list?.openRequestId && (
            <p id="sourcing-open-request" className="sourcing-open-request">
              {vi ? 'Đóng ' : 'Close the '}
              <Link to={`?request=${list.openRequestId}`}>{vi ? 'nhu cầu đang mở' : 'open request'}</Link>
              {vi ? ' trước khi thêm nhu cầu mới.' : ' before adding a new one.'}
            </p>
          )}
        </div>
        <div
          className="sales-grid sourcing-register-scroll"
          role="region"
          aria-label={vi ? 'Danh sách nhu cầu đã đăng' : 'Published purchasing requests'}
          aria-busy={!current}
          tabIndex={0}
        >
          <table className="sourcing-register-table">
            <thead>
              <tr>
                <th scope="col">{vi ? 'Mặt hàng' : 'Product'}</th>
                <th scope="col">{vi ? 'Đề xuất' : 'Proposals'}</th>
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
              {list?.items.map((item) => (
                <tr key={item.id}>
                  <th scope="row">
                    <Link to={`?request=${item.id}`}>{item.productName}</Link>
                  </th>
                  <td>
                    {item.proposalCount === 0 ? (
                      <span className="sales-state">{vi ? 'Chưa có' : 'None yet'}</span>
                    ) : (
                      <Link
                        className="sales-state"
                        data-state={item.proposalCount === undefined ? undefined : 'Responded'}
                        to={`?request=${item.id}`}
                        aria-haspopup="dialog"
                      >
                        {item.proposalCount === undefined
                          ? vi
                            ? 'Xem đề xuất'
                            : 'View proposals'
                          : `${quantityFormat.format(item.proposalCount)} ${vi ? 'đề xuất' : item.proposalCount === 1 ? 'proposal' : 'proposals'}`}
                      </Link>
                    )}
                  </td>
                  <td>
                    <RequestStatus closed={!!item.closedAt} />
                  </td>
                  <td className="sourcing-quantity-cell">
                    {quantityFormat.format(item.quantity)} {unitLabel(item.unit, vi)}
                  </td>
                  <td>{item.destination}</td>
                  <td>
                    <PostedDate value={item.createdAt} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list?.items.length && (
          <div className="sourcing-register-state">
            {!current ? (
              <p role="status">{vi ? 'Đang tải danh sách…' : 'Loading requests…'}</p>
            ) : list ? (
              <p>{vi ? 'Chưa có nhu cầu mua hàng.' : 'No purchasing requests yet.'}</p>
            ) : (
              <p role="alert">{sourcingError(current.error, vi)}</p>
            )}
          </div>
        )}
        {list && <SourcingPagination page={page} total={list.totalPages} onPage={setPage} />}
      </section>
      {chosen && !creating && (
        <RequestDetail
          key={chosen}
          id={chosen}
          onClosed={refresh}
          onDismiss={() => {
            dismiss()
            refresh()
          }}
        />
      )}
      {creating && (
        <OpenSourcingForm
          onCancel={dismiss}
          onOpened={() => {
            setPage(1)
            refresh()
            dismiss()
          }}
        />
      )}
    </div>
  )
}
