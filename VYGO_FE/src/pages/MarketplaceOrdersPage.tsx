import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { request } from '../shared/api/client'
import { useLocale } from '../shared/i18n/LocaleProvider'
import { kindLabel, stateLabel, actionLabel, salesError } from '../features/trade/salesApi'
import type { SalesFlow } from '../features/trade/salesApi'
import OverviewIcon from '../shared/components/OverviewIcon'
import ListCount from '../shared/components/ListCount'
import './sales.css'
import CommissionPanel from '../features/trade/CommissionPanel'
import FeeStatementsPanel from '../features/trade/FeeStatementsPanel'

type Order = { id: string; number: string; sellerId: string; buyerId: string; sellerName: string; buyerName: string; currency: string; orderAmount: number; state: string; onHold: boolean; createdAt: string; completedAt: string | null }
type Page = { items: Order[]; page: number; totalCount: number; totalPages: number }
type Detail = { order: Order; lines: SalesFlow['lines']; documents: { id: string; number: string; kind: string; state: string; amount: number; externalReference: string }[]; events: { action: string; message: string; createdAt: string }[]; invoiced: number; credited: number; confirmedPaid: number; outstanding: number; hasOpenCase: boolean }

export default function MarketplaceOrdersPage() {
  const { id } = useParams(); const { locale } = useLocale(); const vi = locale === 'vi'
  const [search, setSearch] = useState(''); const [query, setQuery] = useState(''); const [state, setState] = useState(''); const [page, setPage] = useState(1); const [retry, setRetry] = useState(0)
  const [data, setData] = useState<Page | null>(null); const [detail, setDetail] = useState<Detail | null>(null); const [error, setError] = useState('')
  useEffect(() => {
    const c = new AbortController(); setData(null); setDetail(null); setError('')
    const path = '/api/v1/admin/marketplace/orders'
    const task = id ? request<Detail>(`${path}/${id}`, { signal: c.signal }).then(value => { if (!c.signal.aborted) setDetail(value) }) : request<Page>(`${path}?${new URLSearchParams({ search: query, ...(state ? { state } : {}), page: String(page) })}`, { signal: c.signal }).then(value => { if (!c.signal.aborted) setData(value) })
    void task.catch(e => { if (!c.signal.aborted) setError(salesError(e, vi)) }); return () => c.abort()
  }, [id, query, state, page, retry, vi])
  const money = (n: number, currency: string) => new Intl.NumberFormat(locale, { style: 'currency', currency }).format(n)
  const status = (o: Order) => o.completedAt ? (vi ? 'Hoàn tất' : 'Completed') : o.onHold ? (vi ? 'Đang treo / Có vụ việc' : 'On hold') : stateLabel(o.state, vi)
  return <section className={`sales-page${!id ? ' list-page' : ''}`}>
    <header className="sales-heading"><h1><OverviewIcon name="briefcase" size={22} />{vi ? 'Quản trị sàn · Theo dõi đơn hàng' : 'Marketplace · Order oversight'}</h1><p>{vi ? 'Theo dõi giao dịch Buyer–Seller và căn cứ đối soát doanh thu của sàn.' : 'Monitor buyer–seller transactions and marketplace revenue evidence.'}</p></header>
    <div className="sales-toolbar"><Link to="/admin">{vi ? 'Quản trị' : 'Admin'}</Link>{id && <Link to="/admin/orders">{vi ? 'Danh sách đơn' : 'Order register'}</Link>}{!id && <ListCount total={data?.totalCount} shown={data?.items.length} />}<button type="button" onClick={() => setRetry(x => x + 1)}><OverviewIcon name="refresh" size={16} />{vi ? 'Tải lại' : 'Refresh'}</button></div>
    {error && <p className="sales-error" role="alert">{error}</p>}
    {!data && !detail && !error && <p role="status">{vi ? 'Đang tải…' : 'Loading…'}</p>}
    <p className="sales-notice">{vi ? 'Hoa hồng VYGO tính trên tiền Seller thực thu sau hoàn. Buyer trả Seller trực tiếp; Seller trả phí sàn riêng cho VYGO.' : 'VYGO commission is based on seller receipts net of refunds. Buyers pay sellers directly; sellers pay marketplace fees separately.'}</p>
    {!id && <form className="sales-filters" onSubmit={e => { e.preventDefault(); setQuery(search); setPage(1) }}><label data-field-size="standard">{vi ? 'Số đơn / Seller / Buyer' : 'Order / Seller / Buyer'}<input maxLength={200} value={search} onChange={e => setSearch(e.target.value)} /></label><button><OverviewIcon name="search" size={16} />{vi ? 'Tìm' : 'Search'}</button></form>}
    {data && <><div className="sales-grid"><table><thead><tr>{['#', 'Seller', 'Buyer', vi ? 'Giá trị đơn' : 'Order value', vi ? 'Trạng thái' : 'Status', vi ? 'Ngày lập' : 'Created'].map(h => <th key={h}>{h}</th>)}</tr><tr className="list-column-filters"><td colSpan={4} /><td><select aria-label={vi ? 'Trạng thái đơn' : 'Order status'} value={state} onChange={e => { setState(e.target.value); setPage(1) }}><option value="">{vi ? 'Tất cả đơn đã chốt' : 'All committed orders'}</option><option value="AwaitingSeller">{vi ? 'Chờ người bán xác nhận' : 'Awaiting seller'}</option><option value="Approved">{vi ? 'Chờ người mua chấp nhận lại' : 'Awaiting buyer acceptance'}</option><option value="Cancelled">{vi ? 'Đã hủy trước xác nhận' : 'Cancelled before confirmation'}</option><option value="Declined">{vi ? 'Đã từ chối' : 'Declined'}</option><option value="Accepted">{vi ? 'Đang thực hiện' : 'In progress'}</option><option value="Closed">{vi ? 'Đã đóng, chưa hoàn tất' : 'Closed, not completed'}</option><option value="Completed">{vi ? 'Hoàn tất' : 'Completed'}</option><option value="OnHold">{vi ? 'Đang treo' : 'On hold'}</option></select></td><td /></tr></thead><tbody>{data.items.map(o => <tr key={o.id}><td><Link to={`/admin/orders/${o.id}`}>{o.number}</Link></td><td>{o.sellerName}</td><td>{o.buyerName}</td><td className="sales-number">{money(o.orderAmount, o.currency)}</td><td><span className="sales-state" data-state={o.completedAt ? 'Completed' : o.onHold ? 'OnHold' : o.state}>{status(o)}</span></td><td>{new Date(o.createdAt).toLocaleDateString(locale)}</td></tr>)}</tbody></table></div>{data.totalCount === 0 && <p>{vi ? 'Chưa có đơn phù hợp.' : 'No matching orders.'}</p>}<div className="sales-pagination"><span>{data.totalCount} · {page}/{Math.max(1, data.totalPages)}</span><button disabled={page <= 1} onClick={() => setPage(x => x - 1)}>←</button><button disabled={page >= data.totalPages} onClick={() => setPage(x => x + 1)}>→</button></div></>}
    {detail && <article className="sales-document"><h2>{detail.order.number} · {status(detail.order)}</h2><div className="sales-header-fields"><div>Seller: <strong>{detail.order.sellerName}</strong></div><div>Buyer: <strong>{detail.order.buyerName}</strong></div><div>{vi ? 'Giá trị đơn:' : 'Order value:'} <strong>{money(detail.order.orderAmount, detail.order.currency)}</strong></div><div>{vi ? 'Vụ việc chưa giải quyết:' : 'Open dispute:'} <strong>{detail.hasOpenCase ? (vi ? 'Có' : 'Yes') : (vi ? 'Không' : 'No')}</strong></div></div>
      <div className="sales-tab-content"><dl className="sales-reconciliation">{[[vi ? 'Hóa đơn đối soát' : 'Invoice references', detail.invoiced], [vi ? 'Điều chỉnh giảm' : 'Credits', detail.credited], [vi ? 'Seller thực thu sau hoàn (gồm cọc)' : 'Net actual seller receipts (including deposits)', detail.confirmedPaid], [vi ? 'Buyer còn phải trả theo đơn' : 'Buyer outstanding on order', detail.outstanding]].map(([label, n]) => <div key={label}><dt>{label}</dt><dd>{money(Number(n), detail.order.currency)}</dd></div>)}</dl></div>
      <div className="sales-grid"><table><thead><tr>{[vi ? 'Hàng hóa' : 'Item', vi ? 'ĐVT' : 'Unit', vi ? 'Đặt' : 'Ordered', vi ? 'Giao' : 'Shipped', vi ? 'Nhận' : 'Received', vi ? 'Đạt còn lại' : 'Net accepted', vi ? 'Trả' : 'Returned', vi ? 'Đóng phần còn lại' : 'Short closed'].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{detail.lines.map(l => <tr key={l.lineId}><td>{l.name}</td><td>{l.unit}</td><td>{l.ordered}</td><td>{l.shipped}</td><td>{l.received}</td><td>{l.accepted}</td><td>{l.returned}</td><td>{l.closed}</td></tr>)}</tbody></table></div>
      <div className="sales-tab-content"><h3>{vi ? 'Chứng từ đối soát giao dịch' : 'Transaction evidence'}</h3><p>{vi ? 'Khoản thu gộp nhiều đơn có thể hiển thị tổng chứng từ; tiền đối soát của đơn ở bảng trên chỉ tính phân bổ của chính đơn này.' : 'A payment spanning multiple orders may show its full document amount; reconciled totals above use only this order’s allocations.'}</p></div>
      <div className="sales-grid"><table><thead><tr><th>#</th><th>{vi ? 'Loại' : 'Type'}</th><th>{vi ? 'Trạng thái' : 'Status'}</th><th>{vi ? 'Giá trị chứng từ' : 'Document amount'}</th><th>{vi ? 'Tham chiếu' : 'Reference'}</th></tr></thead><tbody>{detail.documents.map(d => <tr key={d.id}><td>{d.number}</td><td>{kindLabel(d.kind, vi)}</td><td>{stateLabel(d.state, vi)}</td><td className="sales-number">{money(d.amount, detail.order.currency)}</td><td>{d.externalReference}</td></tr>)}</tbody></table></div>
      <CommissionPanel orderId={detail.order.id} sellerId={detail.order.sellerId} admin vi={vi} />
      <FeeStatementsPanel seller={detail.order.sellerId} admin vi={vi} />
      <div className="sales-tab-content"><h3>{vi ? 'Lịch sử giao dịch chia sẻ' : 'Shared transaction history'}</h3>{detail.events.map((e, i) => <p key={i}>{new Date(e.createdAt).toLocaleString(locale)} · <strong>{actionLabel(e.action, vi)}</strong> · {e.message}</p>)}</div>
    </article>}
  </section>
}
