import { randomUuid } from '../../../shared/lib/randomUuid'
import { useRef, useState } from 'react'
import type { SalesDoc } from '../api/salesTypes'
import type { GoodsReceiptInput } from '../api/salesOrderTypes'
import { salesApi } from '../api/salesApi'
import { salesError } from '../model/salesLabels'
import SalesActionDialog from './SalesActionDialog'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import '../styles/goods-receipt-dialog.css'

export default function GoodsReceiptDialog({
  delivery,
  vi,
  onClose,
  onReceived,
}: {
  delivery: SalesDoc
  vi: boolean
  onClose: () => void
  onReceived: (doc: SalesDoc) => void
}) {
  const [rows, setRows] = useState<GoodsReceiptInput[]>(() =>
    delivery.lines
      .filter((l) => l.quantity > l.received)
      .map((l) => ({
        lineId: l.id,
        quantity: l.quantity - l.received,
        acceptedQuantity: l.quantity - l.received,
        rejectedQuantity: 0,
      })),
  )
  const [date, setDate] = useState(
    () =>
      delivery.goodsReceiptToday ??
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date()),
  )
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const command = useRef({ payload: '', key: '' })
  const valid =
    !!date &&
    (!delivery.shipment || date >= delivery.shipment.shippedOn) &&
    rows.some((r) => r.quantity > 0) &&
    rows.every(
      (r) =>
        r.quantity >= 0 &&
        r.quantity <=
          delivery.lines.find((l) => l.id === r.lineId)!.quantity -
            delivery.lines.find((l) => l.id === r.lineId)!.received &&
        r.acceptedQuantity >= 0 &&
        r.rejectedQuantity >= 0 &&
        r.acceptedQuantity + r.rejectedQuantity <= r.quantity,
    )
  return (
    <SalesActionDialog
      modal
      className="goods-receipt-dialog"
      label={vi ? 'Xác nhận hàng thực nhận' : 'Confirm actual receipt'}
      busy={busy}
      onClose={onClose}
    >
      <form
        className="sales-action-box goods-receipt-form"
        onSubmit={(event) => {
          event.preventDefault()
          event.stopPropagation()
          if (busy || !valid) return
          const receiptLines = rows.filter((r) => r.quantity > 0)
          const payload = JSON.stringify({ id: delivery.id, version: delivery.version, date, message, receiptLines })
          if (command.current.payload !== payload) command.current = { payload, key: randomUuid() }
          setBusy(true)
          setError('')
          void salesApi
            .act(delivery, 'AcknowledgeDelivery', message, command.current.key, undefined, date, receiptLines)
            .then(onReceived)
            .catch((e) => setError(salesError(e, vi)))
            .finally(() => setBusy(false))
        }}
      >
        {error && <ToastNotice variant="error">{error}</ToastNotice>}
        <p>
          {delivery.number} ·{' '}
          {vi
            ? 'Số lượng được điền theo phần chưa nhận. Chỉ sửa dòng có khác biệt. Hàng không đạt sẽ mở vụ việc để hai bên xử lý.'
            : 'Quantities default to the unreceived balance. Edit differences only. Rejected goods open a dispute for both parties.'}
        </p>
        <label data-field-size="short" htmlFor={`goods-receipt-date-${delivery.id}`}>
          <span>{vi ? 'Ngày thực nhận' : 'Actual receipt date'}</span>
          <LocalizedDateInput
            id={`goods-receipt-date-${delivery.id}`}
            required
            dayFirst
            value={date}
            min={delivery.shipment?.shippedOn}
            onChange={setDate}
          />
        </label>
        <div className="sales-grid">
          <table>
            <thead>
              <tr>
                <th>{vi ? 'Mặt hàng' : 'Item'}</th>
                <th>{vi ? 'Còn chưa nhận' : 'Unreceived'}</th>
                <th>{vi ? 'Nhận lần này' : 'Received now'}</th>
                <th>{vi ? 'Đạt' : 'Accepted'}</th>
                <th>{vi ? 'Không đạt' : 'Rejected'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const line = delivery.lines.find((l) => l.id === row.lineId)!
                return (
                  <tr key={row.lineId}>
                    <td>
                      {line.name} · {line.unit}
                    </td>
                    <td>{line.quantity - line.received}</td>
                    {(['quantity', 'acceptedQuantity', 'rejectedQuantity'] as const).map((key) => (
                      <td key={key}>
                        <input
                          aria-label={`${line.name} ${key}`}
                          type="number"
                          min={0}
                          max={key === 'quantity' ? line.quantity - line.received : row.quantity}
                          step="0.000001"
                          value={row[key]}
                          onChange={(event) => {
                            const value = Number(event.target.value)
                            setRows((current) =>
                              current.map((r, i) =>
                                i !== index
                                  ? r
                                  : key === 'quantity'
                                    ? {
                                        ...r,
                                        quantity: value,
                                        acceptedQuantity: Math.max(0, value - r.rejectedQuantity),
                                      }
                                    : key === 'rejectedQuantity'
                                      ? {
                                          ...r,
                                          rejectedQuantity: value,
                                          acceptedQuantity: Math.max(0, r.quantity - value),
                                        }
                                      : { ...r, [key]: value },
                              ),
                            )
                          }}
                        />
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p>
          {vi
            ? 'Phần đã nhận nhưng chưa đánh dấu đạt/không đạt sẽ chờ kiểm hàng.'
            : 'Received quantities without a quality decision remain pending inspection.'}
        </p>
        <label data-field-size="text">
          <span>{vi ? 'Ghi chú (nếu có)' : 'Notes (optional)'}</span>
          <textarea value={message} maxLength={3000} onChange={(event) => setMessage(event.target.value)} />
        </label>
        <footer className="sales-action-footer">
          <button type="button" disabled={busy} onClick={onClose}>
            {vi ? 'Quay lại' : 'Back'}
          </button>
          <button type="submit" data-tone="primary" disabled={busy || !valid}>
            {busy ? '…' : vi ? 'Xác nhận hàng thực nhận' : 'Confirm actual receipt'}
          </button>
        </footer>
      </form>
    </SalesActionDialog>
  )
}
