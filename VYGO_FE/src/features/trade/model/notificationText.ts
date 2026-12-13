export type MarketplaceNotice = {
  id: string
  documentId: string | null
  rfqId?: string | null
  conversationId?: string | null
  sourcingRequestId?: string | null
  calendarEventId?: string | null
  calendarOn?: string | null
  calendarStartsAt?: string | null
  title: string
  createdAt: string
  readAt: string | null
  isBuyer?: boolean
}

const kinds: Record<string, [string, string]> = {
  RFQ: ['Yêu cầu báo giá', 'Quotation request'],
  Quotation: ['Báo giá', 'Quotation'],
  Contract: ['Hợp đồng', 'Contract'],
  Order: ['Đơn hàng', 'Order'],
  Delivery: ['Giao hàng', 'Delivery'],
  Issue: ['Xuất kho', 'Stock issue'],
  Receipt: ['Nhận hàng', 'Goods receipt'],
  Inspection: ['Kiểm hàng', 'Inspection'],
  Invoice: ['Hóa đơn', 'Invoice'],
  Payment: ['Thanh toán', 'Payment'],
  Advance: ['Tạm ứng', 'Advance'],
  Return: ['Trả hàng', 'Goods return'],
  Credit: ['Điều chỉnh giảm', 'Credit'],
  Refund: ['Hoàn tiền', 'Refund'],
}
const actions: Record<string, [string, string]> = {
  L3Submitted: ['Có hồ sơ L3 mới chờ thẩm định', 'New L3 application awaiting review'],
  L3Approved: ['Hồ sơ L3 đã được phê duyệt', 'L3 application approved'],
  SourcingOpportunity: ['Có nhu cầu mua phù hợp', 'New matching purchase request'],
  SourcingProposal: ['Có nhà cung cấp gửi đề xuất', 'A supplier sent a proposal'],
  OrderChangeProposed: ['Có đề xuất điều chỉnh đơn', 'Order amendment proposed'],
  OrderChangeAccepted: ['Đã chấp thuận điều chỉnh đơn', 'Order amendment accepted'],
  OrderChangeRejected: ['Đã từ chối điều chỉnh đơn', 'Order amendment rejected'],
  OrderChangeWithdrawn: ['Đã rút điều chỉnh đơn', 'Order amendment withdrawn'],
  RemoveAttachment: ['Đã xóa tệp đính kèm', 'Attachment removed'],
  Created: ['Có chứng từ mới cần xử lý', 'New document awaiting action'],
  Submit: ['Yêu cầu mới', 'New request'],
  Revise: ['Đã điều chỉnh', 'Revised'],
  Respond: ['Có phản hồi mới', 'New response'],
  Message: ['Có tin nhắn mới', 'New message'],
  Cancel: ['Đã hủy', 'Cancelled'],
  Close: ['Đã đóng', 'Closed'],
  Decline: ['Đã từ chối', 'Declined'],
  SendQuote: ['Người bán đã gửi báo giá', 'Seller sent a quotation'],
  Publish: ['Người bán đã gửi báo giá', 'Seller sent a quotation'],
  Accept: ['Đã chấp nhận', 'Accepted'],
  PlaceOrder: ['Người mua đã đặt hàng', 'Buyer placed an order'],
  ConfirmOrder: ['Người bán đã xác nhận đơn', 'Seller confirmed the order'],
  ProposeShipmentDeadline: ['Người bán đã đề xuất hạn bàn giao', 'Seller proposed a shipment deadline'],
  ProposeChange: ['Người bán đề nghị thay đổi', 'Seller proposed changes'],
  ChangeRequested: ['Có yêu cầu điều chỉnh', 'Changes requested'],
  RequestChange: ['Có yêu cầu điều chỉnh', 'Changes requested'],
  Confirm: ['Đã xác nhận', 'Confirmed'],
  Attachment: ['Có tệp đính kèm mới', 'New attachment'],
  Allocate: ['Đã cập nhật phân bổ thanh toán', 'Payment allocation updated'],
  CloseRequested: ['Có yêu cầu đóng giao dịch', 'Transaction closure requested'],
  ShipmentCancellationRequested: [
    'Bên mua yêu cầu hủy phần chưa giao',
    'Buyer requests cancellation of unshipped goods',
  ],
  ShipmentCancellationConfirmed: [
    'Bên bán đã xác nhận hủy phần chưa giao',
    'Seller confirmed cancellation of unshipped goods',
  ],
  RejectShipmentCancellation: ['Bên bán đã từ chối yêu cầu hủy', 'Seller declined the cancellation request'],
  WithdrawShipmentCancellation: ['Bên mua đã rút yêu cầu hủy', 'Buyer withdrew the cancellation request'],
  ShipmentCancellationEscalated: [
    'Bên mua cần VYGO hỗ trợ yêu cầu hủy',
    'Buyer requests VYGO support for cancellation',
  ],
  ShipmentCancellationSupportResponded: ['VYGO đã phản hồi yêu cầu hỗ trợ', 'VYGO replied to the support request'],
  ShipmentCancellationResponseReminder: [
    'VYGO nhắc phản hồi yêu cầu hủy phần chưa giao',
    'VYGO asks you to respond to the cancellation request for unshipped goods',
  ],
  Reopen: ['Đã mở lại', 'Reopened'],
  FinalizeRequested: ['Đề nghị xác nhận hoàn tất', 'Completion confirmation requested'],
  Completed: ['Giao dịch đã hoàn tất', 'Transaction completed'],
  CompletionReopened: ['Giao dịch có điều chỉnh mới', 'Transaction adjusted'],
  CaseOpened: ['Có vấn đề cần xử lý', 'New issue reported'],
  CaseMessage: ['Có trao đổi về vấn đề giao dịch', 'New issue message'],
  CaseResolve: ['Vấn đề đã được giải quyết', 'Issue resolved'],
  CaseReopen: ['Vấn đề được mở lại', 'Issue reopened'],
  Approve: ['Đã duyệt', 'Approved'],
  Return: ['Đề nghị sửa chứng từ', 'Document returned for changes'],
  Hold: ['Giao dịch tạm giữ', 'Transaction on hold'],
  Release: ['Đã gỡ tạm giữ', 'Transaction hold released'],
  Unapprove: ['Đã thu hồi duyệt', 'Approval withdrawn'],
  CommissionPolicyAccepted: ['Đã chấp nhận chính sách hoa hồng', 'Commission policy accepted'],
}

