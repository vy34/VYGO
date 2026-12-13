import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import FilterableTable from '../../../shared/components/tables/FilterableTable'
import { useEffect, useRef, useState } from 'react'
import { marketplaceApi } from '../api/marketplaceApi'
import type { CommissionPolicy, OrderCommission } from '../api/marketplaceApi'
import { salesError } from '../model/salesLabels'
import '../styles/commission-panel.css'
import CommissionPaymentsPanel from './CommissionPaymentsPanel'
import CommissionCollectionPanel from './CommissionCollectionPanel'
import SalesActionDialog from './SalesActionDialog'

export default function CommissionPanel({
  orderId,
  orderNumber,
  sellerId,
  admin = false,
  vi,
  autoPay,
  onAutoPayHandled,
  onOrderChanged,
  completionRequired = false,
  searchReceipts = true,
}: {
  orderId: string
  orderNumber?: string
  sellerId: string
  admin?: boolean
  vi: boolean
  autoPay?: boolean
  onAutoPayHandled?: () => void
  onOrderChanged?: () => void
  completionRequired?: boolean
  searchReceipts?: boolean
}) {
  const [fee, setFee] = useState<OrderCommission | null>(null)
  const [policies, setPolicies] = useState<CommissionPolicy[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const [rate, setRate] = useState('')
  const [terms, setTerms] = useState('')
  const [proposalOpen, setProposalOpen] = useState(false)
  const key = useRef({ body: '', key: randomUuid() })
  useEffect(() => {
    const c = new AbortController()
    void Promise.all([
      marketplaceApi.orderCommission(orderId, admin, c.signal),
      marketplaceApi.commissionPolicies(sellerId, admin, c.signal),
    ])
      .then(([f, p]) => {
        if (!c.signal.aborted) {
          setFee(f)
          setPolicies(p)
          setError('')
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(salesError(e, vi))
      })
    return () => c.abort()
  }, [orderId, sellerId, admin, retry, vi])
  // Retrying the same command reuses its idempotency key; a different command gets a new one.
  async function run(command: object, call: (requestKey: string) => Promise<unknown>) {
    if (busy) return
    const value = JSON.stringify(command)
    if (key.current.body !== value) key.current = { body: value, key: randomUuid() }
    setBusy(true)
    setError('')
    try {
      await call(key.current.key)
      setRetry((x) => x + 1)
      onOrderChanged?.()
    } catch (e) {
      setError(salesError(e, vi))
    } finally {
      setBusy(false)
    }
  }
  const money = (n: number) =>
    new Intl.NumberFormat(vi ? 'vi' : 'en', { style: 'currency', currency: fee?.currency ?? 'VND' }).format(n)
  const proposalTerms = terms.trim()
  const canPropose = rate !== '' && proposalTerms.length >= 3

  function closeProposal() {
    setProposalOpen(false)
    setError('')
    setRate('')
    setTerms('')
  }

  return (
    <section className="sales-tab-content commission-panel order-commission">
      {error && !proposalOpen && (
        <ToastNotice variant="error">
          {error}
          <button type="button" onClick={() => setRetry((x) => x + 1)}>
            {vi ? 'Tải lại' : 'Refresh'}
          </button>
        </ToastNotice>
      )}
      {!fee && !error && <p role="status">{vi ? 'Đang tải thông tin hoa hồng…' : 'Loading commission details…'}</p>}
      {fee && (
        <>
          {!admin && <CommissionCollectionPanel sellerId={sellerId} admin={false} vi={vi} refreshKey={retry} />}
          {(completionRequired || fee.orderCompleted) && (fee.rate == null || fee.outstanding > 0) && (
            <p className="commission-completion-notice" role="status">
              {vi
                ? 'Tất toán đơn hàng cần có chính sách hoa hồng và xác nhận đã thu đủ phí từ VYGO.'
                : 'Settling the order requires a commission policy and VYGO confirmation of full payment.'}
            </p>
          )}
          <div className="order-commission-overview">
            <section
              className="order-commission-balance"
              aria-label={vi ? 'Phí còn phải trả' : 'Outstanding commission'}
            >
              <span>{vi ? 'Seller còn phải trả VYGO' : 'Seller payable to VYGO'}</span>
              <strong>
                {!fee.orderCompleted
                  ? vi
                    ? 'Chưa phát sinh'
                    : 'Not accrued'
                  : fee.rate == null
                    ? vi
                      ? 'Chưa áp dụng'
                      : 'Not assigned'
                    : money(fee.outstanding)}
              </strong>
              <p className="order-commission-rate">
                {vi ? 'Tỷ lệ của đơn' : 'Order rate'} <b>{fee.rate == null ? '—' : `${fee.rate}%`}</b>
              </p>
            </section>
            <section className="order-commission-breakdown">
              <h4>{vi ? 'Đối soát phí' : 'Commission reconciliation'}</h4>
              <dl>
                {[
                  [vi ? 'Seller thực thu sau hoàn' : 'Net seller receipts', fee.actualCollected],
                  [vi ? 'Hoa hồng phát sinh' : 'Accrued commission', fee.charge],
                  [vi ? 'VYGO đã thu phí' : 'Commission collected', fee.paid],
                  [vi ? 'Phí Seller đã trả dư' : 'Seller commission credit', fee.sellerCredit],
                ].map(([label, n]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{money(Number(n))}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
          {fee.orderCompleted && (
            <CommissionPaymentsPanel
              key={orderId}
              orderId={orderId}
              orderNumber={orderNumber}
              currency={fee.currency}
              outstanding={fee.outstanding}
              sellerId={sellerId}
              admin={admin}
              vi={vi}
              hideEmpty={admin}
              refreshKey={retry}
              autoPay={autoPay}
              onAutoPayHandled={onAutoPayHandled}
              onChanged={() => {
                setRetry((value) => value + 1)
                onOrderChanged?.()
              }}
            />
          )}
          <section className="order-commission-policies">
            <header>
              <h4>{vi ? 'Chính sách hoa hồng' : 'Commission policies'}</h4>
              {admin && (
                <button
                  type="button"
                  data-tone="primary"
                  aria-haspopup="dialog"
                  onClick={() => {
                    setError('')
                    setProposalOpen(true)
                  }}
                >
                  {vi ? 'Đề xuất mới' : 'New proposal'}
                </button>
              )}
            </header>
            {policies.length === 0 && <p>{vi ? 'Chưa có chính sách.' : 'No policies.'}</p>}
            {policies.map((p) => (
              <div className="order-commission-policy" key={p.id}>
                <div className="order-commission-policy-summary">
                  <p>
                    <strong>{p.rate}%</strong> ·{' '}
                    {p.acceptedAt
                      ? vi
                        ? 'Đã chấp nhận'
                        : 'Seller accepted'
                      : vi
                        ? 'Chờ chấp nhận'
                        : 'Awaiting seller acceptance'}
                  </p>
                  {admin && p.terms && (
                    <details className="order-commission-policy-details">
                      <summary>{vi ? 'Điều khoản' : 'Terms'}</summary>
                      <p className="order-commission-policy-terms">{p.terms}</p>
                    </details>
                  )}
                </div>
                {!admin && p.terms && <p className="order-commission-policy-terms">{p.terms}</p>}
                {!admin && !p.acceptedAt && (
                  <button
                    type="button"
                    data-tone="primary"
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          vi
                            ? `Chấp nhận chính sách ${p.rate}% trên tiền thực thu sau hoàn?`
                            : `Accept ${p.rate}% commission on net receipts?`,
                        )
                      )
                        void run({ accept: p.id, admin }, () => marketplaceApi.acceptCommissionPolicy(p.id, admin))
                    }}
                  >
                    {vi ? 'Chấp nhận chính sách' : 'Accept policy'}
                  </button>
                )}
              </div>
            ))}
          </section>
          {!admin && fee.rate == null && policies.some((p) => p.acceptedAt) && (
            <button
              type="button"
              data-tone="primary"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    vi
                      ? 'Áp dụng chính sách đã chấp nhận mới nhất, gồm cả tiền đã thu của đơn này?'
                      : 'Apply the latest accepted policy, including receipts already confirmed for this order?',
                  )
                )
                  void run({ apply: orderId, admin }, (requestKey) =>
                    marketplaceApi.applyCommissionPolicy(orderId, admin, requestKey),
                  )
              }}
            >
              {vi ? 'Áp dụng chính sách cho đơn' : 'Apply accepted policy to order'}
            </button>
          )}
          {admin && proposalOpen && (
            <SalesActionDialog
              modal
              className="commission-policy-dialog"
              label={vi ? 'Đề xuất chính sách hoa hồng' : 'Propose commission policy'}
              busy={busy}
              onClose={closeProposal}
            >
              <div className="sales-action-box">
                <form
                  onSubmit={(event) => {
                    event.preventDefault()
                    if (!canPropose) return
                    const proposal = { sellerId, rate: Number(rate), terms: proposalTerms }
                    void run({ propose: proposal, admin }, async () => {
                      await marketplaceApi.proposeCommissionPolicy(admin, proposal)
                      closeProposal()
                    })
                  }}
                >
                  {error && (
                    <p className="field-error" role="alert">
                      {error}
                    </p>
                  )}
                  <label data-field-size="short">
                    <span>{vi ? 'Tỷ lệ hoa hồng (%)' : 'Commission rate (%)'}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      required
                      min="0"
                      max="100"
                      step="0.000001"
                      value={rate}
                      disabled={busy}
                      onChange={(e) => setRate(e.target.value)}
                    />
                  </label>
                  <label data-field-size="text">
                    <span>{vi ? 'Điều khoản' : 'Commission terms'}</span>
                    <textarea
                      required
                      minLength={3}
                      maxLength={3000}
                      value={terms}
                      disabled={busy}
                      onChange={(e) => setTerms(e.target.value)}
                    />
                  </label>
                  <footer className="sales-action-footer">
                    <button type="button" disabled={busy} onClick={closeProposal}>
                      {vi ? 'Hủy' : 'Cancel'}
                    </button>
                    <button type="submit" data-tone="primary" disabled={busy || !canPropose}>
                      {busy ? (vi ? 'Đang gửi…' : 'Sending…') : vi ? 'Gửi đề xuất' : 'Send proposal'}
                    </button>
                  </footer>
                </form>
              </div>
            </SalesActionDialog>
          )}

          <section className="order-commission-history">
            <h4>{vi ? 'Khoản Seller đã trả VYGO' : 'Seller payments to VYGO'}</h4>
            {fee.receipts.length === 0 ? (
              <p className="order-commission-empty">
                {vi ? 'Chưa ghi nhận khoản thanh toán phí nào.' : 'No commission payments recorded yet.'}
              </p>
            ) : (
              <div
                className="sales-grid"
                role="region"
                aria-label={vi ? 'Thanh toán phí' : 'Commission payments'}
                tabIndex={0}
              >
                <FilterableTable vi={vi} searchableColumns={searchReceipts ? [1, 2] : []}>
                  <thead>
                    <tr>
                      <th>{vi ? 'Thời điểm' : 'Time'}</th>
                      <th>{vi ? 'Số giao dịch' : 'Reference'}</th>
                      <th>{vi ? 'Nguồn xác nhận' : 'Confirmation source'}</th>
                      <th className="sales-number">{vi ? 'Số tiền' : 'Amount'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fee.receipts.map((r, i) => (
                      <tr key={i}>
                        <td>{new Date(r.createdAt).toLocaleString(vi ? 'vi' : 'en')}</td>
                        <td>{r.reference}</td>
                        <td>{r.issuer}</td>
                        <td className="sales-number">{money(r.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </FilterableTable>
              </div>
            )}
          </section>
          {admin && <CommissionCollectionPanel sellerId={sellerId} admin vi={vi} refreshKey={retry} />}
        </>
      )}
    </section>
  )
}
