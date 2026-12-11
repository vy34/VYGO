import type { OrderTask } from '../api/salesOrderTypes'

const messages: Record<string, [string, string]> = {
  ORDER_CHANGE_PENDING: ['Xem và phản hồi đề xuất điều chỉnh đơn', 'Review the proposed order amendment'],
  DEPOSIT_REQUIRED: [
    'Cần nhận đủ tiền cọc / trả trước để được giao hàng',
    'Receive the required advance before shipment',
  ],
  PAYMENT_NOT_DUE: [
    'Phần tiền còn lại chưa đến hạn; có thể trả sớm tại lịch thanh toán',
    'Remaining funds are not due; early payment is available in the schedule',
  ],
  AWAITING_INSPECTION: ['Kiểm hàng hoặc thống nhất xử lý hàng không đạt', 'Inspect or resolve rejected goods'],
  AWAITING_RECEIPT: ['Xác nhận số lượng thực nhận và chất lượng hàng', 'Confirm actual goods received and quality'],
  PAYMENT_SCHEDULE_PROPOSAL_PENDING: ['Xử lý đề xuất thay đổi lịch thanh toán', 'Review the payment schedule proposal'],
  ORDER_NOT_ACCEPTED: ['Xác nhận điều kiện đơn hàng', 'Confirm order terms'],
  OPEN_CASE: ['Xem và xử lý phương án khiếu nại', 'Review and resolve the dispute'],
  OPEN_HOLD: ['Xử lý lý do tạm dừng đơn', 'Resolve the order hold'],
  PAYMENT_EVIDENCE: ['Bổ sung và gửi minh chứng thanh toán', 'Add and submit payment proof'],
  PAYMENT_CONFIRMATION: ['Kiểm tra minh chứng và xác nhận đã nhận tiền', 'Review proof and confirm funds received'],
  REFUND_PENDING: ['Tiếp tục xử lý phiếu hoàn tiền', 'Continue processing the refund'],
  RETURN_PENDING: ['Kiểm tra và xác nhận yêu cầu trả hàng', 'Review and confirm the return request'],
  SHIPMENT_PENDING: ['Tiếp tục xử lý phiếu giao hàng', 'Continue processing the shipment'],
  SHIPMENT_CANCELLATION_PENDING: ['Phản hồi yêu cầu hủy phần chưa giao', 'Respond to cancellation of unshipped goods'],
  SHIPMENT_DRAFT_CANCELLATION: [
    'Xử lý phiếu giao nháp trước khi xác nhận hủy',
    'Review the draft shipment before confirming cancellation',
  ],
  PENDING_DOCUMENT: ['Xử lý chứng từ đang chờ', 'Process the pending document'],
  UNFULFILLED_QUANTITY: ['Giao phần hàng còn lại', 'Ship the remaining goods'],
  OUTSTANDING_BALANCE: ['Còn tiền hàng chưa được xác nhận nhận', 'Order funds remain unconfirmed'],
  OVERPAYMENT_REQUIRES_REFUND: ['Xử lý hoàn tiền thu dư', 'Resolve the overpayment refund'],
  COMMISSION_POLICY_REQUIRED: ['Bổ sung chính sách hoa hồng', 'Provide the commission policy'],
  COMMISSION_PAYMENT: ['Thanh toán hoa hồng VYGO', 'Pay VYGO commission'],
  COMMISSION_CONFIRMATION: ['Chờ VYGO xác nhận thu hoa hồng', 'Awaiting VYGO commission confirmation'],
  COMPLETION_CONFIRMATION: [
    'Xác nhận hoàn thành giao dịch trên cùng tập chứng từ',
    'Confirm trade completion on the same evidence',
  ],
}
export function responsibleLabel(party: string, vi: boolean) {
  const labels: Record<string, [string, string]> = {
    Buyer: ['Người mua', 'Buyer'],
    Seller: ['Người bán', 'Seller'],
    Both: ['Hai bên', 'Both parties'],
    VYGO: ['VYGO', 'VYGO'],
    None: ['Không còn việc cần xử lý', 'No remaining actions'],
  }
  return labels[party]?.[vi ? 0 : 1] ?? (vi ? 'Cần kiểm tra' : 'Review required')
}
export function guidanceStageLabel(stage: string, vi: boolean) {
  const labels: Record<string, [string, string]> = {
    Deposit: ['Đặt cọc / Trả trước', 'Advance payment'],
    Receipt: ['Nhận và kiểm hàng', 'Receipt and inspection'],
    Confirmation: ['Xác nhận đơn', 'Order confirmation'],
    Resolution: ['Xử lý vướng mắc', 'Issue resolution'],
    Fulfillment: ['Giao hàng', 'Fulfillment'],
    Payment: ['Đối soát thanh toán', 'Payment reconciliation'],
    Refund: ['Hoàn tiền', 'Refund'],
    Completion: ['Xác nhận hoàn thành giao dịch', 'Trade completion confirmation'],
    Commission: ['Đã hoàn thành giao dịch · Chờ tất toán', 'Trade completed · Awaiting settlement'],
    Completed: ['Đã tất toán đơn hàng', 'Order settled'],
    TransactionCompleted: ['Đã hoàn thành giao dịch', 'Trade completed'],
    Stopped: ['Đã ngừng xử lý', 'Stopped'],
  }
  return labels[stage]?.[vi ? 0 : 1] ?? stage
}
export function orderTaskLabel(task: OrderTask, currency: string, vi: boolean) {
  let text = messages[task.code]?.[vi ? 0 : 1] ?? (vi ? 'Kiểm tra điều kiện xử lý đơn' : 'Review order requirements')
  if (task.item)
    text += ` · ${task.item}: ${new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB').format(task.quantity ?? 0)} ${task.unit ?? ''}`
  if (task.amount != null)
    text += ` · ${new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency }).format(task.amount)}`
  if (task.detail) text += ` · ${task.detail}`
  return text
}
