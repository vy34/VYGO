// Localized labels and error messages for sales documents, actions and states.
import { ApiError } from '../../../shared/api/client'
import type { SalesKind } from '../api/salesTypes'
import { salesValidationError } from './salesValidationError'

const viKinds: Record<string, string> = {
  Quotation: 'Giấy báo giá',
  Contract: 'Hợp đồng khung',
  Order: 'Đơn hàng',
  Delivery: 'Giao hàng',
  Issue: 'Phiếu xuất bán',
  Receipt: 'Nhận hàng',
  Invoice: 'Hóa đơn tham chiếu',
  Payment: 'Thu tiền / Thanh toán',
  Advance: 'Nhận cọc',
  Return: 'Hàng bán trả lại',
  Credit: 'Điều chỉnh giảm tham chiếu',
  Refund: 'Hoàn tiền',
  Inspection: 'Kiểm tra chất lượng',
}
const viStates: Record<string, string> = {
  Draft: 'Lập chứng từ',
  AwaitingSeller: 'Chờ Seller xác nhận',
  PendingApproval: 'Chưa gửi',
  Approved: 'Đã gửi điều kiện',
  Published: 'Đã gửi',
  Accepted: 'Hai bên đã chốt',
  Declined: 'Đã từ chối',
  Superseded: 'Đã thay thế',
  Confirmed: 'Đã xác nhận',
  Closed: 'Đã đóng',
  Cancelled: 'Đã hủy',
}
const viActions: Record<string, string> = {
  PlaceOrder: 'Gửi đặt hàng',
  ConfirmOrder: 'Xác nhận đơn hàng',
  ProposeShipmentDeadline: 'Đề xuất ngày bàn giao',
  ProposeChange: 'Đề xuất thay đổi điều kiện',
  SendQuote: 'Gửi báo giá',
  Edit: 'Sửa',
  Submit: 'Gửi điều kiện',
  Approve: 'Duyệt',
  Return: 'Trả sửa',
  Unapprove: 'Bỏ duyệt',
  Publish: 'Phát hành báo giá',
  Accept: 'Chấp nhận điều kiện',
  Decline: 'Từ chối',
  RequestChange: 'Yêu cầu điều chỉnh',
  Confirm: 'Xác nhận chứng từ',
  Cancel: 'Hủy chứng từ',
  Close: 'Đề nghị / Xác nhận đóng',
  Reopen: 'Bỏ đóng',
  Hold: 'Treo',
  Release: 'Bỏ treo',
  Revise: 'Tạo bản sửa đổi',
  Message: 'Gửi trao đổi',
  Create: 'Tạo',
  Save: 'Lưu',
  ChangeRequested: 'Đề nghị điều chỉnh',
  CloseRequested: 'Đề nghị đóng',
  ShipmentCancellationRequested: 'Bên mua đã yêu cầu hủy phần chưa giao',
  ShipmentCancellationConfirmed: 'Bên bán đã xác nhận hủy phần chưa giao',
  RejectShipmentCancellation: 'Từ chối yêu cầu hủy',
  WithdrawShipmentCancellation: 'Rút yêu cầu hủy',
  EscalateShipmentCancellation: 'Gửi VYGO hỗ trợ',
  ShipmentCancellationEscalated: 'Bên mua đã gửi VYGO hỗ trợ',
  ShipmentCancellationSupportResponded: 'VYGO đã phản hồi yêu cầu hỗ trợ',
  ClosedFrom: 'Trạng thái trước đóng',
  RevisedFrom: 'Bản sửa đổi từ',
  Attachment: 'Tệp đính kèm',
  RemoveAttachment: 'Xóa tệp đính kèm',
  Allocate: 'Phân bổ tiền',
  Finalize: 'Xác nhận hoàn thành giao dịch',
  FinalizeRequested: 'Đề nghị hoàn thành giao dịch',
  Completed: 'Đã hoàn thành giao dịch',
  CompletionReopened: 'Mở lại đối soát',
  CaseOpened: 'Mở vụ việc',
  CasePropose: 'Đề xuất xử lý',
  CaseAccept: 'Chấp nhận xử lý',
  CaseReject: 'Yêu cầu xử lý lại',
}
const enKinds: Record<string, string> = {
  Quotation: 'Quotation',
  Order: 'Order',
  Delivery: 'Delivery',
  Payment: 'Payment',
  Refund: 'Refund',
  Contract: 'Framework contract',
  Issue: 'Goods issue reference',
  Receipt: 'Goods receipt',
  Inspection: 'Quality inspection',
  Invoice: 'Invoice reference',
  Advance: 'Deposit receipt',
  Return: 'Goods return',
  Credit: 'Credit reference',
}
viStates.ChangesRequested = 'Chờ bên bán điều chỉnh'
viActions.AttachEvidence = 'Thêm bằng chứng'
viActions.ReplacedDraft = 'Thay thế bản nháp'
viActions.AcknowledgeDelivery = 'Xác nhận đã nhận hàng'
viActions.ReturnPayment = 'Yêu cầu đối soát lại thanh toán'
viActions.PaymentSchedulePropose = 'Đề xuất lịch thanh toán'
viActions.PaymentScheduleAccept = 'Chấp thuận lịch thanh toán'
viActions.PaymentScheduleReject = 'Từ chối lịch thanh toán'
viActions.PaymentScheduleWithdraw = 'Rút đề xuất lịch thanh toán'
viActions.PaymentSchedulePrevious = 'Lịch thanh toán trước điều chỉnh'
viActions.PaymentSchedulePreviousLine = 'Chi tiết lịch thanh toán trước điều chỉnh'
viActions.PaymentScheduleProposedLine = 'Chi tiết đợt thanh toán đề xuất'
viActions.PaymentScheduleRemind = 'Nhắc khoản đến hạn'
viActions.PaymentOverdueCancelled = 'Tự hủy do quá hạn trước giao'
viActions.DeliveryPaymentOverride = 'Cho phép giao khi chưa đủ tiền trả trước'
viActions.SubmitPayment = 'Gửi minh chứng thanh toán'
viActions.SubmitDocument = 'Gửi phiếu'
viActions.OwnerAuthorized = 'Xác nhận quyền phát hành'
export const kindLabel = (s: string, vi: boolean) => (vi ? (viKinds[s] ?? s) : (enKinds[s] ?? s))
const enStates: Record<string, string> = {
  Draft: 'Draft',
  AwaitingSeller: 'Awaiting seller confirmation',
  ChangesRequested: 'Awaiting seller changes',
  PendingApproval: 'Not sent',
  Approved: 'Terms sent',
  Published: 'Sent',
  Accepted: 'Agreed by both parties',
  Declined: 'Declined',
  Superseded: 'Superseded',
  Confirmed: 'Confirmed',
  Closed: 'Closed',
  Cancelled: 'Cancelled',
}
export const stateLabel = (s: string, vi: boolean) => (vi ? viStates : enStates)[s] ?? s
const enActions: Record<string, string> = {
  Submit: 'Send terms',
  PlaceOrder: 'Place order',
  ConfirmOrder: 'Confirm order',
  ProposeShipmentDeadline: 'Propose delivery date',
  ProposeChange: 'Propose changes',
  SendQuote: 'Send quotation',
  Edit: 'Edit',
  Approve: 'Approve',
  Return: 'Return for changes',
  Unapprove: 'Withdraw approval',
  Publish: 'Issue quotation',
  Accept: 'Accept terms',
  Decline: 'Decline',
  RequestChange: 'Request changes',
  Confirm: 'Confirm document',
  Cancel: 'Cancel document',
  Close: 'Request / Confirm closure',
  Reopen: 'Reopen',
  Hold: 'Put on hold',
  Release: 'Release hold',
  Revise: 'Create revision',
  Message: 'Send message',
  Create: 'Create',
  Save: 'Save',
  ChangeRequested: 'Changes requested',
  CloseRequested: 'Closure requested',
  ShipmentCancellationRequested: 'Buyer requested cancellation of unshipped goods',
  ShipmentCancellationConfirmed: 'Seller confirmed cancellation of unshipped goods',
  RejectShipmentCancellation: 'Decline cancellation request',
  WithdrawShipmentCancellation: 'Withdraw cancellation request',
  EscalateShipmentCancellation: 'Request VYGO support',
  ShipmentCancellationEscalated: 'Buyer requested VYGO support',
  ShipmentCancellationSupportResponded: 'VYGO replied to the support request',
  ClosedFrom: 'Status before closure',
  RevisedFrom: 'Revised from',
  Attachment: 'Attachment',
  RemoveAttachment: 'Remove attachment',
  Allocate: 'Allocate payment',
  Finalize: 'Confirm trade completion',
  FinalizeRequested: 'Trade completion requested',
  Completed: 'Trade completed',
  CompletionReopened: 'Reconciliation reopened',
  CaseOpened: 'Case opened',
  CasePropose: 'Propose resolution',
  CaseAccept: 'Accept resolution',
  CaseReject: 'Request another resolution',
  AttachEvidence: 'Add evidence',
  ReplacedDraft: 'Draft replaced',
  OwnerAuthorized: 'Issuing authority confirmed',
}
enActions.PaymentSchedulePropose = 'Propose payment schedule'
enActions.PaymentScheduleAccept = 'Accept payment schedule'
enActions.PaymentScheduleReject = 'Reject payment schedule'
enActions.PaymentScheduleWithdraw = 'Withdraw schedule proposal'
enActions.PaymentSchedulePrevious = 'Previous payment schedule'
enActions.PaymentSchedulePreviousLine = 'Previous installment terms'
enActions.PaymentScheduleProposedLine = 'Proposed installment terms'
enActions.PaymentScheduleRemind = 'Remind due payment'
enActions.PaymentOverdueCancelled = 'Automatically cancelled for overdue payment'
enActions.DeliveryPaymentOverride = 'Allow delivery exception'
enActions.AcknowledgeDelivery = 'Confirm goods received'
enActions.ReturnPayment = 'Request payment correction'
enActions.SubmitPayment = 'Submit payment proof'
enActions.SubmitDocument = 'Send document'
viActions.FullReceiptMilestone = 'Đã xác lập ngày nhận đủ hàng'
enActions.FullReceiptMilestone = 'Full receipt date established'
Object.assign(viActions, {
  BankPaymentRequested: 'Đã tạo mã chuyển khoản',
  BankPaymentReceived: 'Đã tự động ghi nhận tiền ngân hàng',
  BankConfirmed: 'Ngân hàng xác nhận tự động',
})
Object.assign(enActions, {
  BankPaymentRequested: 'Bank transfer request issued',
  BankPaymentReceived: 'Bank transfer automatically received',
  BankConfirmed: 'Automatically confirmed by bank',
})
Object.assign(viActions, {
  CaseSettlementProposed: 'Đề xuất giảm giá / Nhận hàng lỗi',
  CaseSettlementAccepted: 'Đã thống nhất điều chỉnh tiền và chất lượng',
  CaseQualityAccepted: 'Chấp nhận hàng theo phương án đã thống nhất',
  OrderChangeProposed: 'Đề xuất điều chỉnh đơn',
  OrderChangeLine: 'Nội dung điều chỉnh hàng hóa',
  OrderChangePreviousLine: 'Giá và lượng trước điều chỉnh',
  OrderChangePrevious: 'Điều kiện trước điều chỉnh',
  OrderChangeAccepted: 'Đã chấp thuận điều chỉnh đơn',
  OrderChangeRejected: 'Đã từ chối điều chỉnh',
  OrderChangeWithdrawn: 'Đã rút điều chỉnh',
  DeliveryDateAgreed: 'Đã thống nhất ngày bàn giao',
  ReturnTreatment: 'Phương án trả hàng',
})
Object.assign(enActions, {
  CaseSettlementProposed: 'Price reduction / Quality proposal',
  CaseSettlementAccepted: 'Financial and quality resolution accepted',
  CaseQualityAccepted: 'Goods accepted under agreed resolution',
  OrderChangeProposed: 'Order amendment proposed',
  OrderChangeLine: 'Proposed item changes',
  OrderChangePreviousLine: 'Previous item terms',
  OrderChangePrevious: 'Previous order terms',
  OrderChangeAccepted: 'Order amendment accepted',
  OrderChangeRejected: 'Order amendment rejected',
  OrderChangeWithdrawn: 'Order amendment withdrawn',
  DeliveryDateAgreed: 'Delivery date agreed',
  ReturnTreatment: 'Return resolution',
})
export const actionLabel = (s: string, vi: boolean, kind?: SalesKind) =>
  s === 'Cancel' && kind
    ? (vi ? 'Hủy ' : 'Cancel ') + kindLabel(kind, vi).toLocaleLowerCase(vi ? 'vi' : 'en')
    : s === 'Close' && kind === 'Quotation'
      ? vi
        ? 'Đóng báo giá'
        : 'Close quotation'
      : s.startsWith('Create:')
        ? `${vi ? 'Lập' : 'Create'} ${kindLabel(s.slice(7), vi)}`
        : vi
          ? (viActions[s] ?? s)
          : (enActions[s] ?? s)
