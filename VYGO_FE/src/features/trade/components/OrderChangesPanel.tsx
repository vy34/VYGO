import { randomUuid } from '../../../shared/lib/randomUuid'
import { useRef, useState } from 'react'
import type { SalesDoc } from '../api/salesTypes'
import { salesApi } from '../api/salesApi'
import { salesError } from '../model/salesLabels'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import SalesActionDialog from './SalesActionDialog'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { shipmentToday, suggestShipByOn } from '../model/shipmentDeadline'
import '../styles/order-amendment.css'

export default function OrderChangesPanel({
  doc,
  vi,
  onChange,
}: {
  doc: SalesDoc
  vi: boolean
  onChange: (doc: SalesDoc) => void
}) {
  const [editing, setEditing] = useState(false)
  const [destination, setDestination] = useState(doc.destination)
  const [neededOn, setNeededOn] = useState(doc.neededOn ?? '')
  const [shipByOn, setShipByOn] = useState(doc.shipByOn ?? '')
  const [reason, setReason] = useState('')
  const [lines, setLines] = useState(() =>
    doc.lines.map((l) => ({ lineId: l.id, quantity: l.quantity, unitPrice: l.unitPrice })),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const command = useRef({ payload: '', key: '' })
  const change = doc.orderChanges
  const history = change?.history?.filter((entry) => entry.status !== 'Pending') ?? []
  const deliveryHistory = doc.deliveryDateHistory ?? []
  const quoteOrder = !!doc.deliveryMode
  const deliveryDateLabel = quoteOrder
    ? vi
      ? 'Ngày bàn giao đề xuất'
      : 'Proposed delivery date'
    : vi
      ? 'Hạn bàn giao đề xuất'
      : 'Proposed shipment deadline'
  const today = shipmentToday(doc.paymentSchedule?.terms)
  const needsShipBy = !!doc.shipByOn || doc.operations?.shipmentDeadlineStatus === 'ShipmentDeadlineMissing'
  const validShipBy = (!needsShipBy || !!shipByOn) && (!shipByOn || shipByOn === doc.shipByOn || shipByOn >= today)
  const suggestedShipBy = suggestShipByOn(doc.paymentSchedule?.terms, doc.paymentSchedule?.installments, today)
  if (!change || (!change.canPropose && !change.proposal && history.length === 0 && deliveryHistory.length === 0))
    return null
  const money = (amount: number) =>
    new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: doc.currency }).format(amount)
  const date = (value: string | null) =>
    value ? new Date(`${value}T00:00:00`).toLocaleDateString(vi ? 'vi-VN' : 'en-GB') : ''
  const time = (value: string) => new Date(value).toLocaleString(vi ? 'vi-VN' : 'en-GB')
  const statusLabel = (status: string) =>
    ({
      Accepted: vi ? 'Đã chấp thuận' : 'Accepted',
      Rejected: vi ? 'Đã từ chối' : 'Rejected',
      Withdrawn: vi ? 'Đã rút' : 'Withdrawn',
    })[status] ?? ''
  async function send(action: 'Propose' | 'Accept' | 'Reject' | 'Withdraw') {
    if (busy) return
    const body = {
      action,
      ...(action === 'Propose'
        ? { destination, neededOn: neededOn || null, shipByOn: shipByOn || null, reason, lines }
        : {}),
    }
    const payload = JSON.stringify({ ...body, id: doc.id, version: doc.version })
    if (command.current.payload !== payload) command.current = { payload, key: randomUuid() }
    setBusy(true)
    setError('')
    try {
      onChange(await salesApi.orderChange(doc, { ...body, requestKey: command.current.key }))
      setEditing(false)
    } catch (e) {
      setError(salesError(e, vi))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="order-changes">
      {error && !editing && <ToastNotice variant="error">{error}</ToastNotice>}
      {change.proposal && (
        <article className="order-shipment">
          <h4>{vi ? 'Đề xuất điều chỉnh đơn đang chờ' : 'Pending order amendment'}</h4>
          <p>{change.proposal.reason}</p>
          <p>
            {vi
              ? 'Điều kiện hiện hành vẫn áp dụng đến khi bên còn lại chấp thuận. Địa chỉ mới chỉ áp dụng cho các đợt giao được lập sau khi chấp thuận.'
              : 'Current terms apply until counterparty acceptance. The new address applies to shipments created after acceptance.'}
          </p>
          <dl>
            <dt>{vi ? 'Nơi giao hiện hành' : 'Current destination'}</dt>
            <dd>{doc.destination}</dd>
            <dt>{vi ? 'Nơi giao đề xuất' : 'Proposed destination'}</dt>
            <dd>{change.proposal.destination}</dd>
            {!quoteOrder && (
              <>
                <dt>{vi ? 'Ngày cần hàng hiện hành / đề xuất' : 'Current / proposed required date'}</dt>
                <dd>
                  {date(doc.neededOn) || '—'} / {date(change.proposal.neededOn) || '—'}
                </dd>
              </>
            )}
            <dt>{vi ? 'Ngày bàn giao hiện hành / đề xuất' : 'Current / proposed delivery date'}</dt>
            <dd>
              {date(doc.shipByOn ?? null) || '—'} / {date(change.proposal.shipByOn ?? doc.shipByOn ?? null) || '—'}
            </dd>
          </dl>
          <div className="sales-grid">
            <table>
              <thead>
                <tr>
                  <th>{vi ? 'Mặt hàng' : 'Item'}</th>
                  <th>{vi ? 'Lượng hiện hành / đề xuất' : 'Current / proposed quantity'}</th>
                  <th>{vi ? 'Giá hiện hành / đề xuất' : 'Current / proposed unit price'}</th>
                </tr>
              </thead>
              <tbody>
                {change.proposal.lines.map((line) => {
                  const current = doc.lines.find((l) => l.id === line.lineId)
                  return (
                    <tr key={line.lineId}>
                      <td>{current?.name}</td>
                      <td>
                        {current?.quantity} / {line.quantity}
                      </td>
                      <td>
                        {money(current?.unitPrice ?? 0)} / {money(line.unitPrice)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="order-inline-actions">
            {change.canReview && (
              <>
                <button
                  type="button"
                  data-tone="primary"
                  disabled={busy}
                  onClick={() => {
                    void send('Accept')
                  }}
                >
                  {vi ? 'Chấp thuận điều chỉnh' : 'Accept amendment'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void send('Reject')
                  }}
                >
                  {vi ? 'Giữ điều kiện hiện hành' : 'Keep current terms'}
                </button>
              </>
            )}
            {change.canWithdraw && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void send('Withdraw')
                }}
              >
                {vi ? 'Rút đề xuất' : 'Withdraw proposal'}
              </button>
            )}
          </div>
        </article>
      )}
      {deliveryHistory.length > 0 && (
        <section className="order-amendment-history">
          <h4>{vi ? 'Lịch sử ngày hẹn bàn giao' : 'Agreed delivery date history'}</h4>
          <ul>
            {deliveryHistory.map((entry) => (
              <li key={entry.agreedAt}>
                <time dateTime={entry.agreedAt}>{time(entry.agreedAt)}</time>
                {' · '}
                {entry.agreedByBuyer ? (vi ? 'Người mua' : 'Buyer') : vi ? 'Người bán' : 'Seller'}
                {' · '}
                {entry.previousOn && `${date(entry.previousOn)} → `}
                {date(entry.officialOn)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {history.length > 0 && (
        <section
          className="order-amendment-history"
          aria-label={vi ? 'Lịch sử đề xuất điều chỉnh' : 'Amendment history'}
        >
          <h4>{vi ? 'Lịch sử đề xuất điều chỉnh' : 'Amendment history'}</h4>
          {history.map((entry) => (
            <details open className="order-amendment-record" key={entry.proposal.id}>
              <summary>
                <span>
                  {vi ? 'Đề xuất' : 'Proposal'} #{entry.proposal.revision}
                </span>
                <span className="order-amendment-status" data-status={entry.status}>
                  {statusLabel(entry.status)}
                </span>
              </summary>
              <div className="order-amendment-record-body">
                <p className="order-amendment-meta">
                  {entry.proposal.proposedByBuyer ? (vi ? 'Người mua' : 'Buyer') : vi ? 'Người bán' : 'Seller'} ·{' '}
                  <time dateTime={entry.createdAt}>{time(entry.createdAt)}</time>
                </p>
                <dl>
                  <dt>{vi ? 'Nơi giao đề xuất' : 'Proposed destination'}</dt>
                  <dd>{entry.proposal.destination}</dd>
                  {!quoteOrder && (
                    <>
                      <dt>{vi ? 'Ngày cần hàng đề xuất' : 'Proposed required date'}</dt>
                      <dd>{date(entry.proposal.neededOn)}</dd>
                    </>
                  )}
                  {entry.proposal.shipByOn && (
                    <>
                      <dt>{deliveryDateLabel}</dt>
                      <dd>{date(entry.proposal.shipByOn)}</dd>
                    </>
                  )}
                  <dt>{vi ? 'Lý do' : 'Reason'}</dt>
                  <dd>{entry.proposal.reason}</dd>
                </dl>
                <div className="sales-grid">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{vi ? 'Mặt hàng' : 'Item'}</th>
                        <th scope="col">{vi ? 'Số lượng đề xuất' : 'Proposed quantity'}</th>
                        <th scope="col">{vi ? 'Đơn giá đề xuất' : 'Proposed unit price'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entry.proposal.lines.map((line) => (
                        <tr key={line.lineId}>
                          <td>{doc.lines.find((current) => current.id === line.lineId)?.name}</td>
                          <td>{line.quantity.toLocaleString(vi ? 'vi-VN' : 'en-GB', { maximumFractionDigits: 6 })}</td>
                          <td>{money(line.unitPrice)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {entry.resolvedAt && (
                  <p className="order-amendment-meta">
                    {statusLabel(entry.status)} ·{' '}
                    {entry.resolvedByBuyer ? (vi ? 'Người mua' : 'Buyer') : vi ? 'Người bán' : 'Seller'} ·{' '}
                    <time dateTime={entry.resolvedAt}>{time(entry.resolvedAt)}</time>
                  </p>
                )}
              </div>
            </details>
          ))}
        </section>
      )}
      {change.canPropose && !editing && (
        <button type="button" onClick={() => setEditing(true)}>
          {vi ? 'Đề nghị điều chỉnh đơn / Ngày giao' : 'Propose amendment / Delivery date'}
        </button>
      )}
      {editing && (
        <SalesActionDialog
          modal
          className="order-amendment-dialog"
          label={vi ? 'Đề nghị điều chỉnh đơn' : 'Propose order amendment'}
          busy={busy}
          onClose={() => setEditing(false)}
        >
          <section className="sales-action-box">
            <form
              className="order-amendment-form"
              onSubmit={(event) => {
                event.preventDefault()
                event.stopPropagation()
                if (validShipBy) void send('Propose')
              }}
            >
              {error && <ToastNotice variant="error">{error}</ToastNotice>}
              <p className="sales-action-description">
                {change.canChangeAmounts
                  ? vi
                    ? 'Hai bên có thể thống nhất lại số lượng, đơn giá và thông tin giao hàng.'
                    : 'Both parties can agree new quantities, unit prices and delivery details.'
                  : vi
                    ? 'Đã có bước thực hiện: chỉ điều chỉnh thông tin giao hàng. Số lượng và đơn giá đã chốt được giữ nguyên.'
                    : 'Execution has started. Only delivery details can be amended; quantities and unit prices remain fixed.'}
              </p>
              <label data-field-size="text">
                <span>{vi ? 'Nơi giao' : 'Destination'} *</span>
                <input
                  disabled={busy}
                  required
                  maxLength={500}
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                />
              </label>
              {!quoteOrder && (
                <label data-field-size="short">
                  <span>{vi ? 'Ngày cần hàng' : 'Required date'}</span>
                  <LocalizedDateInput
                    id={`order-amendment-date-${doc.id}`}
                    dayFirst
                    value={neededOn}
                    onChange={setNeededOn}
                  />
                </label>
              )}
              <label data-field-size="short">
                <span>
                  {deliveryDateLabel}
                  {needsShipBy && ' *'}
                </span>
                <LocalizedDateInput
                  id={`order-amendment-ship-by-${doc.id}`}
                  dayFirst
                  required={needsShipBy}
                  value={shipByOn}
                  onChange={setShipByOn}
                />
              </label>
              {!shipByOn && suggestedShipBy && (
                <div>
                  <button type="button" onClick={() => setShipByOn(suggestedShipBy)}>
                    {vi ? 'Dùng ngày gợi ý' : 'Use suggested date'} {date(suggestedShipBy)}
                  </button>
                </div>
              )}
              {shipByOn && !validShipBy && (
                <p role="alert">
                  {vi
                    ? 'Hạn bàn giao mới phải từ hôm nay trở đi.'
                    : 'The new shipment deadline must be today or later.'}
                </p>
              )}
              {change.canChangeAmounts && (
                <div className="order-amendment-items">
                  <div className="sales-grid">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">{vi ? 'Mặt hàng' : 'Item'}</th>
                          <th scope="col">{vi ? 'Số lượng' : 'Quantity'}</th>
                          <th scope="col">
                            {vi ? 'Đơn giá' : 'Unit price'} · {doc.currency}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {lines.map((line, index) => {
                          const name = doc.lines.find((l) => l.id === line.lineId)?.name
                          return (
                            <tr key={line.lineId}>
                              <td>{name}</td>
                              <td data-field-size="short">
                                <input
                                  disabled={busy}
                                  aria-label={`${name} ${vi ? 'số lượng' : 'quantity'}`}
                                  required
                                  type="number"
                                  min="0.000001"
                                  max="1000000000"
                                  step="0.000001"
                                  value={line.quantity}
                                  onChange={(e) =>
                                    setLines((current) =>
                                      current.map((l, i) =>
                                        i === index ? { ...l, quantity: Number(e.target.value) } : l,
                                      ),
                                    )
                                  }
                                />
                              </td>
                              <td data-field-size="short">
                                <input
                                  disabled={busy}
                                  aria-label={`${name} ${vi ? 'đơn giá' : 'unit price'}`}
                                  required
                                  type="number"
                                  min="0.000001"
                                  max="1000000000"
                                  step="0.000001"
                                  value={line.unitPrice}
                                  onChange={(e) =>
                                    setLines((current) =>
                                      current.map((l, i) =>
                                        i === index ? { ...l, unitPrice: Number(e.target.value) } : l,
                                      ),
                                    )
                                  }
                                />
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              <label data-field-size="text">
                <span>{vi ? 'Lý do' : 'Reason'} *</span>
                <textarea
                  disabled={busy}
                  required
                  minLength={3}
                  maxLength={500}
                  rows={3}
                  placeholder={
                    vi ? 'Nhập lý do điều chỉnh (tối thiểu 3 ký tự)' : 'Reason for amendment (at least 3 characters)'
                  }
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <footer className="sales-action-footer">
                <button type="button" disabled={busy} onClick={() => setEditing(false)}>
                  {vi ? 'Quay lại' : 'Back'}
                </button>
                <button type="submit" data-tone="primary" disabled={busy || !validShipBy || reason.trim().length < 3}>
                  {busy ? (vi ? 'Đang gửi…' : 'Sending…') : vi ? 'Gửi đề xuất' : 'Send proposal'}
                </button>
              </footer>
            </form>
          </section>
        </SalesActionDialog>
      )}
    </section>
  )
}
