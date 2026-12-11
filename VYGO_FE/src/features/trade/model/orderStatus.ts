import type { SalesDoc } from '../api/salesTypes'

const labels: Record<string, [string, string]> = {
  CancelledAwaitingSettlement: ['Đã hủy · Chờ xử lý tiền đã thu', 'Cancelled · Funds awaiting settlement'],
  AwaitingOrderAgreement: ['Chờ thống nhất điều chỉnh đơn', 'Awaiting order amendment agreement'],
  AwaitingShipmentCancellation: ['Chờ bên bán phản hồi yêu cầu hủy', 'Awaiting seller response to cancellation'],
  AwaitingDeposit: ['Chờ nhận đủ tiền cọc / trả trước', 'Awaiting required advance'],
  DepositOverdue: ['Quá hạn tiền cọc / trả trước', 'Advance overdue'],
  PaymentOverdue: ['Quá hạn thanh toán', 'Payment overdue'],
  PaymentNotDue: ['Chờ thanh toán · Chưa đến hạn', 'Awaiting payment · Not due'],
  AwaitingScheduleAgreement: ['Chờ thống nhất lịch thanh toán', 'Awaiting schedule agreement'],
  Paid: ['Đã thanh toán đủ', 'Paid in full'],
  Received: ['Đã nhận đủ hàng', 'Goods received'],
  PaymentScheduleMissing: ['Chưa thống nhất hạn thanh toán', 'Payment deadline not agreed'],
  AwaitingShipment: ['Chờ người bán giao hàng', 'Awaiting seller shipment'],
  ShipmentDeadlineMissing: ['Chưa chốt hạn bàn giao', 'Shipment deadline not agreed'],
  ShipmentOverdue: ['Quá hạn bàn giao', 'Shipment overdue'],
  ShipmentRescheduleRequired: ['Cần chốt lại hạn bàn giao', 'Shipment deadline needs rescheduling'],
  ReceiptOverdue: ['Quá hạn nhận hàng', 'Receipt overdue'],
  AwaitingShipmentConfirmation: ['Chờ người bán xác nhận giao hàng', 'Awaiting shipment confirmation'],
  PartiallyShipped: ['Đã giao một phần · Chờ giao tiếp', 'Partially shipped · Awaiting remainder'],
  AwaitingReceipt: ['Chờ bên mua xác nhận hàng đã giao', 'Shipped goods awaiting buyer confirmation'],
  AwaitingReceiptConfirmation: [
    'Chờ người mua xác nhận nhận / kiểm hàng',
    'Awaiting buyer receipt / inspection confirmation',
  ],
  AwaitingInspection: ['Chờ kiểm hàng / xử lý chất lượng', 'Awaiting inspection / quality resolution'],
  AwaitingPayment: ['Chờ thanh toán', 'Awaiting payment'],
  AwaitingPaymentEvidence: ['Chờ người mua gửi minh chứng thanh toán', 'Awaiting buyer payment proof'],
  AwaitingPaymentConfirmation: ['Chờ người bán xác nhận nhận tiền', 'Awaiting seller payment confirmation'],
  AwaitingRefundConfirmation: ['Chờ người mua xác nhận hoàn tiền', 'Awaiting buyer refund confirmation'],
  Overpayment: ['Chờ hoàn tiền thu dư', 'Awaiting overpayment refund'],
  PendingDocuments: ['Có chứng từ chờ xử lý', 'Documents awaiting processing'],
  AwaitingCompletion: ['Chờ hai bên xác nhận hoàn thành giao dịch', 'Awaiting trade completion confirmation'],
  AwaitingCommissionPayment: [
    'Đã hoàn thành giao dịch · Chờ thanh toán hoa hồng',
    'Trade completed · Awaiting commission payment',
  ],
  AwaitingCommissionConfirmation: [
    'Đã hoàn thành giao dịch · Chờ VYGO xác nhận',
    'Trade completed · Awaiting VYGO confirmation',
  ],
  AwaitingCommissionPolicy: [
    'Đã hoàn thành giao dịch · Chờ chính sách hoa hồng',
    'Trade completed · Awaiting commission policy',
  ],
  OnHold: ['Đang tạm dừng / Có vụ việc', 'On hold / Open dispute'],
  Completed: ['Đã tất toán đơn hàng', 'Order settled'],
  TransactionCompleted: ['Đã hoàn thành giao dịch', 'Trade completed'],
}

export function orderStatusLabel(
  doc: Pick<SalesDoc, 'kind' | 'workflowStatus'> &
    Partial<Pick<SalesDoc, 'commissionOutstanding' | 'currency' | 'isBuyer' | 'completedAt'>>,
  vi: boolean,
) {
  if (doc.kind === 'Order' && doc.isBuyer && doc.completedAt) return labels.TransactionCompleted[vi ? 0 : 1]
  if (
    doc.kind === 'Order' &&
    doc.workflowStatus === 'AwaitingCommissionPayment' &&
    doc.commissionOutstanding != null &&
    doc.currency
  ) {
    const amount = new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: doc.currency }).format(
      doc.commissionOutstanding,
    )
    return vi
      ? `Đã hoàn thành giao dịch · Còn nợ hoa hồng ${amount}`
      : `Trade completed · Commission outstanding ${amount}`
  }
  return doc.kind === 'Order' && doc.workflowStatus ? labels[doc.workflowStatus]?.[vi ? 0 : 1] : undefined
}

export const orderProgressLabel = (status: string, vi: boolean) => labels[status]?.[vi ? 0 : 1] ?? status