export function salesError(e: unknown, vi: boolean) {
  if (e instanceof ApiError && e.code === 'BANK_TRANSACTION_ALREADY_ALLOCATED')
    return vi
      ? 'Giao dịch này đã được ngân hàng xác nhận tự động. Không ghi nhận lại bằng phiếu thủ công.'
      : 'This transaction was already confirmed automatically. Do not record it again manually.'
  if (e instanceof ApiError && e.code === 'INVOICE_WORKFLOW_RETIRED')
    return vi
      ? 'Chức năng hóa đơn đã được gỡ bỏ. Vui lòng tiếp tục từ đơn hàng.'
      : 'Invoice workflows have been removed. Continue from the order.'
  const paymentErrors: Record<string, [string, string]> = {
    BUYER_NEW_ORDERS_BLOCKED: [
      'Khách hàng đang bị chặn đơn mới với nhà cung cấp này do công nợ trễ từ 8 ngày. Thanh toán khoản nợ để gỡ hạn chế.',
      'New orders with this supplier are blocked for debt overdue by at least 8 days. Settle that debt to lift the restriction.',
    ],
    BUYER_CREDIT_BLOCKED: [
      'Khách hàng còn công nợ quá hạn với nhà cung cấp này. Đơn mới phải thu đủ 100% trước giao.',
      'This buyer has overdue debt with this supplier. New orders must be fully prepaid before shipment.',
    ],
    ORDER_PAYMENT_OVERDUE: [
      'Có khoản thanh toán quá hạn. Thanh toán hoặc thống nhất gia hạn trước khi tiếp tục giao hàng.',
      'A payment is overdue. Settle it or agree an extension before further shipment.',
    ],
    PAYMENT_SCHEDULE_INVALID: [
      'Kiểm tra lịch thanh toán: mỗi đợt cần tên, số tiền/tỷ lệ và mốc tính hạn; đợt cuối là phần còn lại.',
      'Check the schedule: each installment needs a label, amount and due trigger; the last installment is the balance.',
    ],
    PAYMENT_SCHEDULE_EXCEEDS_TOTAL: ['Tổng các đợt vượt giá trị đơn hàng.', 'Installments exceed the order amount.'],
    PAYMENT_SCHEDULE_LOCKED: [
      'Chỉ thay đổi lịch của đơn đã chốt và chưa hoàn tất.',
      'Only accepted, unfinished orders can change schedules.',
    ],
    PAYMENT_SCHEDULE_PROPOSAL_EXISTS: [
      'Đang có đề xuất lịch chờ xử lý. Tiếp tục trên đề xuất đó.',
      'A schedule proposal is already pending. Review it first.',
    ],
    PAYMENT_APPLICATION_INVALID: [
      'Phân bổ thanh toán không hợp lệ hoặc lịch đã thay đổi. Tải lại đơn.',
      'Invalid payment allocation or the schedule changed. Reload the order.',
    ],
    PAYMENT_DATE_INVALID: [
      'Ngày thực tế không hợp lệ hoặc nằm trong tương lai.',
      'The actual date is invalid or in the future.',
    ],
    SHIPMENT_DATE_INVALID: [
      'Ngày bàn giao thực tế phải từ ngày xác nhận đơn đến hôm nay.',
      'The actual shipment date must be between order confirmation and today.',
    ],
    RECEIPT_BEFORE_SHIPMENT: [
      'Ngày nhận hàng phải từ ngày bàn giao thực tế trở đi.',
      'The receipt date must be on or after the actual shipment date.',
    ],
    ORDER_AMOUNTS_LOCKED: [
      'Đơn đã có bước thực hiện. Giữ giá và lượng đã chốt; dùng trả hàng hoặc đóng phần còn lại để điều chỉnh nghĩa vụ.',
      'Execution has started. Use returns or close the remaining quantity to adjust obligations.',
    ],
    ORDER_CHANGE_PENDING: ['Đang có đề xuất điều chỉnh chờ xử lý.', 'An order amendment is already pending.'],
    SHIPMENT_CANCELLATION_PENDING: [
      'Đơn đang chờ bên bán phản hồi yêu cầu hủy phần chưa giao.',
      'This order is awaiting the seller’s response to cancellation of unshipped goods.',
    ],
    SHIPMENT_CANCELLATION_CHANGED: [
      'Chứng từ đã thay đổi từ lúc gửi yêu cầu. Bên mua cần rút yêu cầu và gửi lại để hai bên xác nhận cùng số liệu.',
      'The order documents changed after the request. The buyer needs to withdraw and resubmit it so both parties can review the same records.',
    ],
    SHIPMENT_CANCELLATION_ESCALATION_UNAVAILABLE: [
      'Yêu cầu hủy này hiện chưa thể chuyển cho VYGO. Hãy tải lại đơn để xem trạng thái mới nhất.',
      'This cancellation request cannot be sent to VYGO now. Reload the order to check its current status.',
    ],
    SHIPMENT_CANCELLATION_SUPPORT_CHANGED: [
      'Yêu cầu hỗ trợ đã thay đổi. Hãy tải lại đơn để kiểm tra.',
      'The support request has changed. Reload the order to review it.',
    ],
    RECEIPT_QUANTITY_INVALID: [
      'Số lượng nhận phải nằm trong phần chưa nhận; lượng đạt và không đạt không được vượt lượng nhận.',
      'Receipt quantities must fit the remaining shipment; accepted and rejected quantities cannot exceed received quantities.',
    ],
    PAYMENT_REQUIRED_BEFORE_DELIVERY: [
      'Chưa nhận đủ tiền theo điều kiện trước giao. Xem lịch thanh toán; người có quyền có thể ghi lý do cho phép giao ngoại lệ.',
      'The required advance has not been received. Review the schedule; authorized users can record a delivery exception.',
    ],
    PAYMENT_REMINDER_TOO_SOON: ['Đã nhắc trong 24 giờ qua.', 'A reminder was already sent in the last 24 hours.'],
    PAYMENT_NOT_DUE: ['Không có khoản đến hạn cần nhắc.', 'No outstanding payment is due.'],
    EXTERNAL_REFERENCE_ALREADY_RECORDED: [
      'Khoản tiền có cùng tham chiếu đã được ghi nhận. Kiểm tra để tránh thu trùng.',
      'This payment reference is already recorded. Check for duplicates.',
    ],
  }
  if (e instanceof ApiError && paymentErrors[e.code]) return paymentErrors[e.code][vi ? 0 : 1]
  if (e instanceof ApiError && e.code === 'VALIDATION_FAILED') return salesValidationError(e.errors, vi)
  if (e instanceof ApiError) {
    const commissionErrors: Record<string, [string, string]> = {
      COMMISSION_ORDER_NOT_COMPLETED: [
        'Hai bên chưa hoàn thành giao dịch nên chưa phát sinh hoa hồng phải trả.',
        'Commission is payable after both parties confirm trade completion.',
      ],
      COMMISSION_BANK_NOT_CONFIGURED: [
        'VYGO chưa cấu hình tài khoản nhận phí cho loại tiền này.',
        'VYGO has not configured a bank account for this currency.',
      ],
      COMMISSION_BANK_CHANGED: [
        'Tài khoản nhận phí đã thay đổi. Đóng form và tải lại thông tin trước khi gửi.',
        'The receiving bank account changed. Close the form and reload before submitting.',
      ],
      COMMISSION_BANK_INVALID: [
        'Nhập đầy đủ ngân hàng, số tài khoản và chủ tài khoản.',
        'Enter the bank, account number and account holder.',
      ],
      COMMISSION_PAYMENT_PENDING: [
        'Đơn này đã có thanh toán chờ VYGO xác nhận. Tải lại để xem phiếu đã gửi.',
        'This order already has a pending payment. Reload to see it.',
      ],
      COMMISSION_RESTRICTION_NOT_ELIGIBLE: [
        'Chỉ được chặn khi còn hoa hồng chưa thanh toán từ ngày thứ 8 và không có minh chứng chờ duyệt.',
        'Blocking requires unpaid commission from day 8 with no proof awaiting review.',
      ],
      SELLER_NEW_ORDERS_BLOCKED: [
        'Người bán đang bị tạm chặn nhận đơn mới. Các đơn đã chốt vẫn tiếp tục xử lý.',
        'The seller is temporarily blocked from new orders. Existing orders remain active.',
      ],
      COMMISSION_PAYMENT_REVIEWED: [
        'Phiếu này đã được xử lý. Tải lại danh sách.',
        'This submission has already been reviewed. Reload the list.',
      ],
    }
    if (commissionErrors[e.code]) return commissionErrors[e.code][vi ? 0 : 1]
  }
  if (e instanceof ApiError && e.code === 'PAYMENT_EVIDENCE_REQUIRED')
    return vi
      ? 'Bắt buộc đính kèm minh chứng chuyển / nhận tiền trước khi gửi phiếu.'
      : 'Attach evidence of the transfer or receipt of funds before sending.'
  if (e instanceof ApiError && e.code === 'PAYMENT_BUYER_REQUIRED')
    return vi
      ? 'Bạn không có quyền khai báo hoặc ghi nhận khoản thanh toán này.'
      : 'You are not authorized to declare or record this payment.'
  if (e instanceof ApiError && e.code === 'RFQ_QUOTATION_EXISTS')
    return vi
      ? 'RFQ đã có báo giá. Mở báo giá hiện có để tiếp tục hoặc lập bản điều chỉnh.'
      : 'This RFQ already has a quotation. Open it to continue or create a revision.'
  if (e instanceof ApiError && e.code === 'REVISION_ALREADY_EXISTS')
    return vi
      ? 'Đã có bản điều chỉnh đang xử lý. Tiếp tục trên bản đó.'
      : 'A revision is already in progress. Continue with that revision.'
  if (e instanceof ApiError && e.code === 'MESSAGE_REQUIRED') return vi ? 'Nhập nội dung tin nhắn.' : 'Enter a message.'
  const code = e instanceof ApiError ? e.code : ''
  if (code === 'SHIPMENT_DEADLINE_REQUIRED')
    return vi ? 'Hạn bàn giao là thông tin bắt buộc.' : 'A shipment deadline is required.'
  if (code === 'SHIPMENT_DEADLINE_PAST')
    return vi ? 'Hạn bàn giao phải từ hôm nay trở đi.' : 'The shipment deadline must be today or later.'
  if (code === 'REQUESTED_DELIVERY_PAST')
    return vi
      ? 'Ngày bàn giao mong muốn phải từ ngày đặt hàng trở đi.'
      : 'The requested delivery date must be on or after the order date.'
  if (code === 'REQUESTED_DELIVERY_REQUIRED')
    return vi
      ? 'Chọn ngày bàn giao mong muốn trước khi gửi đơn.'
      : 'Choose a requested delivery date before placing the order.'
  if (code === 'QUOTED_DELIVERY_REQUIRED')
    return vi ? 'Nhập ngày bàn giao dự kiến.' : 'Enter the estimated delivery date.'
  if (code === 'DELIVERY_LEAD_DAYS_INVALID')
    return vi ? 'Nhập số ngày xử lý hợp lệ.' : 'Enter a valid number of processing days.'
  if (code === 'DELIVERY_MODE_INVALID')
    return vi ? 'Chọn cách xác định ngày bàn giao.' : 'Select how to set the delivery date.'
  if (code.startsWith('ORDER_NOT_READY:'))
    return vi
      ? 'Đơn chưa đủ điều kiện hoàn tất. Xem các việc còn lại tại tab Tiến độ & đối soát.'
      : 'The order is not ready. Review the blockers in Progress & reconciliation.'
  const labels: Record<string, [string, string]> = {
    CONTRACT_DATES_INVALID: [
      'Nhập ngày hiệu lực và ngày hết hiệu lực hợp đồng; ngày hết hiệu lực phải bằng hoặc sau ngày hiệu lực.',
      'Enter the contract start and end dates; the end date must be on or after the start date.',
    ],
    REQUEST_CHANGED: [
      'Dữ liệu đã thay đổi. Tải lại bản mới trước khi thao tác.',
      'The data has changed. Reload the latest version before continuing.',
    ],
    REQUEST_KEY_REUSED: [
      'Mã gửi đã dùng cho nội dung khác. Kiểm tra chứng từ trước khi gửi lại.',
      'This submission key was already used for different content. Check the document before sending again.',
    ],
    SOURCE_UNAVAILABLE: [
      'Nguồn đã hết hạn, chưa được chốt, bị đóng hoặc đang treo.',
      'The source document has expired, is not agreed yet, is closed or is on hold.',
    ],
    SOURCE_QUANTITY_EXCEEDED: [
      'Số lượng vượt phần nguồn còn khả dụng, kể cả phiếu nháp đang giữ nguồn.',
      'The quantity exceeds what remains available on the source, including drafts reserving it.',
    ],
    SOURCE_ROUTE_CONFLICT: [
      'Đã có chứng từ theo tuyến khác. Tiếp tục từ chứng từ đó để tránh ghi nhận hai lần.',
      'A document already exists on another route. Continue from it to avoid recording twice.',
    ],
    PAYMENT_EXCEEDS_BALANCE: [
      'Khoản thu vượt số tiền còn lại, kể cả khoản đang chờ đối chiếu.',
      'The payment exceeds the remaining balance, including payments awaiting reconciliation.',
    ],
    INVOICE_EXCEEDS_BALANCE: [
      'Giá trị hóa đơn vượt phần nguồn còn lại.',
      'The invoice amount exceeds what remains on the source.',
    ],
    DOCUMENT_HAS_DEPENDENCIES: [
      'Chứng từ đã có bước sau; không thể sửa hoặc bỏ duyệt trực tiếp.',
      'Later steps already depend on this document; it cannot be edited or unapproved directly.',
    ],
    DOCUMENT_HAS_PENDING_CHILDREN: [
      'Còn chứng từ con chưa xử lý xong.',
      'Some follow-up documents are still in progress.',
    ],
    COMMERCIAL_TERMS_REQUIRED: [
      'Cần hiệu lực còn hạn, giao hàng, thanh toán và giá dương cho từng dòng.',
      'A valid period, delivery and payment terms, and a positive price on every line are required.',
    ],
    EXTERNAL_REFERENCE_REQUIRED: [
      'Cần số tham chiếu và đơn vị phát hành/nguồn xác nhận.',
      'Enter the reference number and the issuer or confirming source.',
    ],
    REASON_REQUIRED: [
      'Nhập nội dung hoặc lý do tối thiểu 3 ký tự.',
      'Enter a message or reason of at least 3 characters.',
    ],
    APPROVER_UNAVAILABLE: [
      'Người duyệt chưa nhận lời mời hoặc không còn quyền.',
      'The approver has not accepted the invitation or no longer has access.',
    ],
    SALES_NOT_FOUND: [
      'Không tìm thấy chứng từ hoặc bạn chưa được phép xem.',
      'The document was not found or you are not allowed to view it.',
    ],
    TEAM_ACCOUNT_UNAVAILABLE: [
      'Cần tài khoản nhân sự đã đăng ký khác chủ sở hữu.',
      'A registered team member account other than the owner is required.',
    ],
    INCOTERM_INVALID: [
      'Chọn Incoterm hợp lệ và nhập địa điểm cụ thể.',
      'Select a valid Incoterm and enter a specific place.',
    ],
    DOCUMENT_LOCKED: [
      'Chứng từ đã khóa; cần bản sửa đổi hoặc xử lý bước sau.',
      'The document is locked; create a revision or continue with the next step.',
    ],
    SALES_ACTION_FORBIDDEN: [
      'Bạn không có quyền hoặc trạng thái không cho phép thao tác.',
      'You do not have permission, or the current status does not allow this action.',
    ],
    DOCUMENT_ON_HOLD: ['Chứng từ còn lý do treo chưa được xử lý.', 'The document has an unresolved hold.'],
    SOURCE_PRICE_MISMATCH: [
      'Giá, thuế và chiết khấu bước thực hiện phải khớp nguồn đã chốt.',
      'Prices, taxes and discounts must match the agreed source document.',
    ],
    FILE_INVALID: [
      'Chỉ nhận PDF, PNG, JPEG hợp lệ, tối đa 5 MB.',
      'Only valid PDF, PNG or JPEG files up to 5 MB are accepted.',
    ],
    DISCOUNT_EXCEEDS_AMOUNT: ['Chiết khấu vượt tiền hàng.', 'The discount exceeds the goods amount.'],
    ALLOCATION_EXCEEDS_PAYMENT: [
      'Tổng phân bổ vượt khoản thu còn khả dụng.',
      'The total allocation exceeds the available payment.',
    ],
    ALLOCATION_INVOICE_INVALID: [
      'Hóa đơn chưa xác nhận hoặc khác đối tác / tiền tệ.',
      'The invoice is not confirmed or has a different counterparty or currency.',
    ],
    ALLOCATION_ORDER_MISMATCH: [
      'Tiền cọc chỉ phân bổ cho hóa đơn của đúng đơn hàng.',
      'A deposit can only be allocated to invoices of the same order.',
    ],
    REFUND_EXCEEDS_PAYMENT: [
      'Số tiền hoàn vượt khoản đã thu còn khả dụng.',
      'The refund exceeds the available received amount.',
    ],
    REFUND_ALLOCATION_REQUIRED: [
      'Khoản tiền đã phân bổ hóa đơn: cần chọn hóa đơn được đảo phân bổ khi hoàn.',
      'This payment is allocated to invoices; choose which invoice allocation to reverse for the refund.',
    ],
    REFUND_ALLOCATION_EXCEEDED: [
      'Số tiền đảo phân bổ vượt phần còn lại trên hóa đơn.',
      'The reversed allocation exceeds the remaining amount on the invoice.',
    ],
    CREDIT_RETURN_REQUIRED: [
      'Chọn phiếu hàng trả đã xác nhận và nhập lý do điều chỉnh.',
      'Select a confirmed goods return and enter the reason for the adjustment.',
    ],
    CREDIT_RETURN_MISMATCH: [
      'Phiếu hàng trả phải thuộc cùng đơn hàng.',
      'The goods return must belong to the same order.',
    ],
    CREDIT_EXCEEDS_RETURN: [
      'Lượng điều chỉnh vượt lượng hàng trả còn lại.',
      'The adjusted quantity exceeds the remaining returned quantity.',
    ],
    CREDIT_EXCEEDS_INVOICE: ['Giá trị điều chỉnh vượt hóa đơn gốc.', 'The adjustment exceeds the original invoice.'],
    CASE_RESOLUTION_REQUIRED: [
      'Vụ việc cần được hai bên chấp nhận phương án xử lý để bỏ treo.',
      'Both parties must accept a resolution before the hold can be released.',
    ],
    CASE_COUNTERPARTY_REQUIRED: [
      'Bên còn lại cần xác nhận phương án xử lý.',
      'The other party must confirm the resolution.',
    ],
    INSPECTION_QUANTITY_REQUIRED: [
      'Tổng lượng đạt và không đạt phải bằng lượng kiểm tra.',
      'Accepted plus rejected quantities must equal the inspected quantity.',
    ],
    PAYMENT_AMOUNT_REQUIRED: [
      'Nhập số tiền dương; khoản thu/hoàn không có phí hoặc chiết khấu.',
      'Enter a positive amount; payments and refunds carry no fees or discounts.',
    ],
    RFQ_RESPONSE_DEADLINE_PASSED: [
      'Đã hết hạn nhận báo giá mới. Buyer cần gia hạn hoặc lập RFQ mới.',
      'The quotation deadline has passed. The buyer needs to extend it or create a new RFQ.',
    ],
    STATEMENT_PERIOD_INVALID: ['Kiểm tra kỳ đối soát và ngày đến hạn.', 'Check the statement period and due date.'],
    EXCHANGE_RATE_REQUIRED: [
      'Báo giá ngoại tệ cần tỷ giá tham chiếu VND, ngày tỷ giá và nguồn tỷ giá. Không tự dùng tỷ giá 1.',
      'Foreign-currency quotations need a VND reference rate, its date and its source. A rate of 1 is never assumed.',
    ],
    COMMISSION_POLICY_REQUIRED: [
      'Cần chính sách hoa hồng đã được Seller chấp nhận.',
      'A commission policy accepted by the seller is required.',
    ],
    COMMISSION_RATE_LOCKED: [
      'Đơn đã lưu tỷ lệ hoa hồng; chính sách mới không sửa tỷ lệ của đơn này.',
      'This order already has a commission rate; a new policy does not change it.',
    ],
    COMMISSION_POLICY_NOT_FOUND: [
      'Không tìm thấy chính sách hoặc bạn không phải Seller của chính sách.',
      'The policy was not found or you are not its seller.',
    ],
    COMMISSION_POLICY_INVALID: [
      'Nhập tỷ lệ từ 0 đến 100% và điều khoản phí tối thiểu 3 ký tự.',
      'Enter a rate from 0 to 100% and fee terms of at least 3 characters.',
    ],
    COMMISSION_RECEIPT_EXCEEDS_DUE: [
      'Tiền phí ghi nhận vượt phần Seller còn phải trả hoặc sai độ chính xác tiền tệ.',
      'The recorded fee exceeds what the seller still owes or has the wrong currency precision.',
    ],
    MARKETPLACE_ADMIN_REQUIRED: [
      'Chức năng này chỉ dành cho quản trị sàn hoặc chủ Seller được phép.',
      'Only marketplace administrators or authorized seller owners can use this.',
    ],
    TAX_CODE_MISMATCH: [
      'Mã thuế không khớp cách xử lý hoặc thuế suất. Chọn lại từ danh mục thuế.',
      'The tax code does not match the tax treatment or rate. Select it again from the tax list.',
    ],
    NUMBER_RESERVATION_INVALID: [
      'Số chứng từ không còn hợp lệ. Mở lại phiếu để lấy số mới.',
      'The document number is no longer valid. Reopen the form to get a new number.',
    ],
    CREDIT_CLOSED_QUANTITY_REQUIRED: [
      'Cần phiếu hàng trả hoặc phần lượng chưa giao đã được hai bên xác nhận đóng.',
      'A goods return or an undelivered quantity that both parties agreed to close is required.',
    ],
    CLOSED_QUANTITY_ALREADY_CREDITED: [
      'Phần đóng đã có chứng từ điều chỉnh giảm. Lập cam kết mới nếu cần đặt thêm; không bỏ đóng trực tiếp.',
      'The closed quantity already has a credit. Create a new commitment to order more; it cannot be reopened directly.',
    ],
    CREDIT_EXCEEDS_CLOSED_QUANTITY: [
      'Lượng điều chỉnh vượt phần chưa giao đã thống nhất đóng còn lại.',
      'The adjusted quantity exceeds the remaining agreed closed quantity.',
    ],
    INVOICE_QUANTITY_EXCEEDED: [
      'Tổng lượng hóa đơn qua các tuyến vượt lượng của dòng đơn hàng.',
      'The total invoiced quantity across routes exceeds the order line quantity.',
    ],
    SOURCE_TERMS_MISMATCH: [
      'Các báo giá phải cùng hai bên, tiền tệ, thị trường và điều kiện giao hàng, thanh toán, đóng gói, ngày giao.',
      'The quotations must share the same parties, currency, market and delivery, payment, packaging and date terms.',
    ],
    EXTERNAL_REFERENCE_ALREADY_RECORDED: [
      'Số chứng từ của nguồn phát hành này đã được ghi nhận. Mở chứng từ cũ để đối chiếu; dùng phân bổ nhiều hóa đơn cho cùng một khoản thu.',
      "This issuer's document number is already recorded. Open the earlier document to compare; allocate one payment across several invoices instead.",
    ],
  }
  if (labels[code]) return labels[code][vi ? 0 : 1]
  return vi
    ? `Chưa thực hiện được (${code || 'lỗi kết nối'}). Nội dung đã nhập được giữ lại; vui lòng kiểm tra và thử lại.`
    : `The request could not be completed (${code || 'connection error'}). Your input is preserved; check the document and try again.`
}
