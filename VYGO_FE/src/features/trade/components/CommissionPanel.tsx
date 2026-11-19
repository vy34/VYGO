import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import FilterableTable from '../../../shared/components/tables/FilterableTable'
import { useEffect, useRef, useState } from 'react'
import { request } from '../../../shared/api/client'
import { salesError } from '../api/salesApi'
import '../styles/commission-panel.css'
import CommissionPaymentsPanel from './CommissionPaymentsPanel'

type Policy = { id: string; rate: number; terms: string; acceptedAt: string | null }
type Fee = { currency: string; rate: number | null; actualCollected: number; charge: number; paid: number; outstanding: number; sellerCredit: number; entries: { baseChange: number; chargeChange: number; reason: string; createdAt: string }[]; receipts: { amount: number; reference: string; issuer: string; createdAt: string }[] }
export default function CommissionPanel({ orderId, orderNumber, sellerId, admin = false, vi, autoPay, onAutoPayHandled, onOrderChanged, completionRequired = false }: { orderId: string; orderNumber?: string; sellerId: string; admin?: boolean; vi: boolean; autoPay?: boolean; onAutoPayHandled?: () => void; onOrderChanged?: () => void; completionRequired?: boolean }) {
  const [fee, setFee] = useState<Fee | null>(null); const [policies, setPolicies] = useState<Policy[]>([]); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [retry, setRetry] = useState(0)
  const [rate, setRate] = useState(''); const [terms, setTerms] = useState('')
  const key = useRef({ body: '', key: crypto.randomUUID() }); const prefix = admin ? '/api/v1/admin/marketplace' : '/api/v1/marketplace'
  useEffect(() => {
    const c = new AbortController()
    void Promise.all([request<Fee>(`${prefix}/orders/${orderId}/commission`, { signal: c.signal }), request<Policy[]>(admin ? `${prefix}/sellers/${sellerId}/commission-policies` : `${prefix}/commission-policies`, { signal: c.signal })]).then(([f, p]) => { if (!c.signal.aborted) { setFee(f); setPolicies(p); setError('') } }).catch(e => { if (!c.signal.aborted) setError(salesError(e, vi)) })
    return () => c.abort()
  }, [orderId, sellerId, prefix, admin, retry, vi])
  async function run(path: string, body: object, keyed = false) {
    if (busy) return
    const value = JSON.stringify({ path, body }); if (key.current.body !== value) key.current = { body: value, key: crypto.randomUUID() }
    setBusy(true); setError('')
    try { await request(path, { method: 'POST', body: keyed ? { ...body, requestKey: key.current.key } : body }); setRetry(x => x + 1) } catch (e) { setError(salesError(e, vi)) } finally { setBusy(false) }
  }
  const money = (n: number) => new Intl.NumberFormat(vi ? 'vi' : 'en', { style: 'currency', currency: fee?.currency ?? 'VND' }).format(n)
  return <section className="sales-tab-content commission-panel order-commission">
    {error && <ToastNotice variant="error">{error}<button type="button" onClick={() => setRetry(x => x + 1)}>{vi ? 'Tải lại' : 'Refresh'}</button></ToastNotice>}
    {!fee && !error && <p role="status">{vi ? 'Đang tải thông tin hoa hồng…' : 'Loading commission details…'}</p>}
    {fee && <>
      {completionRequired && <p className="commission-completion-notice" role="status">{vi ? 'Đơn hàng chưa hoàn tất. VYGO cần xác nhận đã thu đủ hoa hồng; gửi minh chứng thanh toán chưa phải là hoàn tất.' : 'This order is not completed. VYGO must confirm full receipt of commission; submitting proof does not complete the order.'}</p>}
      <div className="order-commission-overview">
        <section className="order-commission-balance" aria-label={vi ? 'Phí còn phải trả' : 'Outstanding commission'}>
          <span>{vi ? 'Seller còn phải trả VYGO' : 'Seller payable to VYGO'}</span>
          <strong>{fee.rate == null ? (vi ? 'Chưa áp dụng' : 'Not assigned') : money(fee.outstanding)}</strong>
          <p className="order-commission-rate">{vi ? 'Tỷ lệ của đơn' : 'Order rate'} <b>{fee.rate == null ? '—' : `${fee.rate}%`}</b></p>
        </section>
        <section className="order-commission-breakdown"><h4>{vi ? 'Đối soát phí' : 'Commission reconciliation'}</h4>
          <dl>{[[vi ? 'Seller thực thu sau hoàn' : 'Net seller receipts', fee.actualCollected], [vi ? 'Hoa hồng phát sinh' : 'Accrued commission', fee.charge], [vi ? 'VYGO đã thu phí' : 'Commission collected', fee.paid], [vi ? 'Phí Seller đã trả dư' : 'Seller commission credit', fee.sellerCredit]].map(([label, n]) => <div key={label}><dt>{label}</dt><dd>{money(Number(n))}</dd></div>)}</dl>
        </section>
      </div>
      <p className="order-commission-basis">{vi ? 'Hoa hồng tính trên thực thu sau hoàn, gồm cọc đã xác nhận. Phân bổ cọc không được tính thu thêm lần nữa.' : 'Commission is based on receipts after refunds, including confirmed deposits. Allocating a deposit does not count it twice.'}</p>
      <CommissionPaymentsPanel key={orderId} orderId={orderId} orderNumber={orderNumber} currency={fee.currency} outstanding={fee.outstanding} sellerId={sellerId} admin={admin} vi={vi} refreshKey={retry} autoPay={autoPay} onAutoPayHandled={onAutoPayHandled} onChanged={() => { setRetry(value => value + 1); onOrderChanged?.() }} />
      {fee.rate != null && fee.rate > 0 && fee.actualCollected === 0 && fee.charge === 0 && <p className="order-commission-zero">{vi ? 'Thực thu sau hoàn đang bằng 0 nên chưa phát sinh hoa hồng. Phí được tính khi khoản thanh toán hoặc tiền cọc đã được xác nhận nhận.' : 'Net receipts are zero, so no commission has accrued. Commission is calculated on confirmed payments and deposits.'}</p>}
      {fee.rate == null && <p className="sales-notice">{vi ? 'Chưa áp dụng tỷ lệ cho đơn, chưa ghi nhận phí. Đây không phải miễn phí. Seller cần chấp nhận chính sách.' : 'No order rate or fees assigned. This does not mean free commission. Seller acceptance is required.'}</p>}
      <section className="order-commission-policies"><h4>{vi ? 'Chính sách hoa hồng' : 'Commission policies'}</h4>{policies.length === 0 && <p>{vi ? 'Chưa có chính sách.' : 'No policies.'}</p>}{policies.map(p => <div className="sales-case" key={p.id}><strong>{p.rate}% · {p.acceptedAt ? (vi ? 'Seller đã chấp nhận' : 'Seller accepted') : (vi ? 'Chờ Seller chấp nhận' : 'Awaiting seller acceptance')}</strong><p>{p.terms}</p>{!admin && !p.acceptedAt && <button type="button" data-tone="primary" disabled={busy} onClick={() => { if (window.confirm(vi ? `Chấp nhận chính sách ${p.rate}% trên tiền thực thu sau hoàn?` : `Accept ${p.rate}% commission on net receipts?`)) void run(`${prefix}/commission-policies/${p.id}/accept`, {}) }}>{vi ? 'Chấp nhận chính sách' : 'Accept policy'}</button>}</div>)}</section>
      {!admin && fee.rate == null && policies.some(p => p.acceptedAt) && <button type="button" data-tone="primary" disabled={busy} onClick={() => { if (window.confirm(vi ? 'Áp dụng chính sách đã chấp nhận mới nhất, gồm cả tiền đã thu của đơn này?' : 'Apply the latest accepted policy, including receipts already confirmed for this order?')) void run(`${prefix}/orders/${orderId}/commission-policy`, {}, true) }}>{vi ? 'Áp dụng chính sách cho đơn' : 'Apply accepted policy to order'}</button>}
      {admin && <details className="order-commission-details"><summary>{vi ? 'Đề xuất chính sách mới cho Seller' : 'Propose seller commission policy'}</summary><p>{vi ? 'Đơn đã có chính sách giữ nguyên tỷ lệ. Chính sách mới cần Seller chấp nhận.' : 'Existing order rates stay fixed. New policies require seller acceptance.'}</p><label data-field-size="short"><span>{vi ? 'Tỷ lệ (%)' : 'Rate (%)'}</span><input type="number" min="0" max="100" step="0.000001" value={rate} onChange={e => setRate(e.target.value)} /></label><label data-field-size="text"><span>{vi ? 'Điều khoản phí sàn' : 'Commission terms'}</span><textarea maxLength={3000} value={terms} onChange={e => setTerms(e.target.value)} /></label><button type="button" data-tone="primary" disabled={busy || rate === '' || terms.trim().length < 3} onClick={() => void run(`${prefix}/commission-policies`, { sellerId, rate: Number(rate), terms })}>{vi ? 'Đề xuất chính sách' : 'Propose policy'}</button></details>}

      <section className="order-commission-history"><h4>{vi ? 'Lịch sử phát sinh & điều chỉnh' : 'Accruals & adjustments'}</h4>
        {fee.entries.length === 0 ? <p className="order-commission-empty">{vi ? 'Chưa có phát sinh hoa hồng cho đơn hàng này.' : 'No commission accruals for this order yet.'}</p> : <div className="sales-grid" role="region" aria-label={vi ? 'Lịch sử hoa hồng' : 'Commission history'} tabIndex={0}><FilterableTable vi={vi} searchableColumns={[3]}><thead><tr><th>{vi ? 'Thời điểm' : 'Time'}</th><th className="sales-number">{vi ? 'Thay đổi thực thu' : 'Receipts change'}</th><th className="sales-number">{vi ? 'Thay đổi phí' : 'Fee change'}</th><th>{vi ? 'Căn cứ' : 'Evidence'}</th></tr></thead><tbody>{fee.entries.map((e, i) => <tr key={i}><td>{new Date(e.createdAt).toLocaleString(vi ? 'vi' : 'en')}</td><td className="sales-number">{money(e.baseChange)}</td><td className="sales-number">{money(e.chargeChange)}</td><td>{e.reason}</td></tr>)}</tbody></FilterableTable></div>}
      </section>
      <section className="order-commission-history"><h4>{vi ? 'Khoản Seller đã trả VYGO' : 'Seller payments to VYGO'}</h4>
        {fee.receipts.length === 0 ? <p className="order-commission-empty">{vi ? 'Chưa ghi nhận khoản thanh toán phí nào.' : 'No commission payments recorded yet.'}</p> : <div className="sales-grid" role="region" aria-label={vi ? 'Thanh toán phí' : 'Commission payments'} tabIndex={0}><FilterableTable vi={vi} searchableColumns={[1, 2]}><thead><tr><th>{vi ? 'Thời điểm' : 'Time'}</th><th>{vi ? 'Số giao dịch' : 'Reference'}</th><th>{vi ? 'Nguồn xác nhận' : 'Confirmation source'}</th><th className="sales-number">{vi ? 'Số tiền' : 'Amount'}</th></tr></thead><tbody>{fee.receipts.map((r, i) => <tr key={i}><td>{new Date(r.createdAt).toLocaleString(vi ? 'vi' : 'en')}</td><td>{r.reference}</td><td>{r.issuer}</td><td className="sales-number">{money(r.amount)}</td></tr>)}</tbody></FilterableTable></div>}
      </section>
    </>}
  </section>
}
