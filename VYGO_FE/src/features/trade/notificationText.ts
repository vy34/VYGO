export type MarketplaceNotice = {
  id: string; documentId: string | null; rfqId?: string | null; conversationId?: string | null; title: string
  createdAt: string; readAt: string | null; isBuyer?: boolean
}

const kinds: Record<string, [string, string]> = {
  RFQ: ['Yêu cầu báo giá', 'Quotation request'], Quotation: ['Báo giá', 'Quotation'],
  Contract: ['Hợp đồng', 'Contract'], Order: ['Đơn hàng', 'Order'], Delivery: ['Giao hàng', 'Delivery'],
  Issue: ['Xuất kho', 'Stock issue'], Receipt: ['Nhận hàng', 'Goods receipt'], Inspection: ['Kiểm hàng', 'Inspection'],
  Invoice: ['Hóa đơn', 'Invoice'], Payment: ['Thanh toán', 'Payment'], Advance: ['Tạm ứng', 'Advance'],
  Return: ['Trả hàng', 'Goods return'], Credit: ['Điều chỉnh giảm', 'Credit'], Refund: ['Hoàn tiền', 'Refund'],
}
const actions: Record<string, [string, string]> = {
  RemoveAttachment: ['Đã xóa tệp đính kèm', 'Attachment removed'],
  Created: ['Có chứng từ mới cần xử lý', 'New document awaiting action'],
  Submit: ['Yêu cầu mới', 'New request'], Revise: ['Đã điều chỉnh', 'Revised'], Respond: ['Có phản hồi mới', 'New response'],
  Message: ['Có tin nhắn mới', 'New message'], Cancel: ['Đã hủy', 'Cancelled'], Close: ['Đã đóng', 'Closed'],
  Decline: ['Đã từ chối', 'Declined'], SendQuote: ['Người bán đã gửi báo giá', 'Seller sent a quotation'],
  Publish: ['Người bán đã gửi báo giá', 'Seller sent a quotation'], Accept: ['Đã chấp nhận', 'Accepted'],
  PlaceOrder: ['Người mua đã đặt hàng', 'Buyer placed an order'], ConfirmOrder: ['Người bán đã xác nhận đơn', 'Seller confirmed the order'],
  ProposeChange: ['Người bán đề nghị thay đổi', 'Seller proposed changes'], ChangeRequested: ['Có yêu cầu điều chỉnh', 'Changes requested'],
  RequestChange: ['Có yêu cầu điều chỉnh', 'Changes requested'], Confirm: ['Đã xác nhận', 'Confirmed'],
  Attachment: ['Có tệp đính kèm mới', 'New attachment'], Allocate: ['Đã cập nhật phân bổ thanh toán', 'Payment allocation updated'],
  CloseRequested: ['Có yêu cầu đóng giao dịch', 'Transaction closure requested'], Reopen: ['Đã mở lại', 'Reopened'],
  FinalizeRequested: ['Đề nghị xác nhận hoàn tất', 'Completion confirmation requested'], Completed: ['Giao dịch đã hoàn tất', 'Transaction completed'],
  CompletionReopened: ['Giao dịch có điều chỉnh mới', 'Transaction adjusted'], CaseOpened: ['Có vấn đề cần xử lý', 'New issue reported'],
  CaseMessage: ['Có trao đổi về vấn đề giao dịch', 'New issue message'], CaseResolve: ['Vấn đề đã được giải quyết', 'Issue resolved'],
  CaseReopen: ['Vấn đề được mở lại', 'Issue reopened'], Approve: ['Đã duyệt', 'Approved'],
  Return: ['Đề nghị sửa chứng từ', 'Document returned for changes'], Hold: ['Giao dịch tạm giữ', 'Transaction on hold'],
  Release: ['Đã gỡ tạm giữ', 'Transaction hold released'], Unapprove: ['Đã thu hồi duyệt', 'Approval withdrawn'],
  CommissionPolicyAccepted: ['Đã chấp nhận chính sách hoa hồng', 'Commission policy accepted'],
}

export function notificationText(title: string, vi: boolean): string {
  const [event, ...rest] = title.split(' · ')
  const [kind, action] = event.split(' ')
  const index = vi ? 0 : 1
  const suffix = rest.length ? ` · ${rest.join(' · ')}` : ''
  if (kinds[kind] && actions[action]) return `${kinds[kind][index]} — ${actions[action][index]}${suffix}`
  if (actions[event]) return actions[event][index] + suffix
  const bilingual = event.split(' / ')
  if (bilingual.length === 2) return bilingual[index] + suffix
  return title
}
