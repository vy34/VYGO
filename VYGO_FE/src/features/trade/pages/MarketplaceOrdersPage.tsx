import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import '../../../shared/styles/page-titles.css'
import FilterableTable from '../../../shared/components/tables/FilterableTable'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { marketplaceApi } from '../api/marketplaceApi'
import type { MarketplaceOrder, MarketplaceOrderDetail, MarketplaceOrderPage } from '../api/marketplaceApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { kindLabel, stateLabel, salesError } from '../model/salesLabels'
import { orderStatusLabel } from '../model/orderStatus'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ListCount from '../../../shared/components/tables/ListCount'
import '../styles/sales.css'
import '../../../shared/styles/list-pages.css'
import '../styles/marketplace-orders.css'
import CommissionPanel from '../components/CommissionPanel'
import ShipmentCancellationSupportPanel from '../components/ShipmentCancellationSupportPanel'

export default function MarketplaceOrdersPage() {
  const { id } = useParams()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [selected, setSelected] = useState('')
  const [columns, setColumns] = useState({ number: '', seller: '', buyer: '' })
  const requestedColumns = useRef(columns)
  const [state, setState] = useState(() =>
    [
      'AwaitingCommissionPayment',
      'AwaitingCommissionConfirmation',
      'AwaitingCommissionPolicy',
      'ShipmentCancellationNeedsSupport',
    ].includes(params.get('state') ?? '')
      ? params.get('state')!
      : '',
  )
  const [page, setPage] = useState(1)
  const [retry, setRetry] = useState(0)
  const requestKey = JSON.stringify(id ? ['detail', id, retry] : ['list', columns, state, page, retry])
  const [result, setResult] = useState<{
    key: string
    data?: MarketplaceOrderPage
    detail?: MarketplaceOrderDetail
    failure?: { cause: unknown }
  }>({ key: '' })
  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        if (id) {
          const detail = await marketplaceApi.order(id, controller.signal)
          if (!controller.signal.aborted) setResult((previous) => ({ key: requestKey, data: previous.data, detail }))
        } else {
          requestedColumns.current = columns
          const data = await marketplaceApi.orders({ ...columns, state, page }, controller.signal)
          if (!controller.signal.aborted) setResult({ key: requestKey, data })
        }
      } catch (cause) {
        if (!controller.signal.aborted)
          setResult((previous) => ({ key: requestKey, data: previous.data, failure: { cause } }))
      }
    }
    const debounce = !id && columns !== requestedColumns.current && Object.values(columns).some(Boolean)
    const timer = window.setTimeout(() => void load(), debounce ? 300 : 0)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [id, columns, state, page, requestKey])
  const loading = result.key !== requestKey
  const { data } = result
  const detail = loading ? undefined : result.detail
  const error = !loading && result.failure ? salesError(result.failure.cause, vi) : ''
  const chosen = !loading && !error && data?.items.find((order) => order.id === selected)
  const money = (n: number, currency: string) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency }).format(n)
  const status = (o: MarketplaceOrder) =>
    o.shipmentCancellationNeedsSupport
      ? vi
        ? 'Chờ VYGO hỗ trợ hủy'
        : 'Awaiting VYGO cancellation support'
      : (orderStatusLabel({ ...o, kind: 'Order' }, vi) ??
        (o.completedAt
          ? vi
            ? 'Đã hoàn thành giao dịch'
            : 'Trade completed'
          : o.onHold
            ? vi
              ? 'Đang treo / Có vụ việc'
              : 'On hold'
            : stateLabel(o.state, vi)))
  const statusTone = (o: MarketplaceOrder) => {
    if (o.shipmentCancellationNeedsSupport) return 'info'
    const ws = o.workflowStatus ?? ''
    if (ws === 'Completed') return 'done'
    if (o.state === 'Cancelled' || o.state === 'Rejected') return 'danger'
    if (o.state === 'Closed') return 'closed'
    if (o.onHold || ws === 'OnHold' || /Overdue|Overpayment/.test(ws)) return 'danger'
    if (ws === 'Completed') return 'done'
    if (o.completedAt || ws === 'TransactionCompleted' || ws === 'Paid' || ws === 'Received') return 'success'
    if (/Commission/.test(ws)) return 'info'
    return 'pending'
  }
  function columnInput(key: keyof typeof columns, label: string) {
    return (
      <input
        type="search"
        maxLength={200}
        value={columns[key]}
        aria-label={label}
        onChange={(event) => {
          setColumns((current) => ({ ...current, [key]: event.target.value }))
          setPage(1)
          setSelected('')
        }}
      />
    )
  }
  return (
    <section
      className={`sales-page list-page${!id ? ' sales-register-page marketplace-orders-page' : ' marketplace-order-detail'}`}
    >
      <header className="sales-heading">
        <h1 className="workspace-page-title">
          <OverviewIcon name="briefcase" size={22} />
          {vi ? 'Đơn hàng trên sàn' : 'Marketplace orders'}
        </h1>
      </header>
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {id ? (
        <div className="sales-toolbar">
          <Link to="/admin/orders">{vi ? 'Danh sách đơn' : 'Order register'}</Link>
          <button type="button" disabled={loading} onClick={() => setRetry((x) => x + 1)}>
            <OverviewIcon name="refresh" size={16} />
            {vi ? 'Tải lại' : 'Reload'}
          </button>
        </div>
      ) : (
        <section className="sales-register">
          <div className="sales-toolbar">
            <button
              type="button"
              disabled={!chosen}
              onClick={() => {
                if (chosen) void navigate(`/admin/orders/${chosen.id}`)
              }}
            >
              <OverviewIcon name="eye" size={16} />
              {vi ? 'Xem' : 'View'}
            </button>
            <ListCount total={data?.totalCount} shown={data?.items.length} />
            <button type="button" disabled={loading} onClick={() => setRetry((x) => x + 1)}>
              <OverviewIcon name="refresh" size={16} />
              {vi ? 'Tải lại' : 'Reload'}
            </button>
          </div>
          <div className="sales-grid marketplace-orders-grid" aria-busy={loading}>
            <table>
              <colgroup>
                <col style={{ width: 44 }} />
                <col style={{ width: 150 }} />
                <col style={{ width: '22%' }} />
                <col style={{ width: '22%' }} />
                <col style={{ width: 155 }} />
                <col style={{ width: 190 }} />
                <col style={{ width: 110 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">{vi ? 'Chọn dòng' : 'Select row'}</span>
                  </th>
                  <th>{vi ? 'Số đơn' : 'Order number'}</th>
                  <th>{vi ? 'Người bán' : 'Seller'}</th>
                  <th>{vi ? 'Người mua' : 'Buyer'}</th>
                  <th>{vi ? 'Giá trị đơn' : 'Order value'}</th>
                  <th>{vi ? 'Trạng thái' : 'Status'}</th>
                  <th>{vi ? 'Ngày lập' : 'Created'}</th>
                </tr>
                <tr className="list-column-filters">
                  <td>
                    <button
                      type="button"
                      className="list-clear-filters"
                      aria-label={vi ? 'Xóa bộ lọc' : 'Clear filters'}
                      disabled={!state && !Object.values(columns).some(Boolean)}
                      onClick={() => {
                        setColumns({ number: '', seller: '', buyer: '' })
                        setState('')
                        setPage(1)
                        setSelected('')
                      }}
                    >
                      <OverviewIcon name="close" size={15} />
                    </button>
                  </td>
                  <td>{columnInput('number', vi ? 'Tìm số đơn' : 'Search order number')}</td>
                  <td>{columnInput('seller', vi ? 'Tìm người bán' : 'Search seller')}</td>
                  <td>{columnInput('buyer', vi ? 'Tìm người mua' : 'Search buyer')}</td>
                  <td />
                  <td>
                    <select
                      aria-label={vi ? 'Trạng thái đơn' : 'Order status'}
                      value={state}
                      onChange={(e) => {
                        setState(e.target.value)
                        setPage(1)
                        setSelected('')
                      }}
                    >
                      <option value="">{vi ? 'Tất cả đơn đã chốt' : 'All committed orders'}</option>
                      <option value="AwaitingSeller">{vi ? 'Chờ người bán xác nhận' : 'Awaiting seller'}</option>
                      <option value="Approved">
                        {vi ? 'Chờ người mua chấp nhận lại' : 'Awaiting buyer acceptance'}
                      </option>
                      <option value="Cancelled">
                        {vi ? 'Đã hủy trước xác nhận' : 'Cancelled before confirmation'}
                      </option>
                      <option value="Declined">{vi ? 'Đã từ chối' : 'Declined'}</option>
                      <option value="Accepted">{vi ? 'Đang thực hiện' : 'In progress'}</option>
                      <option value="Closed">{vi ? 'Đã đóng, chưa hoàn tất' : 'Closed, not completed'}</option>
                      <option value="TransactionCompleted">{vi ? 'Đã hoàn thành giao dịch' : 'Trade completed'}</option>
                      <option value="AwaitingCommissionPayment">
                        {vi ? 'Chờ thanh toán hoa hồng' : 'Awaiting commission payment'}
                      </option>
                      <option value="AwaitingCommissionConfirmation">
                        {vi ? 'Chờ VYGO xác nhận' : 'Awaiting VYGO confirmation'}
                      </option>
                      <option value="AwaitingCommissionPolicy">
                        {vi ? 'Chờ chính sách hoa hồng' : 'Awaiting commission policy'}
                      </option>
                      <option value="Completed">{vi ? 'Đã tất toán đơn hàng' : 'Order settled'}</option>
                      <option value="OnHold">{vi ? 'Đang treo' : 'On hold'}</option>
                      <option value="ShipmentCancellationNeedsSupport">
                        {vi ? 'Yêu cầu hủy cần hỗ trợ' : 'Cancellation requests needing support'}
                      </option>
                    </select>
                  </td>
                  <td />
                </tr>
              </thead>
              <tbody>
                {!data?.items.length && (loading || (!data && !error)) ? (
                  <tr>
                    <td colSpan={7} role="status">
                      {vi ? 'Đang tải…' : 'Loading…'}
                    </td>
                  </tr>
                ) : (
                  data?.items.map((order) => (
                    <tr
                      key={order.id}
                      className={order.id === selected ? 'is-selected' : undefined}
                      onDoubleClick={() => {
                        void navigate(`/admin/orders/${order.id}`)
                      }}
                    >
                      <td>
                        <input
                          type="radio"
                          name="marketplace-order"
                          checked={order.id === selected}
                          onChange={() => setSelected(order.id)}
                          aria-label={`${vi ? 'Chọn đơn' : 'Select order'} ${order.number}`}
                        />
                      </td>
                      <td>
                        <Link to={`/admin/orders/${order.id}`}>{order.number}</Link>
                      </td>
                      <td>{order.sellerName}</td>
                      <td>{order.buyerName}</td>
                      <td className="sales-number">{money(order.orderAmount, order.currency)}</td>
                      <td>
                        <span className={`order-status-badge is-${statusTone(order)}`}>{status(order)}</span>
                      </td>
                      <td>
                        <time dateTime={order.createdAt}>{new Date(order.createdAt).toLocaleDateString(locale)}</time>
                      </td>
                    </tr>
                  ))
                )}
                {!loading && data?.totalCount === 0 && (
                  <tr>
                    <td colSpan={7}>{vi ? 'Chưa có đơn phù hợp.' : 'No matching orders.'}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="sales-pagination">
            <span>
              {data?.totalCount ?? 0} {vi ? 'đơn hàng' : 'orders'} · {data?.page ?? page} /{' '}
              {Math.max(1, data?.totalPages ?? 1)}
            </span>
            <button
              type="button"
              disabled={loading || page <= 1}
              onClick={() => {
                setPage((x) => x - 1)
                setSelected('')
              }}
            >
              {vi ? 'Trước' : 'Previous'}
            </button>
            <button
              type="button"
              disabled={loading || !data || page >= data.totalPages}
              onClick={() => {
                setPage((x) => x + 1)
                setSelected('')
              }}
            >
              {vi ? 'Sau' : 'Next'}
            </button>
          </div>
        </section>
      )}
      {id && !detail && !error && <p role="status">{vi ? 'Đang tải…' : 'Loading…'}</p>}
      {id && detail && (
        <article className="sales-document">
          <header className="marketplace-order-summary-heading">
            <h2>{detail.order.number}</h2>
            <span
              className="sales-state"
              data-state={detail.order.workflowStatus ?? (detail.order.onHold ? 'OnHold' : detail.order.state)}
            >
              {status(detail.order)}
            </span>
          </header>
          <div className="sales-header-fields">
            <div>
              Seller: <strong>{detail.order.sellerName}</strong>
            </div>
            <div>
              Buyer: <strong>{detail.order.buyerName}</strong>
            </div>
            <div>
              {vi ? 'Giá trị đơn:' : 'Order value:'}{' '}
              <strong>{money(detail.order.orderAmount, detail.order.currency)}</strong>
            </div>
            <div>
              {vi ? 'Vụ việc chưa giải quyết:' : 'Open dispute:'}{' '}
              <strong>{detail.hasOpenCase ? (vi ? 'Có' : 'Yes') : vi ? 'Không' : 'No'}</strong>
            </div>
          </div>
          {detail.shipmentCancellationSupport && (
            <ShipmentCancellationSupportPanel
              key={detail.shipmentCancellationSupport.id}
              orderId={detail.order.id}
              support={detail.shipmentCancellationSupport}
              vi={vi}
              onReply={(support) =>
                setResult((previous) =>
                  previous.detail?.order.id !== detail.order.id
                    ? previous
                    : {
                        ...previous,
                        detail: {
                          ...previous.detail,
                          order: {
                            ...previous.detail.order,
                            shipmentCancellationNeedsSupport: support.awaitingResponse,
                          },
                          shipmentCancellationSupport: support,
                        },
                      },
                )
              }
            />
          )}
          <div className="sales-tab-content marketplace-order-totals">
            <dl className="sales-reconciliation">
              {[
                [vi ? 'Hóa đơn đối soát' : 'Invoice references', detail.invoiced],
                [vi ? 'Điều chỉnh giảm' : 'Credits', detail.credited],
                [
                  vi ? 'Seller thực thu sau hoàn (gồm cọc)' : 'Net actual seller receipts (including deposits)',
                  detail.confirmedPaid,
                ],
                [vi ? 'Buyer còn phải trả theo đơn' : 'Buyer outstanding on order', detail.outstanding],
              ].map(([label, n]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{money(Number(n), detail.order.currency)}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="sales-grid">
            <FilterableTable vi={vi} searchableColumns={[0, 1]}>
              <thead>
                <tr>
                  {[
                    vi ? 'Hàng hóa' : 'Item',
                    vi ? 'ĐVT' : 'Unit',
                    vi ? 'Đặt' : 'Ordered',
                    vi ? 'Giao' : 'Shipped',
                    vi ? 'Nhận' : 'Received',
                    vi ? 'Đạt còn lại' : 'Net accepted',
                    vi ? 'Trả' : 'Returned',
                    vi ? 'Đóng phần còn lại' : 'Short closed',
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {detail.lines.map((l) => (
                  <tr key={l.lineId}>
                    <td>{l.name}</td>
                    <td>{l.unit}</td>
                    <td>{l.ordered}</td>
                    <td>{l.shipped}</td>
                    <td>{l.received}</td>
                    <td>{l.accepted}</td>
                    <td>{l.returned}</td>
                    <td>{l.closed}</td>
                  </tr>
                ))}
              </tbody>
            </FilterableTable>
          </div>
          <div className="sales-tab-content">
            <h3>{vi ? 'Chứng từ đối soát giao dịch' : 'Transaction evidence'}</h3>
            <p>
              {vi
                ? 'Khoản thu gộp nhiều đơn có thể hiển thị tổng chứng từ; tiền đối soát của đơn ở bảng trên chỉ tính phân bổ của chính đơn này.'
                : 'A payment spanning multiple orders may show its full document amount; reconciled totals above use only this order’s allocations.'}
            </p>
          </div>
          <div className="sales-grid">
            <FilterableTable vi={vi} searchableColumns={[0, 1, 2, 4]}>
              <thead>
                <tr>
                  <th>#</th>
                  <th>{vi ? 'Loại' : 'Type'}</th>
                  <th>{vi ? 'Trạng thái' : 'Status'}</th>
                  <th>{vi ? 'Giá trị chứng từ' : 'Document amount'}</th>
                  <th>{vi ? 'Tham chiếu' : 'Reference'}</th>
                </tr>
              </thead>
              <tbody>
                {detail.documents.map((d) => (
                  <tr key={d.id}>
                    <td>{d.number}</td>
                    <td>{kindLabel(d.kind, vi)}</td>
                    <td>{stateLabel(d.state, vi)}</td>
                    <td className="sales-number">{money(d.amount, detail.order.currency)}</td>
                    <td>{d.externalReference}</td>
                  </tr>
                ))}
              </tbody>
            </FilterableTable>
          </div>
          <CommissionPanel
            orderId={detail.order.id}
            orderNumber={detail.order.number}
            sellerId={detail.order.sellerId}
            admin
            vi={vi}
            onOrderChanged={() => setRetry((value) => value + 1)}
          />
        </article>
      )}
    </section>
  )
}
