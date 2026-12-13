import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { commissionPaymentsApi } from '../api/commissionPaymentsApi'
import type { CommissionBank, CommissionPayment } from '../api/commissionPaymentsApi'
import { salesError } from '../model/salesLabels'
import { formatMoney } from '../model/money'
import SalesActionDialog from './SalesActionDialog'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ListCount from '../../../shared/components/tables/ListCount'
import { normalizeTableSearch } from '../../../shared/components/tables/tableSearch'
import SubmitCommissionPayment from './SubmitCommissionPayment'
import CommissionPaymentReview from './CommissionPaymentReview'
import '../styles/commission-payments.css'

export default function CommissionPaymentsPanel({
  orderId,
  orderNumber,
  currency = 'VND',
  outstanding = 0,
  sellerId,
  admin = false,
  vi,
  hideEmpty = false,
  refreshKey = 0,
  onChanged,
  autoPay = false,
  onAutoPayHandled,
}: {
  orderId?: string
  orderNumber?: string
  currency?: string
  outstanding?: number
  sellerId?: string
  admin?: boolean
  vi: boolean
  hideEmpty?: boolean
  refreshKey?: number
  onChanged?: () => void
  autoPay?: boolean
  onAutoPayHandled?: () => void
}) {
  const [rows, setRows] = useState<CommissionPayment[]>([])
  const [bank, setBank] = useState<CommissionBank | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState<{ url: string; name: string; type: string } | null>(null)
  const [viewedPayment, setViewedPayment] = useState<CommissionPayment | null>(null)
  const [selected, setSelected] = useState('')
  const [filters, setFilters] = useState({ order: '', seller: '', currency: '', state: '' })
  const [page, setPage] = useState(1)
  const command = useRef({ payload: '', key: randomUuid() })
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    void Promise.all([
      commissionPaymentsApi.list(orderId, sellerId, controller.signal),
      orderId && !admin ? commissionPaymentsApi.bank(currency, controller.signal) : Promise.resolve(null),
    ])
      .then(([payments, account]) => {
        if (!controller.signal.aborted) {
          setRows(payments)
          setBank(account)
          setError('')
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(salesError(reason, vi))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [orderId, sellerId, currency, admin, vi, retry, refreshKey])
  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview.url)
  }, [preview])
  const changed = () => {
    setOpen(false)
    setViewedPayment(null)
    setRetry((value) => value + 1)
    onChanged?.()
  }
  const paymentState = (state: CommissionPayment['state']) =>
    state === 'Pending'
      ? vi
        ? 'Chờ VYGO xác nhận'
        : 'Awaiting VYGO'
      : state === 'Confirmed'
        ? vi
          ? 'Đã thu phí'
          : 'Received'
        : vi
          ? 'Minh chứng bị từ chối'
          : 'Proof rejected'
  const filtered = rows.filter(
    (payment) =>
      normalizeTableSearch(payment.orderNumber).includes(normalizeTableSearch(filters.order)) &&
      normalizeTableSearch(payment.sellerName).includes(normalizeTableSearch(filters.seller)) &&
      (!filters.currency || payment.currency === filters.currency) &&
      (!filters.state || payment.state === filters.state),
  )
  const totalPages = Math.max(1, Math.ceil(filtered.length / 20))
  const currentPage = Math.min(page, totalPages)
  const pageRows = filtered.slice((currentPage - 1) * 20, currentPage * 20)
  const chosen = !loading && pageRows.find((payment) => payment.id === selected)
  function changeFilter(key: keyof typeof filters, value: string) {
    setFilters((current) => ({ ...current, [key]: value }))
    setPage(1)
    setSelected('')
  }
  const pendingPayment = rows.find((payment) => payment.state === 'Pending' && payment.orderId === orderId)
  const pending = !!pendingPayment
  useEffect(() => {
    if (!autoPay || loading) return
    if (!error && !admin) {
      if (pendingPayment) setViewedPayment(pendingPayment)
      else if (bank && outstanding > 0) setOpen(true)
    }
    onAutoPayHandled?.()
  }, [autoPay, loading, error, bank, pendingPayment, outstanding, admin, onAutoPayHandled])
  async function proof(payment: CommissionPayment, file: CommissionPayment['files'][number]) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const blob = await commissionPaymentsApi.proof(payment.id, file.id)
      setPreview({ url: URL.createObjectURL(blob), name: file.name, type: file.contentType })
    } catch (reason) {
      setError(salesError(reason, vi))
    } finally {
      setBusy(false)
    }
  }
  async function review(payment: CommissionPayment, action: 'Confirm' | 'Reject', reference: string, note: string) {
    if (busy) return
    const payload = JSON.stringify({ id: payment.id, action, reference, note })
    if (command.current.payload !== payload) command.current = { payload, key: randomUuid() }
    setBusy(true)
    setError('')
    try {
      await commissionPaymentsApi.review(payment.id, action, reference, note, command.current.key)
      changed()
    } catch (reason) {
      setError(salesError(reason, vi))
    } finally {
      setBusy(false)
    }
  }
  if (hideEmpty && !loading && !error && rows.length === 0) return null

  const paymentRecord = (payment: CommissionPayment, expanded = false) => (
    <details className="commission-payment-record" key={payment.id} open={expanded || payment.state === 'Pending'}>
      <summary>
        <span className="commission-record-order">
          <OverviewIcon name="document" size={19} />
          {payment.orderNumber}
        </span>
        <strong className="commission-record-amount">{formatMoney(payment.amount, payment.currency, vi)}</strong>
        <span className={`commission-payment-state is-${payment.state.toLowerCase()}`}>
          {payment.state === 'Pending'
            ? vi
              ? 'Chờ VYGO xác nhận'
              : 'Awaiting VYGO'
            : payment.state === 'Confirmed'
              ? vi
                ? 'Đã thu phí'
                : 'Received'
              : vi
                ? 'Minh chứng bị từ chối'
                : 'Proof rejected'}
        </span>
        <OverviewIcon name="chevron" size={18} className="commission-record-chevron" />
      </summary>
      <div className="commission-record-body">
        <div className="commission-record-meta">
          <span>{payment.sellerName}</span>
          <time dateTime={payment.createdAt}>{new Date(payment.createdAt).toLocaleString(vi ? 'vi-VN' : 'en-GB')}</time>
        </div>
        {!orderId && (
          <Link to={admin ? `/admin/orders/${payment.orderId}` : `/seller/sales/${payment.orderId}?tab=commission`}>
            {vi ? 'Mở đơn hàng' : 'Open order'}
          </Link>
        )}
        <div className="commission-record-content">
          <dl className="commission-transfer-account">
            <dt>{vi ? 'Ngân hàng' : 'Bank'}</dt>
            <dd>{payment.bankName}</dd>
            <dt>{vi ? 'Số tài khoản' : 'Account number'}</dt>
            <dd>
              <strong>{payment.accountNumber}</strong>
            </dd>
            <dt>{vi ? 'Chủ tài khoản' : 'Account holder'}</dt>
            <dd>{payment.accountHolder}</dd>
            <dt>{vi ? 'Nội dung chuyển khoản' : 'Transfer memo'}</dt>
            <dd>
              <strong>{payment.transferMemo}</strong>
            </dd>
            {payment.reference && (
              <>
                <dt>{vi ? 'Mã giao dịch khai báo' : 'Declared reference'}</dt>
                <dd>{payment.reference}</dd>
              </>
            )}
          </dl>
          <div className="commission-record-evidence">
            {payment.paymentSource === 'SePayBankHub' ? (
              <p className="bank-payment-success">
                {vi
                  ? 'Đã xác nhận tự động từ giao dịch ngân hàng.'
                  : 'Automatically confirmed from the bank transaction.'}
              </p>
            ) : (
              <h4>
                {vi ? 'Minh chứng thanh toán' : 'Payment evidence'} <span>({payment.files.length})</span>
              </h4>
            )}
            <div className="commission-payment-proofs">
              {payment.files.map((file) => (
                <button
                  type="button"
                  disabled={busy}
                  key={file.id}
                  title={file.name}
                  aria-label={`${vi ? 'Xem minh chứng' : 'View proof'}: ${file.name}`}
                  onClick={() => {
                    void proof(payment, file)
                  }}
                >
                  <OverviewIcon name="document" size={22} />
                  <span className="commission-proof-label">
                    <span className="commission-proof-name">{file.name}</span>
                    <span className="commission-proof-action">{vi ? 'Xem minh chứng' : 'View proof'}</span>
                  </span>
                  <OverviewIcon name="eye" size={18} />
                </button>
              ))}
            </div>
          </div>
        </div>
        {payment.reviewNote && <p className="commission-payment-review-note">{payment.reviewNote}</p>}
        {admin && payment.state === 'Pending' && (
          <CommissionPaymentReview
            payment={payment}
            vi={vi}
            busy={busy}
            onReview={(action, reference, note) => {
              void review(payment, action, reference, note)
            }}
          />
        )}
      </div>
    </details>
  )
  return (
    <section className="commission-payments-panel">
      {orderId && (
        <h3>
          {admin
            ? vi
              ? 'Duyệt thanh toán hoa hồng'
              : 'Review commission payments'
            : vi
              ? 'Thanh toán hoa hồng VYGO'
              : 'Pay VYGO commission'}
        </h3>
      )}
      {loading && orderId && <p role="status">{vi ? 'Đang tải thanh toán…' : 'Loading payments…'}</p>}
      {error && (
        <ToastNotice variant="error">
          {error}{' '}
          <button type="button" onClick={() => setRetry((value) => value + 1)}>
            {vi ? 'Tải lại' : 'Reload'}
          </button>
        </ToastNotice>
      )}
      {!loading && !admin && orderId && outstanding > 0 && (
        <>
          {pending ? (
            <p role="status" className="commission-payment-pending">
              <OverviewIcon name="info" size={18} />
              {vi
                ? 'Đã gửi minh chứng · Đang chờ VYGO xác nhận nhận tiền.'
                : 'Proof submitted · Awaiting VYGO confirmation.'}
            </p>
          ) : bank ? (
            <button type="button" data-tone="primary" disabled={busy || !!error} onClick={() => setOpen(true)}>
              {vi ? 'Thanh toán hoa hồng' : 'Pay commission'}
            </button>
          ) : (
            !error && (
              <p>
                {vi
                  ? 'VYGO chưa cấu hình tài khoản nhận phí cho loại tiền này. Chưa thể gửi thanh toán.'
                  : 'VYGO has not configured a bank account for this currency. Submission is unavailable.'}
              </p>
            )
          )}
        </>
      )}
      {!loading && !error && !rows.length && orderId && (
        <p>{vi ? 'Chưa có phiếu thanh toán hoa hồng.' : 'No commission payment submissions yet.'}</p>
      )}
      {orderId ? (
        rows.map((payment) => paymentRecord(payment))
      ) : (
        <section className="sales-register commission-payment-register">
          <div className="sales-toolbar">
            <button
              type="button"
              disabled={!chosen || busy}
              onClick={() => {
                if (chosen) setViewedPayment(chosen)
              }}
            >
              <OverviewIcon name="eye" size={16} />
              {vi ? 'Xem' : 'View'}
            </button>
            <ListCount total={rows.length} shown={filtered.length} />
            <button type="button" disabled={loading || busy} onClick={() => setRetry((value) => value + 1)}>
              <OverviewIcon name="refresh" size={16} />
              {vi ? 'Tải lại' : 'Reload'}
            </button>
          </div>
          <div className="sales-grid commission-payment-grid" aria-busy={loading}>
            <table>
              <colgroup>
                <col style={{ width: 44 }} />
                <col style={{ width: 145 }} />
                <col style={{ width: 150 }} />
                <col />
                <col style={{ width: 160 }} />
                <col style={{ width: 90 }} />
                <col style={{ width: 200 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">{vi ? 'Chọn dòng' : 'Select row'}</span>
                  </th>
                  <th data-card="hide">{vi ? 'Ngày gửi' : 'Submitted'}</th>
                  <th>{vi ? 'Số đơn' : 'Order number'}</th>
                  <th>{vi ? 'Người bán' : 'Seller'}</th>
                  <th>{vi ? 'Số tiền' : 'Amount'}</th>
                  <th>{vi ? 'Ngoại tệ' : 'Currency'}</th>
                  <th>{vi ? 'Trạng thái' : 'Status'}</th>
                </tr>
                <tr className="list-column-filters">
                  <td>
                    <button
                      className="list-clear-filters"
                      type="button"
                      aria-label={vi ? 'Xóa bộ lọc' : 'Clear filters'}
                      onClick={() => {
                        setFilters({ order: '', seller: '', currency: '', state: '' })
                        setPage(1)
                        setSelected('')
                      }}
                    >
                      <OverviewIcon name="close" size={15} />
                    </button>
                  </td>
                  <td />
                  <td>
                    <input
                      type="search"
                      maxLength={200}
                      aria-label={vi ? 'Lọc số đơn' : 'Filter order number'}
                      value={filters.order}
                      onChange={(e) => changeFilter('order', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      type="search"
                      maxLength={200}
                      aria-label={vi ? 'Lọc người bán' : 'Filter seller'}
                      value={filters.seller}
                      onChange={(e) => changeFilter('seller', e.target.value)}
                    />
                  </td>
                  <td />
                  <td>
                    <select
                      aria-label={vi ? 'Lọc ngoại tệ' : 'Filter currency'}
                      value={filters.currency}
                      onChange={(e) => changeFilter('currency', e.target.value)}
                    >
                      <option value="">{vi ? 'Tất cả' : 'All'}</option>
                      {[...new Set(rows.map((payment) => payment.currency))].sort().map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      aria-label={vi ? 'Lọc trạng thái' : 'Filter status'}
                      value={filters.state}
                      onChange={(e) => changeFilter('state', e.target.value)}
                    >
                      <option value="">{vi ? 'Tất cả' : 'All'}</option>
                      {(['Pending', 'Confirmed', 'Rejected'] as const).map((value) => (
                        <option key={value} value={value}>
                          {paymentState(value)}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} role="status">
                      {vi ? 'Đang tải thanh toán…' : 'Loading payments…'}
                    </td>
                  </tr>
                ) : (
                  pageRows.map((payment) => (
                    <tr
                      key={payment.id}
                      className={selected === payment.id ? 'is-selected' : undefined}
                      onDoubleClick={() => {
                        if (!busy) setViewedPayment(payment)
                      }}
                    >
                      <td>
                        <input
                          type="radio"
                          name="commission-payment-row"
                          checked={selected === payment.id}
                          onChange={() => setSelected(payment.id)}
                          aria-label={`${vi ? 'Chọn thanh toán' : 'Select payment'} ${payment.orderNumber} · ${payment.id.slice(0, 8)}`}
                        />
                      </td>
                      <td>
                        <time dateTime={payment.createdAt}>
                          {new Date(payment.createdAt).toLocaleDateString(vi ? 'vi-VN' : 'en-GB')}
                        </time>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="commission-payment-open"
                          disabled={busy}
                          onClick={() => setViewedPayment(payment)}
                        >
                          {payment.orderNumber}
                        </button>
                      </td>
                      <td>{payment.sellerName}</td>
                      <td className="sales-number">
                        {new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', {
                          maximumFractionDigits: payment.currency === 'VND' ? 0 : 2,
                        }).format(payment.amount)}
                      </td>
                      <td>{payment.currency}</td>
                      <td>
                        <span className={`commission-payment-state is-${payment.state.toLowerCase()}`}>
                          {paymentState(payment.state)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
                {!loading && !pageRows.length && (
                  <tr>
                    <td colSpan={7}>{vi ? 'Không có thanh toán phù hợp.' : 'No matching payments.'}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="sales-pagination">
            <span>
              {filtered.length} {vi ? 'phiếu' : 'payments'} · {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={loading || currentPage <= 1}
              onClick={() => {
                setPage(currentPage - 1)
                setSelected('')
              }}
            >
              {vi ? 'Trước' : 'Previous'}
            </button>
            <button
              type="button"
              disabled={loading || currentPage >= totalPages}
              onClick={() => {
                setPage(currentPage + 1)
                setSelected('')
              }}
            >
              {vi ? 'Sau' : 'Next'}
            </button>
          </div>
        </section>
      )}
      {!admin && !orderId && (
        <p className="commission-payment-help">
          {vi
            ? 'Chọn đơn trong mục Hoa hồng chờ tất toán để thanh toán, hoặc vào '
            : 'Select an order under Commission awaiting settlement to pay, or visit '}
          <Link to="/seller/sales">{vi ? 'Đơn bán' : 'Sales orders'}</Link>.
        </p>
      )}
      {!loading && rows.length === 100 && (
        <p>
          {vi
            ? 'Hiển thị tối đa 100 phiếu, ưu tiên phiếu chờ xác nhận. Mở từng đơn để xem lịch sử riêng.'
            : 'Up to 100 records, pending first. Open an order for its history.'}
        </p>
      )}
      {open && bank && orderId && orderNumber && (
        <SubmitCommissionPayment
          orderId={orderId}
          orderNumber={orderNumber}
          bank={bank}
          outstanding={outstanding}
          vi={vi}
          onClose={() => setOpen(false)}
          onSaved={changed}
        />
      )}
      {viewedPayment && (
        <SalesActionDialog
          modal
          label={vi ? 'Chi tiết thanh toán hoa hồng' : 'Commission payment details'}
          busy={busy}
          onClose={() => setViewedPayment(null)}
        >
          <div className="commission-payment-detail">
            {error && <ToastNotice variant="error">{error}</ToastNotice>}
            {paymentRecord(viewedPayment, true)}
          </div>
        </SalesActionDialog>
      )}
      {preview && (
        <SalesActionDialog modal label={preview.name} busy={false} onClose={() => setPreview(null)}>
          <div className="commission-proof-preview">
            {preview.type === 'application/pdf' ? (
              <iframe src={preview.url} title={preview.name} />
            ) : (
              <img src={preview.url} alt={preview.name} />
            )}
            <a href={preview.url} download={preview.name}>
              {vi ? 'Tải minh chứng' : 'Download proof'}
            </a>
          </div>
        </SalesActionDialog>
      )}
    </section>
  )
}
