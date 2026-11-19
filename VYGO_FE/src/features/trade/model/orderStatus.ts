import type { SalesDoc } from '../api/salesApi'

const labels: Record<string, [string, string]> = {
  AwaitingShipment: ['Chờ người bán giao hàng', 'Awaiting seller shipment'],
  AwaitingShipmentConfirmation: ['Chờ người bán xác nhận giao hàng', 'Awaiting shipment confirmation'],
  PartiallyShipped: ['Đã giao một phần · Chờ giao tiếp', 'Partially shipped · Awaiting remainder'],
  AwaitingReceipt: ['Chờ người mua nhận và kiểm hàng', 'Awaiting buyer receipt and inspection'],
  AwaitingReceiptConfirmation: ['Chờ người mua xác nhận nhận / kiểm hàng', 'Awaiting buyer receipt / inspection confirmation'],
  AwaitingInspection: ['Chờ kiểm hàng / xử lý chất lượng', 'Awaiting inspection / quality resolution'],
  AwaitingPayment: ['Chờ thanh toán', 'Awaiting payment'],
  AwaitingPaymentEvidence: ['Chờ người mua gửi minh chứng thanh toán', 'Awaiting buyer payment proof'],
  AwaitingPaymentConfirmation: ['Chờ người bán xác nhận nhận tiền', 'Awaiting seller payment confirmation'],
  AwaitingRefundConfirmation: ['Chờ người mua xác nhận hoàn tiền', 'Awaiting buyer refund confirmation'],
  Overpayment: ['Chờ hoàn tiền thu dư', 'Awaiting overpayment refund'],
  PendingDocuments: ['Có chứng từ chờ xử lý', 'Documents awaiting processing'],
  AwaitingCompletion: ['Chờ hai bên xác nhận hoàn tất', 'Awaiting completion confirmation'],
  AwaitingCommissionPayment: ['Chờ hoàn tất', 'Awaiting completion'],
  AwaitingCommissionConfirmation: ['Chờ hoàn tất', 'Awaiting completion'],
  AwaitingCommissionPolicy: ['Chờ hoàn tất', 'Awaiting completion'],
  OnHold: ['Đang tạm dừng / Có vụ việc', 'On hold / Open dispute'],
  Completed: ['Đã hoàn tất', 'Completed'],
}

export function orderStatusLabel(doc: Pick<SalesDoc, 'kind' | 'workflowStatus'>, vi: boolean) {
  return doc.kind === 'Order' && doc.workflowStatus ? labels[doc.workflowStatus]?.[vi ? 0 : 1] : undefined
}
