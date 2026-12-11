import type { SalesDoc, SalesKind } from '../api/salesTypes'

export function salesSubmission(kind: SalesKind, buyer: boolean, sellerEditingProposal = false) {
  if (kind === 'Quotation') return { action: 'SendQuote', vi: 'Gửi báo giá', en: 'Send quotation' }
  if (kind === 'Payment' && !buyer)
    return { action: 'Confirm', vi: 'Xác nhận đã nhận tiền', en: 'Confirm funds received' }
  if (kind === 'Payment')
    return { action: 'SubmitPayment', vi: 'Gửi minh chứng thanh toán', en: 'Submit payment proof' }
  if (kind === 'Order')
    return buyer && !sellerEditingProposal
      ? { action: 'PlaceOrder', vi: 'Gửi đặt hàng', en: 'Place order' }
      : { action: 'Submit', vi: 'Gửi đơn hàng', en: 'Send order' }
  if (kind === 'Contract') return { action: 'Submit', vi: 'Gửi hợp đồng', en: 'Send contract' }
  if (kind === 'Return') return { action: 'SubmitDocument', vi: 'Gửi yêu cầu trả hàng', en: 'Send return request' }
  if ((kind === 'Refund' && !buyer) || (['Advance', 'Return'].includes(kind) && buyer))
    return { action: 'SubmitDocument', vi: 'Gửi phiếu', en: 'Send document' }
  return { action: 'Confirm', vi: 'Xác nhận và gửi', en: 'Confirm and send' }
}

export function pendingSalesSubmission(
  doc: Pick<SalesDoc, 'kind' | 'isBuyer' | 'sellerEditingProposal' | 'state' | 'allowedActions'>,
) {
  const submission = salesSubmission(doc.kind, doc.isBuyer, doc.sellerEditingProposal)
  const pending =
    ['Draft', 'PendingApproval', 'ChangesRequested'].includes(doc.state) ||
    (doc.kind === 'Quotation' && doc.state === 'Approved')
  if (!pending) return null
  if (!doc.allowedActions.includes(submission.action)) throw new Error('SALES_ACTION_FORBIDDEN')
  return submission.action
}