export function notificationText(title: string, vi: boolean): string {
  const [event, ...rest] = title.split(' · ')
  const [kind, action] = event.split(' ')
  const index = vi ? 0 : 1
  if (event === 'L3Approved' && rest[0]) return `${actions[event][index]} · #${rest[0].slice(0, 8).toUpperCase()}`
  const suffix = rest.length ? ` · ${rest.join(' · ')}` : ''
  if (kinds[kind] && actions[action]) return `${kinds[kind][index]} — ${actions[action][index]}${suffix}`
  if (actions[event]) return actions[event][index] + suffix
  const bilingual = event.split(' / ')
  if (bilingual.length === 2) return bilingual[index] + suffix
  return title
}

export function notificationDetails(title: string, vi: boolean): { heading: string; description: string } {
  const [event, ...rest] = title.split(' · ')
  const reference = rest.join(' · ')
  const [kind, action] = event.split(' ')
  const index = vi ? 0 : 1
  const viewDetails = vi ? 'Mở để xem chi tiết.' : 'Open to view details.'

  if (event === 'Có tin nhắn mới / New message' || event === 'Message') {
    return {
      heading: reference
        ? vi
          ? `Tin nhắn từ ${reference}`
          : `Message from ${reference}`
        : vi
          ? 'Tin nhắn mới'
          : 'New message',
      description: vi
        ? 'Bạn có tin nhắn mới. Mở cuộc trò chuyện để xem và trả lời.'
        : 'You have a new message. Open the conversation to read and reply.',
    }
  }

  if (kinds[kind] && actions[action]) {
    let description = `${actions[action][index]}. ${viewDetails}`
    if (kind === 'RFQ' && action === 'Submit') {
      description = vi
        ? 'Bạn nhận được yêu cầu báo giá mới. Mở để xem nội dung và gửi báo giá.'
        : 'You received a new quotation request. Open to review it and send a quotation.'
    } else if (kind === 'RFQ' && action === 'Revise') {
      description = vi
        ? 'Yêu cầu báo giá đã được cập nhật. Mở để xem nội dung điều chỉnh.'
        : 'The quotation request was updated. Open to review the changes.'
    } else if (kind === 'Quotation' && (action === 'ChangeRequested' || action === 'RequestChange')) {
      description = vi
        ? 'Đối tác yêu cầu điều chỉnh báo giá. Mở để xem nội dung cần sửa.'
        : 'Your partner requested changes to this quotation. Open to review the requested changes.'
    } else if (kind === 'Quotation' && (action === 'SendQuote' || action === 'Publish')) {
      description = vi
        ? 'Bạn nhận được báo giá từ người bán. Mở để xem giá và điều kiện giao dịch.'
        : 'You received a quotation from the seller. Open to review prices and trade terms.'
    }
    return {
      heading: `${kinds[kind][index]}${reference ? ` ${vi && /^\d+$/.test(reference) ? 'số ' : ''}${reference}` : ''}`,
      description,
    }
  }

  return { heading: notificationText(title, vi), description: viewDetails }
}
