import type { SalesInput } from '../api/salesTypes'
import { shipmentToday } from './shipmentDeadline'

export type SalesSaveIssue = { key: string; message: string; tab?: string }

function contractDateMessage(input: SalesInput, vi: boolean) {
  if (!input.effectiveFrom) return vi ? 'Nhập ngày hiệu lực hợp đồng.' : 'Enter the contract effective date.'
  if (!input.effectiveUntil) return vi ? 'Nhập ngày hết hiệu lực hợp đồng.' : 'Enter the contract expiry date.'
  return vi
    ? 'Ngày hết hiệu lực phải bằng hoặc sau ngày hiệu lực.'
    : 'The expiry date must be on or after the effective date.'
}

/**
 * Checks the delivery and validity dates an order or contract needs before it can be sent.
 * `lockedPrice` is true when the buyer is placing an order on agreed terms (only the requested delivery date is editable).
 */
export function salesDateIssue(input: SalesInput, lockedPrice: boolean, vi: boolean): SalesSaveIssue | null {
  const today = shipmentToday(input.paymentScheduleTerms)
  if (
    input.kind === 'Order' &&
    input.deliveryMode &&
    lockedPrice &&
    (!input.requestedDeliveryOn || input.requestedDeliveryOn < today)
  )
    return {
      key: 'order-requested-delivery',
      tab: 'delivery',
      message: vi
        ? 'Chọn ngày bàn giao mong muốn từ ngày đặt hàng trở đi.'
        : 'Choose a delivery date on or after the order date.',
    }
  if (input.kind === 'Order' && !lockedPrice && (!input.shipByOn || input.shipByOn < today))
    return {
      key: 'order-ship-by',
      message: vi
        ? 'Nhập hạn bàn giao từ hôm nay trở đi trước khi gửi đơn.'
        : 'Enter a shipment deadline today or later before sending the order.',
    }
  if (
    input.kind === 'Contract' &&
    (!input.effectiveFrom || !input.effectiveUntil || input.effectiveUntil < input.effectiveFrom)
  )
    return { key: !input.effectiveFrom ? 'effectiveFrom' : 'effectiveUntil', message: contractDateMessage(input, vi) }
  return null
}
