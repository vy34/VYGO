import { useRef, useState } from 'react'
import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { marketplaceApi } from '../api/marketplaceApi'
import type { MarketplaceOrderDetail } from '../api/marketplaceApi'
import type { ShipmentCancellationSupport } from '../api/salesOrderTypes'
import { actionLabel, salesError } from '../model/salesLabels'

export default function ShipmentCancellationSupportPanel({
  orderId,
  support,
  lines,
  vi,
  onReply,
}: {
  orderId: string
  support: ShipmentCancellationSupport
  lines: MarketplaceOrderDetail['lines']
  vi: boolean
  onReply: (support: ShipmentCancellationSupport) => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const command = useRef<{ message: string; key: string } | null>(null)
  const quantity = new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { maximumFractionDigits: 6 })
  const remaining = lines.filter((line) => line.ordered > line.shipped + line.closed)
  const showReason =
    !support.outcome && Boolean(support.reason) && Boolean(support.awaitingResponse || support.response)
  const showRemaining = support.sellerRespondBy && remaining.length > 0
  const status = support.outcome
    ? cancellationOutcomeLabel(support.outcome, vi)
    : support.awaitingResponse
      ? vi
        ? 'Bên bán chưa trả lời'
        : 'Seller has yet to respond'
      : support.response
        ? vi
          ? 'Chờ bên bán trả lời'
          : 'Waiting for the seller’s reply'
        : vi
          ? 'Yêu cầu hỗ trợ đã kết thúc'
          : 'Support request ended'
  async function reply() {
    if (busy || !support.awaitingResponse) return
    const reminder = (command.current ??= {
      message: vi
        ? 'VYGO đề nghị bên bán mở đơn hàng và xác nhận hoặc từ chối yêu cầu hủy phần chưa giao của bên mua.'
        : 'VYGO asks the seller to open the order and either confirm or decline the buyer’s cancellation request for unshipped goods.',
      key: randomUuid(),
    })
    setBusy(true)
    setError('')
    try {
      onReply(await marketplaceApi.replyToShipmentCancellation(orderId, support.id, reminder.message, reminder.key))
    } catch (cause) {
      setError(salesError(cause, vi))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className="sales-tab-content shipment-cancellation-support"
      aria-label={vi ? 'Theo dõi yêu cầu hủy phần chưa giao' : 'Track cancellation of unshipped goods'}
    >
      <header className="shipment-cancellation-heading">
        <div>
          <h3>{vi ? 'Yêu cầu hủy phần chưa giao' : 'Cancellation of unshipped goods'}</h3>
          <p role="status">{status}</p>
        </div>
        {support.awaitingResponse && (
          <button type="button" data-tone="primary" disabled={busy} onClick={() => void reply()}>
            {busy ? (vi ? 'Đang gửi…' : 'Sending…') : vi ? 'Nhắc bên bán' : 'Remind seller'}
          </button>
        )}
      </header>
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {(showReason || showRemaining) && (
        <div className="shipment-cancellation-facts">
          {showReason && (
            <div>
              <h4>{vi ? 'Lý do hủy' : 'Reason for cancellation'}</h4>
              <p className="shipment-cancellation-note">{support.reason}</p>
            </div>
          )}
          {showRemaining && (
            <div>
              <h4>{vi ? 'Hàng chưa giao' : 'Unshipped goods'}</h4>
              <ul className="shipment-cancellation-quantities">
                {remaining.map((line) => (
                  <li key={line.lineId}>
                    <span>{line.name}</span>
                    <strong>
                      {quantity.format(line.ordered - line.shipped - line.closed)} {line.unit}
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function cancellationOutcomeLabel(outcome: string, vi: boolean) {
  switch (outcome) {
    case 'ClosedFrom':
      return vi ? 'Đã đóng phần chưa giao' : 'Unshipped quantities closed'
    case 'RejectShipmentCancellation':
      return vi ? 'Bên bán đã từ chối hủy' : 'Seller declined cancellation'
    case 'WithdrawShipmentCancellation':
      return vi ? 'Bên mua đã rút yêu cầu hủy' : 'Buyer withdrew the cancellation request'
    default:
      return actionLabel(outcome, vi, 'Order')
  }
}
