import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { request } from '../../../shared/api/client'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ListCount from '../../../shared/components/tables/ListCount'
import { salesError } from '../model/salesLabels'
import { commissionPaymentsApi } from '../api/commissionPaymentsApi'
import type {
  CommissionBank,
  CommissionOrder,
  CommissionOrderState,
  CommissionOrderFilters,
} from '../api/commissionPaymentsApi'
import CommissionPaymentsPanel from './CommissionPaymentsPanel'
import SubmitCommissionPayment from './SubmitCommissionPayment'
import SalesActionDialog from './SalesActionDialog'

type CommissionBalance = { orderCompleted: boolean; rate: number | null; outstanding: number }
type PaymentTarget = { orderId: string; orderNumber: string; outstanding: number; bank: CommissionBank }
const emptyFilters: CommissionOrderFilters = { number: '', seller: '', buyer: '', currency: '', state: '' }
const states: CommissionOrderState[] = ['Unpaid', 'PartiallyPaid', 'Pending', 'AwaitingPolicy', 'Settled']

export default function CommissionLedgerPanel({
  vi,
  refreshKey,
  onChanged,
  admin = false,
}: {
  vi: boolean
  refreshKey: number
  onChanged: () => void
  admin?: boolean
}) {
  const navigate = useNavigate()
  const [data, setData] = useState<Awaited<ReturnType<typeof commissionPaymentsApi.orders>> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState(emptyFilters)
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [payment, setPayment] = useState<PaymentTarget | null>(null)
  const [history, setHistory] = useState<CommissionOrder | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    void commissionPaymentsApi
      .orders(page, filters, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return
        setData(value)
        setError('')
        const lastPage = Math.max(1, value.totalPages)
        if (page > lastPage) setPage(lastPage)
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(salesError(reason, vi))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [page, filters, retry, refreshKey, vi])

  const chosen = !loading && data?.items.find((order) => order.orderId === selected)
  const canPay = (order: CommissionOrder) =>
    (order.state === 'Unpaid' || order.state === 'PartiallyPaid') && (order.outstanding ?? 0) > 0
  const orderUrl = (order: CommissionOrder) =>
    admin ? `/admin/orders/${order.orderId}` : `/seller/sales/${order.orderId}?tab=commission`
  const columnCount = 9
  const stateLabel = (state: CommissionOrderState) =>
    ({
      Unpaid: vi ? 'Chưa thanh toán' : 'Unpaid',
      PartiallyPaid: vi ? 'Thanh toán một phần' : 'Partially paid',
      Pending: vi ? 'Chờ VYGO xác nhận' : 'Awaiting VYGO confirmation',
      AwaitingPolicy: vi ? 'Chờ chính sách hoa hồng' : 'Awaiting commission policy',
      Settled: vi ? 'Đã tất toán' : 'Settled',
    })[state]
  const amount = (value: number | null, currency: string) =>
    value == null
      ? '—'
      : new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { maximumFractionDigits: currency === 'VND' ? 0 : 2 }).format(
          value,
        )
  const refresh = () => {
    setRetry((value) => value + 1)
    setSelected('')
  }
  const filter = (key: keyof CommissionOrderFilters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }))
    setPage(1)
    setSelected('')
  }

  async function pay(order: CommissionOrder) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const [balance, bank, submissions] = await Promise.all([
        request<CommissionBalance>(`/api/v1/marketplace/orders/${order.orderId}/commission`),
        commissionPaymentsApi.bank(order.currency),
        commissionPaymentsApi.list(order.orderId),
      ])
      if (!balance.orderCompleted || balance.rate == null || balance.outstanding <= 0) {
        setError(
          vi
            ? 'Hoa hồng của đơn đã thay đổi. Vui lòng kiểm tra lại danh sách.'
            : 'The order commission has changed. Please review the refreshed list.',
        )
        refresh()
      } else if (submissions.some((item) => item.state === 'Pending')) {
        setError(
          vi
            ? 'Đơn đã có minh chứng đang chờ VYGO xác nhận. Chưa thể gửi thêm thanh toán.'
            : 'This order already has payment proof awaiting VYGO confirmation.',
        )
        refresh()
      } else if (!bank) {
        setError(
          vi
            ? 'VYGO chưa cấu hình tài khoản nhận phí cho loại tiền này.'
            : 'VYGO has not configured a receiving account for this currency.',
        )
      } else {
        setPayment({ orderId: order.orderId, orderNumber: order.orderNumber, outstanding: balance.outstanding, bank })
      }
    } catch (reason) {
      setError(salesError(reason, vi))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className="commission-ledger-panel"
      aria-label={vi ? 'Thanh toán hoa hồng theo đơn' : 'Commission by order'}
    >
      {error && (
        <ToastNotice variant="error">
          {error}
          <button type="button" disabled={busy} onClick={refresh}>
            {vi ? 'Tải lại' : 'Reload'}
          </button>
        </ToastNotice>
      )}
      <section className="sales-register commission-ledger-register">
        <div className="sales-toolbar">
          <button
            type="button"
            disabled={!chosen || busy}
            onClick={() => {
              if (chosen) void navigate(orderUrl(chosen))
            }}
          >
            <OverviewIcon name="eye" size={16} />
            {vi ? 'Xem đơn' : 'View order'}
          </button>
          {!admin && (
            <button
              type="button"
              disabled={!chosen || !canPay(chosen) || busy}
              onClick={() => {
                if (chosen) void pay(chosen)
              }}
            >
              <OverviewIcon name="document" size={16} />
              {busy ? (vi ? 'Đang kiểm tra…' : 'Checking…') : vi ? 'Thanh toán' : 'Pay commission'}
            </button>
          )}
          <button
            type="button"
            disabled={!chosen || busy}
            onClick={() => {
              if (chosen) setHistory(chosen)
            }}
          >
            <OverviewIcon name="list" size={16} />
            {admin ? (vi ? 'Lịch sử / Duyệt thanh toán' : 'History / Review payment') : vi ? 'Lịch sử' : 'History'}
          </button>
          <ListCount total={data?.totalCount} shown={loading ? undefined : data?.items.length} />
          <button type="button" disabled={loading || busy} onClick={refresh}>
            <OverviewIcon name="refresh" size={16} />
            {vi ? 'Tải lại' : 'Reload'}
          </button>
        </div>
        <div
          className={`sales-grid commission-ledger-grid${admin ? ' is-admin' : ''}`}
          aria-busy={loading}
          role="region"
          aria-label={vi ? 'Bảng thanh toán hoa hồng' : 'Commission table'}
          tabIndex={0}
        >
          <table>
            <colgroup>
              <col style={{ width: 44 }} />
              <col style={{ width: 125 }} />
              <col style={{ width: 140 }} />
              <col />
              <col style={{ width: 125 }} />
              <col style={{ width: 125 }} />
              <col style={{ width: 125 }} />
              <col style={{ width: 100 }} />
              <col style={{ width: 210 }} />
            </colgroup>
            <thead>
              <tr>
                <th>
                  <span className="sr-only">{vi ? 'Chọn dòng' : 'Select row'}</span>
                </th>
                <th>{vi ? 'Ngày hoàn thành' : 'Trade completed'}</th>
                <th>{vi ? 'Số đơn' : 'Order number'}</th>
                <th>{admin ? (vi ? 'Người bán' : 'Seller') : vi ? 'Người mua' : 'Buyer'}</th>
                <th className="sales-number">{vi ? 'Hoa hồng' : 'Commission'}</th>
                <th className="sales-number">{admin ? (vi ? 'Đã thu' : 'Received') : vi ? 'Đã trả' : 'Paid'}</th>
                <th className="sales-number">
                  {admin ? (vi ? 'Còn phải thu' : 'Outstanding') : vi ? 'Còn phải trả' : 'Outstanding'}
                </th>
                <th>{vi ? 'Ngoại tệ' : 'Currency'}</th>
                <th>{vi ? 'Trạng thái' : 'Status'}</th>
              </tr>
              <tr className="list-column-filters">
                <td>
                  <button
                    type="button"
                    className="list-clear-filters"
                    disabled={!Object.values(filters).some(Boolean)}
                    aria-label={vi ? 'Xóa bộ lọc' : 'Clear filters'}
                    onClick={() => {
                      setFilters(emptyFilters)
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
                    value={filters.number}
                    onChange={(event) => filter('number', event.target.value)}
                  />
                </td>
                <td>
                  {admin ? (
                    <input
                      type="search"
                      maxLength={200}
                      aria-label={vi ? 'Lọc người bán' : 'Filter seller'}
                      value={filters.seller}
                      onChange={(event) => filter('seller', event.target.value)}
                    />
                  ) : (
                    <input
                      type="search"
                      maxLength={200}
                      aria-label={vi ? 'Lọc người mua' : 'Filter buyer'}
                      value={filters.buyer}
                      onChange={(event) => filter('buyer', event.target.value)}
                    />
                  )}
                </td>
                <td />
                <td />
                <td />
                <td>
                  <select
                    aria-label={vi ? 'Lọc ngoại tệ' : 'Filter currency'}
                    value={filters.currency}
                    onChange={(event) => filter('currency', event.target.value)}
                  >
                    <option value="">{vi ? 'Tất cả' : 'All'}</option>
                    {['VND', 'USD', 'EUR'].map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <select
                    aria-label={vi ? 'Lọc trạng thái' : 'Filter status'}
                    value={filters.state}
                    onChange={(event) => filter('state', event.target.value)}
                  >
                    <option value="">{vi ? 'Tất cả' : 'All'}</option>
                    {states.map((value) => (
                      <option key={value} value={value}>
                        {stateLabel(value)}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={columnCount} role="status">
                    {vi ? 'Đang tải hoa hồng…' : 'Loading commission…'}
                  </td>
                </tr>
              ) : error && !data ? (
                <tr>
                  <td colSpan={columnCount}>
                    {vi ? 'Chưa tải được danh sách. Vui lòng thử lại.' : 'Could not load orders. Please retry.'}
                  </td>
                </tr>
              ) : (
                data?.items.map((order) => (
                  <tr
                    key={order.orderId}
                    className={selected === order.orderId ? 'is-selected' : undefined}
                    onDoubleClick={() => {
                      if (!busy) setHistory(order)
                    }}
                  >
                    <td>
                      <input
                        type="radio"
                        name="commission-ledger-row"
                        checked={selected === order.orderId}
                        onChange={() => setSelected(order.orderId)}
                        aria-label={`${vi ? 'Chọn đơn' : 'Select order'} ${order.orderNumber}`}
                      />
                    </td>
                    <td>
                      <time dateTime={order.completedAt}>
                        {new Date(order.completedAt).toLocaleDateString(vi ? 'vi-VN' : 'en-GB')}
                      </time>
                    </td>
                    <td>
                      <Link to={orderUrl(order)}>{order.orderNumber}</Link>
                    </td>
                    <td>{admin ? order.sellerName : order.buyerName}</td>
                    <td className="sales-number">{amount(order.charge, order.currency)}</td>
                    <td className="sales-number">{amount(order.paid, order.currency)}</td>
                    <td className="sales-number">{amount(order.outstanding, order.currency)}</td>
                    <td>{order.currency}</td>
                    <td>
                      <span className="commission-ledger-state" data-state={order.state}>
                        {stateLabel(order.state)}
                      </span>
                    </td>
                  </tr>
                ))
              )}
              {!loading && !error && data?.items.length === 0 && (
                <tr>
                  <td colSpan={columnCount}>
                    {Object.values(filters).some(Boolean)
                      ? vi
                        ? 'Không có đơn phù hợp.'
                        : 'No matching orders.'
                      : vi
                        ? 'Chưa có hoa hồng phát sinh.'
                        : 'No commission has accrued yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="sales-pagination">
          <span>
            {data ? `${data.totalCount} ${vi ? 'đơn' : 'orders'} · ${page} / ${Math.max(1, data.totalPages)}` : '—'}
          </span>
          <button
            type="button"
            disabled={loading || busy || page <= 1}
            onClick={() => {
              setPage((value) => value - 1)
              setSelected('')
            }}
          >
            {vi ? 'Trước' : 'Previous'}
          </button>
          <button
            type="button"
            disabled={loading || busy || page >= (data?.totalPages ?? 1)}
            onClick={() => {
              setPage((value) => value + 1)
              setSelected('')
            }}
          >
            {vi ? 'Sau' : 'Next'}
          </button>
        </div>
      </section>
      {payment && (
        <SubmitCommissionPayment
          orderId={payment.orderId}
          orderNumber={payment.orderNumber}
          bank={payment.bank}
          outstanding={payment.outstanding}
          vi={vi}
          onClose={() => setPayment(null)}
          onSaved={() => {
            setPayment(null)
            setSelected('')
            onChanged()
          }}
        />
      )}
      {history && (
        <SalesActionDialog
          modal
          label={`${vi ? 'Lịch sử thanh toán' : 'Payment history'} · ${history.orderNumber}`}
          busy={false}
          onClose={() => setHistory(null)}
        >
          <div className="commission-ledger-history">
            <CommissionPaymentsPanel
              admin={admin}
              orderId={history.orderId}
              orderNumber={history.orderNumber}
              currency={history.currency}
              vi={vi}
              refreshKey={refreshKey}
              onChanged={onChanged}
            />
          </div>
        </SalesActionDialog>
      )}
    </section>
  )
}
