import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import FilterableTable from '../../../shared/components/tables/FilterableTable'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { salesApi, salesError, kindLabel, stateLabel, isCash } from '../api/salesApi'
import type { SalesDoc, SalesFlow } from '../api/salesApi'

export function SalesFlowPanel({ doc, base, vi, onChange }: { doc: SalesDoc; base: string; vi: boolean; onChange: (value: SalesDoc) => void }) {
  const [flow, setFlow] = useState<SalesFlow | null>(null); const [error, setError] = useState(''); const [retry, setRetry] = useState(0)
  const [command, setCommand] = useState<{ action: string; caseId?: string } | null>(null); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false)
  const request = useRef({ payload: '', key: crypto.randomUUID() })
  useEffect(() => {
    const c = new AbortController()
    void salesApi.flow(doc.id, c.signal).then(value => { if (!c.signal.aborted) { setFlow(value); setError('') } }).catch(e => { if (!c.signal.aborted) setError(salesError(e, vi)) })
    return () => c.abort()
  }, [doc.id, doc.version, retry, vi])
  const money = (n: number) => new Intl.NumberFormat(vi ? 'vi' : 'en', { style: 'currency', currency: doc.currency }).format(n)
  const choose = (action: string, caseId?: string) => { setCommand({ action, caseId }); setMessage('') }
  return <section className="sales-tab-content sales-flow">
    {error && <ToastNotice variant="error">{error}</ToastNotice>}
    {!flow && !error && <p role="status">{vi ? 'Đang đối soát…' : 'Reconciling…'}</p>}
    <div className="flow-dashboard"><div className="flow-financials">
      {doc.kind === 'Order' && doc.money && <section className="order-money-overview" aria-label={vi ? 'Tổng quan thanh toán' : 'Payment overview'}>
        <h4>{vi ? 'Thanh toán đơn hàng' : 'Order payment'}</h4><dl className="order-money-primary">{[
          [vi ? 'Giá trị đơn hàng' : 'Order amount', doc.money.expected],
          [vi ? 'Thực thu sau hoàn' : 'Net actual receipts', doc.money.netReceived],
          [vi ? 'Buyer còn phải trả' : 'Buyer outstanding', doc.money.outstanding]
        ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{money(Number(value))}</dd></div>)}</dl>
        <section className="order-money-breakdown"><h4>{vi ? 'Chi tiết đối soát thanh toán' : 'Payment reconciliation details'}</h4><dl>{[
          [vi ? 'Khai báo chờ xác nhận' : 'Pending declarations', doc.money.declaredPending],
          [vi ? 'Seller đã xác nhận nhận' : 'Confirmed received', doc.money.received],
          [vi ? 'Đã hoàn' : 'Refunded', doc.money.refunded],
          [vi ? 'Thu dư cần xử lý' : 'Overpayment', doc.money.overpaid]
        ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{money(Number(value))}</dd></div>)}</dl></section>
      </section>}
      {flow && <section className="flow-money"><h4>{vi ? 'Đối soát hóa đơn' : 'Invoice reconciliation'}</h4>
      <dl className="flow-money-list"><dt>{vi ? 'Hóa đơn' : 'Invoiced'}</dt><dd>{money(flow.invoiced)}</dd><dt>{vi ? 'Điều chỉnh giảm' : 'Credited'}</dt><dd>{money(flow.credited)}</dd><dt>{vi ? 'Thực thu sau hoàn' : 'Confirmed net paid'}</dt><dd>{money(flow.paid)}</dd><dt>{vi ? 'Còn phải thu' : 'Outstanding'}</dt><dd>{money(flow.outstanding)}</dd><dt>{vi ? 'Phần chưa phân bổ hóa đơn (tham khảo)' : 'Not allocated to invoices (reference)'}</dt><dd>{money(flow.unallocated)}</dd></dl>
      </section>}
    </div></div>
    {flow && <>
      {flow.orderId !== doc.id && <p><Link to={`${base}/${flow.orderId}`}>{vi ? 'Mở đơn hàng' : 'Open order'}</Link></p>}
      <h4>{vi ? 'Tiến độ giao nhận theo mặt hàng' : 'Fulfillment by item'}</h4>
      <div className="sales-grid"><FilterableTable vi={vi} searchableColumns={[0, 1]}><thead><tr>{[vi ? 'Mặt hàng' : 'Item', vi ? 'ĐVT' : 'Unit', vi ? 'Đặt' : 'Ordered', vi ? 'Đã giao' : 'Shipped', vi ? 'Đã nhận' : 'Received', vi ? 'Đạt còn lại' : 'Net accepted', vi ? 'Đã trả' : 'Returned', vi ? 'Đóng phần còn lại' : 'Short closed', vi ? 'Lượng hóa đơn' : 'Invoiced'].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{flow.lines.map(l => <tr key={l.lineId}><td>{l.name}</td><td>{l.unit}</td><td>{l.ordered}</td><td>{l.shipped}</td><td>{l.received}</td><td>{l.accepted}</td><td>{l.returned}</td><td>{l.closed}</td><td>{l.invoiced}</td></tr>)}</tbody></FilterableTable></div>

      <section className="flow-evidence"><h4>{vi ? 'Các bước thực hiện & bằng chứng' : 'Fulfillment & evidence'}</h4><div className="sales-grid"><FilterableTable vi={vi} searchableColumns={[0, 1, 2]}><thead><tr><th>{vi ? 'Chứng từ' : 'Document'}</th><th>{vi ? 'Loại' : 'Type'}</th><th>{vi ? 'Trạng thái' : 'Status'}</th><th>{vi ? 'Số tiền' : 'Amount'}</th></tr></thead><tbody>{flow.documents.map(d => <tr key={d.id}><td><Link to={`${base}/${d.id}`}>{d.number}</Link></td><td>{kindLabel(d.kind, vi)}</td><td>{d.completedAt ? (vi ? 'Đã hoàn tất' : 'Completed') : stateLabel(d.state, vi)}</td><td className="sales-number">{money(isCash(d.kind) ? d.paidAmount : d.total)}</td></tr>)}</tbody></FilterableTable></div></section>
      <h4>{vi ? 'Vụ việc & phương án xử lý' : 'Disputes & resolutions'}</h4>
      {flow.cases.length === 0 && <p>{vi ? 'Chưa có vụ việc.' : 'No disputes.'}</p>}
      {flow.cases.map(c => <div className="sales-case" key={c.id}><strong>{c.state === 'Resolved' ? (vi ? 'Đã giải quyết' : 'Resolved') : c.state === 'Proposed' ? (vi ? 'Chờ bên còn lại xác nhận' : 'Awaiting counterparty') : (vi ? 'Đang xử lý' : 'Open')}</strong><p>{c.reason}</p><p>{c.resolution}</p>{flow.canManageCases && flow.orderId === doc.id && c.allowedActions.map(a => <button type="button" key={a} onClick={() => choose(a, c.id)}>{a === 'Propose' ? (vi ? 'Đề xuất phương án' : 'Propose resolution') : a === 'Accept' ? (vi ? 'Chấp nhận phương án' : 'Accept resolution') : (vi ? 'Yêu cầu xử lý lại' : 'Reject resolution')}</button>)}</div>)}
      {flow.canManageCases && flow.orderId === doc.id && !command && <button type="button" onClick={() => choose('Open')}>{vi ? 'Mở vụ việc / Khiếu nại' : 'Open a dispute'}</button>}
      {command && <div className="sales-action-box"><p>{vi ? 'Vụ việc giữ đơn ở trạng thái treo cho đến khi hai bên thống nhất phương án. Tải bằng chứng tại tab Tệp đính kèm của đơn hàng.' : 'A dispute holds the order until both parties accept a resolution. Add evidence in the order Attachments tab.'}</p><label data-field-size="text"><span>{vi ? 'Nội dung / Phương án' : 'Reason / Resolution'}</span><textarea minLength={3} maxLength={3000} value={message} onChange={e => setMessage(e.target.value)} /></label><button type="button" disabled={busy || message.trim().length < 3} onClick={() => {
        const payload = JSON.stringify({ id: doc.id, version: doc.version, ...command, message }); if (request.current.payload !== payload) request.current = { payload, key: crypto.randomUUID() }
        setBusy(true); void salesApi.dispute(doc, command.action, message, request.current.key, command.caseId).then(value => { onChange(value); setCommand(null); setRetry(x => x + 1) }).catch(e => setError(salesError(e, vi))).finally(() => setBusy(false))
      }}>{busy ? '…' : vi ? 'Xác nhận thao tác' : 'Confirm action'}</button><button type="button" disabled={busy} onClick={() => setCommand(null)}>{vi ? 'Hủy' : 'Cancel'}</button></div>}
    </>}
  </section>
}
