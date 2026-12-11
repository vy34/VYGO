import { randomUuid } from '../../../shared/lib/randomUuid'
import OrderFulfillment from './OrderFulfillment'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { salesApi } from '../api/salesApi'
import { isCash } from '../api/salesTypes'
import { salesError, kindLabel, stateLabel } from '../model/salesLabels'
import type { SalesDoc, SalesFlow } from '../api/salesTypes'

export function SalesFlowPanel({
  doc,
  base,
  vi,
  onChange,
  casesOnly = false,
}: {
  doc: SalesDoc
  base: string
  vi: boolean
  onChange: (value: SalesDoc) => void
  casesOnly?: boolean
}) {
  const [flow, setFlow] = useState<SalesFlow | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [command, setCommand] = useState<{ action: string; caseId?: string } | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [priceReduction, setPriceReduction] = useState(0)
  const [acceptRejectedGoods, setAcceptRejectedGoods] = useState(false)
  const request = useRef({ payload: '', key: randomUuid() })
  useEffect(() => {
    const c = new AbortController()
    setFlow(null)
    setError('')
    void salesApi
      .flow(doc.id, c.signal)
      .then((value) => {
        if (!c.signal.aborted) {
          setFlow(value)
          setError('')
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(salesError(e, vi))
      })
    return () => c.abort()
  }, [doc, retry, vi])
  const money = (n: number) =>
    new Intl.NumberFormat(vi ? 'vi' : 'en', { style: 'currency', currency: doc.currency }).format(n)
  const reportMissing = casesOnly && doc.isBuyer && doc.operations?.receiptOverdue
  const reportLate = casesOnly && doc.isBuyer && flow?.documents.some((document) => document.shipment?.isLate)
  const choose = (action: string, caseId?: string, reason = '') => {
    setCommand({ action, caseId })
    setMessage(reason)
    setPriceReduction(0)
    setAcceptRejectedGoods(false)
  }
  if (casesOnly && !reportMissing && !reportLate && !command && !flow?.cases.length && !error) return null
  return (
    <section className="sales-tab-content sales-flow">
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {!flow && !error && <p role="status">{vi ? 'Đang đối soát…' : 'Reconciling…'}</p>}
      {flow && (
        <>
          {!casesOnly && (
            <>
              {doc.kind === 'Order' && (
                <OrderFulfillment
                  key={`${doc.id}-${doc.version}`}
                  doc={doc}
                  flow={flow}
                  base={base}
                  vi={vi}
                  onChange={onChange}
                />
              )}
              {flow.orderId !== doc.id && (
                <p>
                  <Link to={`${base}/${flow.orderId}`}>{vi ? 'Mở đơn hàng' : 'Open order'}</Link>
                </p>
              )}
              <section className="order-reconciliation">
                <h4>{vi ? 'Tiến độ giao nhận theo mặt hàng' : 'Fulfillment by item'}</h4>
                <div className="sales-grid">
                  <table>
                    <thead>
                      <tr>
                        {[
                          vi ? 'Mặt hàng' : 'Item',
                          vi ? 'ĐVT' : 'Unit',
                          vi ? 'Đặt' : 'Ordered',
                          vi ? 'Đã giao' : 'Shipped',
                          vi ? 'Đã nhận' : 'Received',
                          vi ? 'Đạt còn lại' : 'Net accepted',
                          vi ? 'Đã trả' : 'Returned',
                          vi ? 'Đóng phần còn lại' : 'Short closed',
                        ].map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {flow.lines.map((l) => (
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
                  </table>
                </div>

                <section className="flow-evidence">
                  <h4>{vi ? 'Các bước thực hiện & bằng chứng' : 'Fulfillment & evidence'}</h4>
                  <div className="sales-grid">
                    <table>
                      <thead>
                        <tr>
                          <th>{vi ? 'Chứng từ' : 'Document'}</th>
                          <th>{vi ? 'Loại' : 'Type'}</th>
                          <th>{vi ? 'Trạng thái' : 'Status'}</th>
                          <th>{vi ? 'Số tiền' : 'Amount'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {flow.documents
                          .filter((d) => !['Invoice', 'Credit'].includes(d.kind))
                          .map((d) => (
                            <tr key={d.id}>
                              <td>
                                <Link to={`${base}/${d.id}`}>{d.number}</Link>
                              </td>
                              <td>{kindLabel(d.kind, vi)}</td>
                              <td>
                                {d.completedAt
                                  ? vi
                                    ? 'Đã hoàn thành giao dịch'
                                    : 'Trade completed'
                                  : stateLabel(d.state, vi)}
                              </td>
                              <td className="sales-number">{money(isCash(d.kind) ? d.paidAmount : d.total)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </section>
            </>
          )}
          {(flow.cases.length > 0 || command) && <h4>{vi ? 'Vụ việc & phương án xử lý' : 'Disputes & resolutions'}</h4>}
          {flow.cases.map((c) => (
            <div className="sales-case" key={c.id}>
              <strong>
                {c.state === 'Resolved'
                  ? vi
                    ? 'Đã giải quyết'
                    : 'Resolved'
                  : c.state === 'Proposed'
                    ? vi
                      ? 'Chờ bên còn lại xác nhận'
                      : 'Awaiting counterparty'
                    : vi
                      ? 'Đang xử lý'
                      : 'Open'}
              </strong>
              <p>{c.reason}</p>
              <p>{c.resolution}</p>
              {(c.priceReduction ?? 0) > 0 && (
                <p>
                  {vi ? 'Giảm tiền phải trả' : 'Agreed price reduction'}: {money(c.priceReduction ?? 0)}
                </p>
              )}
              {c.acceptRejectedGoods && (
                <p>
                  {vi
                    ? 'Chấp nhận các phần hàng không đạt đã ghi nhận trước khi đồng ý phương án.'
                    : 'Accept recorded rejected goods under this resolution.'}
                </p>
              )}
              {flow.canManageCases &&
                flow.orderId === doc.id &&
                c.allowedActions.map((a) => (
                  <button type="button" key={a} onClick={() => choose(a, c.id)}>
                    {a === 'Propose'
                      ? vi
                        ? 'Đề xuất phương án'
                        : 'Propose resolution'
                      : a === 'Accept'
                        ? vi
                          ? 'Chấp nhận phương án'
                          : 'Accept resolution'
                        : vi
                          ? 'Yêu cầu xử lý lại'
                          : 'Reject resolution'}
                  </button>
                ))}
            </div>
          ))}
          {flow.canManageCases &&
            flow.orderId === doc.id &&
            !command &&
            (!casesOnly || ((reportMissing || reportLate) && !flow.cases.some((c) => c.state !== 'Resolved'))) && (
              <button
                type="button"
                onClick={() =>
                  choose(
                    'Open',
                    undefined,
                    reportMissing
                      ? vi
                        ? 'Chưa nhận được hàng'
                        : 'Goods not received'
                      : reportLate
                        ? vi
                          ? 'Bên bán giao hàng trễ hạn'
                          : 'Seller shipped late'
                        : '',
                  )
                }
              >
                {reportMissing
                  ? vi
                    ? 'Báo chưa nhận được hàng'
                    : 'Report goods not received'
                  : reportLate
                    ? vi
                      ? 'Mở vụ việc giao trễ'
                      : 'Report late shipment'
                    : vi
                      ? 'Mở vụ việc / Khiếu nại'
                      : 'Open a dispute'}
              </button>
            )}
          {command && (
            <div className="sales-action-box">
              <p>
                {vi
                  ? 'Vụ việc giữ đơn ở trạng thái treo cho đến khi hai bên thống nhất phương án. Tải bằng chứng tại tab Tệp đính kèm của đơn hàng.'
                  : 'A dispute holds the order until both parties accept a resolution. Add evidence in the order Attachments tab.'}
              </p>
              {command.action === 'Propose' && (
                <>
                  <label data-field-size="short">
                    <span>{vi ? 'Số tiền giảm (nếu có)' : 'Price reduction (optional)'}</span>
                    <input
                      type="number"
                      min={0}
                      max={doc.money?.expected ?? doc.total}
                      step={doc.currency === 'VND' ? 1 : 0.01}
                      value={priceReduction}
                      onChange={(e) => setPriceReduction(Number(e.target.value))}
                    />
                  </label>
                  <label className="sales-check">
                    <input
                      type="checkbox"
                      checked={acceptRejectedGoods}
                      onChange={(e) => setAcceptRejectedGoods(e.target.checked)}
                    />
                    <span>
                      {vi
                        ? 'Chấp nhận phần hàng không đạt đã ghi nhận, theo phương án này'
                        : 'Accept recorded rejected goods under this resolution'}
                    </span>
                  </label>
                  <p>
                    {vi
                      ? 'Giảm giá chỉ có hiệu lực khi đối tác chấp thuận. Nếu đã trả dư, khoản hoàn tiền được xử lý riêng.'
                      : 'The reduction applies only after counterparty acceptance. Refund overpayments separately.'}
                  </p>
                </>
              )}
              <label data-field-size="text">
                <span>{vi ? 'Nội dung / Phương án' : 'Reason / Resolution'}</span>
                <textarea minLength={3} maxLength={3000} value={message} onChange={(e) => setMessage(e.target.value)} />
              </label>
              <button
                type="button"
                disabled={busy || message.trim().length < 3}
                onClick={() => {
                  const payload = JSON.stringify({
                    id: doc.id,
                    version: doc.version,
                    ...command,
                    message,
                    priceReduction,
                    acceptRejectedGoods,
                  })
                  if (request.current.payload !== payload) request.current = { payload, key: randomUuid() }
                  setBusy(true)
                  void salesApi
                    .dispute(
                      doc,
                      command.action,
                      message,
                      request.current.key,
                      command.caseId,
                      command.action === 'Propose' ? { priceReduction, acceptRejectedGoods } : undefined,
                    )
                    .then((value) => {
                      onChange(value)
                      setCommand(null)
                      setRetry((x) => x + 1)
                    })
                    .catch((e) => setError(salesError(e, vi)))
                    .finally(() => setBusy(false))
                }}
              >
                {busy ? '…' : vi ? 'Xác nhận thao tác' : 'Confirm action'}
              </button>
              <button type="button" disabled={busy} onClick={() => setCommand(null)}>
                {vi ? 'Hủy' : 'Cancel'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
