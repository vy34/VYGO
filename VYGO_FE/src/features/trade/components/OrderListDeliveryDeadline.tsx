import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { OrderDeliveryTiming } from '../api/salesApi'
import { orderProgressLabel } from '../model/orderStatus'
import { shipmentDateLabel } from '../model/shipmentDeadline'

export default function OrderListDeliveryDeadline({
  timing,
  workflowStatus,
  amendmentPath,
  awaitingAgreement,
  vi,
}: {
  timing: OrderDeliveryTiming
  workflowStatus?: string | null
  amendmentPath?: string
  awaitingAgreement: boolean
  vi: boolean
}) {
  const { shipByOn, receiveByOn, today, shipmentDeadlineStatus, receiptOverdue } = timing
  const missing = shipmentDeadlineStatus === 'ShipmentDeadlineMissing'
  const reschedule = shipmentDeadlineStatus === 'ShipmentRescheduleRequired'
  const shipmentOverdue = shipmentDeadlineStatus === 'ShipmentOverdue'
  const label =
    timing.deliveryDateRole === 'Requested'
      ? vi
        ? 'Ngày bàn giao mong muốn'
        : 'Requested delivery date'
      : timing.deliveryDateRole === 'Proposed'
        ? vi
          ? 'Ngày bên bán đề xuất'
          : 'Seller’s proposed date'
        : timing.deliveryDateRole === 'Official'
          ? vi
            ? 'Ngày hẹn bàn giao'
            : 'Agreed delivery date'
          : awaitingAgreement
            ? vi
              ? 'Hạn dự kiến bàn giao'
              : 'Proposed ship-by date'
            : vi
              ? 'Hạn bàn giao'
              : 'Ship by'
  const renderDeadline = (date: string, label: string, overdue: boolean, needsAttention = false) => {
    const days = (Date.parse(date) - Date.parse(today)) / 86_400_000
    const tone = overdue ? 'overdue' : needsAttention || days <= 3 ? 'attention' : undefined
    const countdown =
      days > 0
        ? vi
          ? `Còn ${days} ngày`
          : `${days}d left`
        : days === 0
          ? vi
            ? 'Đến hạn hôm nay'
            : 'Due today'
          : overdue
            ? vi
              ? `Quá ${-days} ngày`
              : `${-days}d overdue`
            : vi
              ? `Đã qua mốc ${-days} ngày`
              : `${-days}d past the date`
    return (
      <small className="marketplace-delivery-deadline" data-tone={tone}>
        <OverviewIcon name="calendar" size={14} />
        <span>
          {label} <time dateTime={date}>{shipmentDateLabel(date, vi)}</time>
          {' · '}
          {countdown}
        </span>
      </small>
    )
  }
  return (
    <>
      {missing && (
        <small className="marketplace-delivery-deadline" data-tone="attention">
          <OverviewIcon name="calendar" size={14} />
          {amendmentPath ? (
            <Link to={amendmentPath}>{orderProgressLabel('ShipmentDeadlineMissing', vi)}</Link>
          ) : (
            <span>{orderProgressLabel('ShipmentDeadlineMissing', vi)}</span>
          )}
        </small>
      )}
      {shipByOn &&
        renderDeadline(
          shipByOn,
          (shipmentOverdue || reschedule) && shipmentDeadlineStatus !== workflowStatus
            ? orderProgressLabel(shipmentDeadlineStatus, vi)
            : label,
          shipmentOverdue,
          reschedule,
        )}
      {receiveByOn &&
        ((!shipByOn && !missing) || receiptOverdue) &&
        renderDeadline(
          receiveByOn,
          receiptOverdue && workflowStatus !== 'ReceiptOverdue'
            ? orderProgressLabel('ReceiptOverdue', vi)
            : vi
              ? 'Hạn nhận hàng'
              : 'Receive by',
          receiptOverdue,
        )}
    </>
  )
}
