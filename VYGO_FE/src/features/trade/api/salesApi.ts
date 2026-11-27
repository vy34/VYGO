export type PaymentScheduleLine = {
  id: string
  label: string
  amountType: 'Percentage' | 'Fixed' | 'Balance'
  value: number
  trigger: 'OrderConfirmed' | 'FullReceipt' | 'EachReceipt' | 'FixedDate'
  days: number
  dueOn: string | null
  requiredBeforeDelivery: boolean
}
export type PaymentScheduleTerms = { timeZoneId: string; lines: PaymentScheduleLine[] }
export type PaymentApplication = { installmentKey: string; amount: number }
export type PaymentInstallment = {
  key: string
  lineId: string
  label: string
  trigger: PaymentScheduleLine['trigger']
  dueOn: string | null
  amount: number
  received: number
  pending: number
  outstanding: number
  overdueDays: number
  requiredBeforeDelivery: boolean
  receipts: { documentId: string | null; number: string; amount: number; paidOn: string | null }[]
}
export type PaymentSchedule = {
  terms: PaymentScheduleTerms | null
  revision: number
  active: boolean
  today: string
  due: number
  overdue: number
  beforeDeliveryOutstanding: number
  nextDueOn: string | null
  nextDueAmount: number
  installments: PaymentInstallment[]
  proposal: { terms: PaymentScheduleTerms; proposedByBuyer: boolean; reason: string; createdAt: string } | null
  canPropose: boolean
  canReview: boolean
  canWithdraw: boolean
  deliveryPaymentOverridden?: boolean
  canOverrideDelivery?: boolean
}
export type PaymentScheduleAction = 'Propose' | 'Accept' | 'Reject' | 'Withdraw' | 'Remind' | 'OverrideDelivery'
export type GoodsReceiptInput = { lineId: string; quantity: number; acceptedQuantity: number; rejectedQuantity: number }
export type OrderChangeLine = { lineId: string; quantity: number; unitPrice: number }
export type OrderChangeProposal = {
  id: string
  revision: number
  proposedByBuyer: boolean
  destination: string
  neededOn: string | null
  reason: string
  lines: OrderChangeLine[]
}
export type OrderChangeHistory = {
  proposal: OrderChangeProposal
  status: 'Pending' | 'Accepted' | 'Rejected' | 'Withdrawn'
  createdAt: string
  resolvedAt: string | null
  resolvedByBuyer: boolean | null
}
export type OrderChanges = {
  proposal: OrderChangeProposal | null
  history?: OrderChangeHistory[]
  canPropose: boolean
  canReview: boolean
  canWithdraw: boolean
  canChangeAmounts: boolean
}
export type OrderOperations = {
  fulfillment: string
  payment: string
  canShip: boolean
  beforeDeliveryOutstanding: number
  due: number
  overdue: number
  pending: number
  nextDueOn: string | null
}
export type OrderTask = {
  detail?: string | null
  code: string
  responsibleParty: string
  action: string | null
  documentId: string
  documentNumber: string
  canAct: boolean
  amount: number | null
  item: string | null
  quantity: number | null
  unit: string | null
}
export type OrderGuidance = { stage: string; tasks: OrderTask[]; completionBlockers: OrderTask[] }
import { request, ApiError } from '../../../shared/api/client'
import { salesValidationError } from '../model/salesValidationError'
import { prepareSalesInput } from '../model/salesInput'
export const salesKinds = [
  'Quotation',
  'Contract',
  'Order',
  'Delivery',
  'Issue',
  'Receipt',
  'Inspection',
  'Invoice',
  'Payment',
  'Advance',
  'Return',
  'Credit',
  'Refund',
] as const
export type SalesKind = (typeof salesKinds)[number]
export const isCash = (kind: string) => ['Payment', 'Advance', 'Refund'].includes(kind)
export type SalesAllocation = { invoiceId: string; number?: string; amount: number }
export type SalesOption = { id: string; number: string; kind: string; total: number; available: number }
export type SalesFlow = {
  guidance?: OrderGuidance | null
  bothCompletionConfirmed?: boolean
  commissionOutstanding?: number
  commissionPaymentPending?: boolean
  commissionPolicyMissing?: boolean
  completionConfirmedByMe?: boolean
  canManageCases: boolean
  orderId: string
  completedAt: string | null
  documents: SalesDoc[]
  lines: {
    lineId: string
    name: string
    unit: string
    ordered: number
    shipped: number
    received: number
    accepted: number
    returned: number
    closed: number
    invoiced: number
  }[]
  completionBlockers: string[]
  cases: {
    priceReduction?: number
    acceptRejectedGoods?: boolean
    id: string
    state: string
    reason: string
    resolution: string
    proposedByBuyer: boolean
    createdAt: string
    allowedActions: string[]
  }[]
  invoiced: number
  credited: number
  paid: number
  outstanding: number
  unallocated: number
}
export type SalesLine = {
  orderedQuantity?: number
  taxCode?: string
  id: string
  sourceLineId: string | null
  productId?: string | null
  name: string
  unit: string
  specifications: string
  lot: string
  warehouse: string
  quantity: number
  acceptedQuantity: number
  rejectedQuantity: number
  unitPrice: number
  discountRate: number
  taxTreatment: string
  taxRate: number
  discount: number
  net: number
  tax: number
  total: number
  delivered: number
  issued: number
  received: number
  accepted: number
  invoiced: number
  reserved: number
  closedQuantity?: number
}
export type OrderPaymentPolicy = {
  overdueDays: number
  overdueUnreported: number
  creditBlocked: boolean
  newOrdersBlocked: boolean
  shipmentBlocked: boolean
  escalated: boolean
  autoCancelEligible: boolean
  cancellationSettlementPending: boolean
  disputed: boolean
}
export type BuyerPaymentRestriction = {
  overdueDays: number
  creditBlocked: boolean
  newOrdersBlocked: boolean
  debtOrderId: string | null
  debtOrderNumber: string | null
}
export type SalesDoc = {
  paymentPolicy?: OrderPaymentPolicy | null
  buyerPaymentRestriction?: BuyerPaymentRestriction | null
  returnTreatment?: 'Refund' | 'Replacement'
  orderChanges?: OrderChanges | null
  goodsReceiptToday?: string | null
  operations?: OrderOperations | null
  paymentScheduleTerms?: PaymentScheduleTerms | null
  paymentSchedule?: PaymentSchedule | null
  paymentApplications?: PaymentApplication[]
  paymentDate?: string | null
  goodsReceivedOn?: string | null
  guidance?: OrderGuidance | null
  paymentSource?: 'UserRecorded' | 'SePayBankHub' | null
  canAddAttachments?: boolean
  effectiveFrom?: string | null
  effectiveUntil?: string | null
  workflowStatus?: string | null
  sellerAddress?: string
  deliveryMethod?: string
  buyerPlacedOrder?: boolean
  sellerEditingProposal?: boolean
  money?: {
    expected: number
    declaredPending: number
    received: number
    refunded: number
    netReceived: number
    outstanding: number
    overpaid: number
    invoiceApplied: number
  }
  exchangeRate?: number | null
  exchangeRateDate?: string | null
  exchangeRateSource?: string
  sources?: { id: string; number: string; revision: number; rfqId: string; kind: string }[]
  relatedReturnId?: string | null
  completedAt?: string | null
  commissionOutstanding?: number
  credited?: number
  refunded?: number
  outstanding?: number
  unallocated?: number
  allocations?: SalesAllocation[]
  rfqRevision?: number
  rfqChanged?: boolean
  id: string
  organizationId: string
  buyerId: string
  rfqId: string
  rootId: string
  sourceId: string | null
  kind: SalesKind
  number: string
  revision: number
  state: string
  version: string
  buyerName: string
  sellerName: string
  market: string
  currency: string
  validUntil: string | null
  neededOn: string | null
  destination: string
  incoterm: string
  incotermPlace: string
  paymentTerms: string
  packaging: string
  notes: string
  internalNotes: string
  externalReference: string
  issuer: string
  documentDiscount: number
  fee: number
  feeTaxRate: number
  total: number
  paidAmount: number
  paid: number
  approvalMode: string
  isBuyer: boolean
  createdAt: string
  updatedAt: string
  lines: SalesLine[]
  events: { actorId: string; action: string; message: string; createdAt: string }[]
  approvals: { userId: string; position: number; round: number; approved: boolean; active: boolean }[]
  holds: { id: string; reason: string; active: boolean }[]
  files: { id: string; name: string; shared: boolean; size?: number }[]
  allowedActions: string[]
}
export type SalesInput = Pick<
  SalesDoc,
  | 'kind'
  | 'rfqId'
  | 'sourceId'
  | 'market'
  | 'currency'
  | 'validUntil'
  | 'effectiveFrom'
  | 'effectiveUntil'
  | 'neededOn'
  | 'destination'
  | 'deliveryMethod'
  | 'incoterm'
  | 'incotermPlace'
  | 'paymentTerms'
  | 'packaging'
  | 'notes'
  | 'internalNotes'
  | 'externalReference'
  | 'issuer'
  | 'documentDiscount'
  | 'fee'
  | 'feeTaxRate'
  | 'paidAmount'
  | 'approvalMode'
> & {
  returnTreatment?: 'Refund' | 'Replacement'
  paymentScheduleTerms?: PaymentScheduleTerms | null
  paymentDate?: string | null
  paymentApplications?: PaymentApplication[]
  actionMessage?: string
  numberReservationKey?: string
  requestKey: string
  expectedVersion: string
  lines: Partial<SalesLine>[]
  approverIds: string[]
  relatedReturnId?: string | null
  allocations?: SalesAllocation[]
  additionalSourceIds?: string[]
  exchangeRate?: number | null
  exchangeRateDate?: string | null
  exchangeRateSource?: string
}
export type SalesTeam = {
  organizationId: string
  userId: string
  name: string
  role: string
  accepted: boolean
  active: boolean
}
export type SalesRevision = Pick<
  SalesDoc,
  | 'id'
  | 'number'
  | 'revision'
  | 'state'
  | 'currency'
  | 'destination'
  | 'validUntil'
  | 'createdAt'
  | 'updatedAt'
  | 'events'
> & { amount: number }
export type SalesColumnFilters = { number: string; partner: string; destination: string }
export const salesApi = {
  reserveQuotationNumber: (rfqId: string, requestKey: string, signal?: AbortSignal) =>
    request<{ requestKey: string; number: string }>('/api/v1/sales/quotation-number', {
      method: 'POST',
      body: { rfqId, requestKey },
      signal,
    }),
  reserveContractNumber: (sourceId: string, requestKey: string, signal?: AbortSignal) =>
    request<{ requestKey: string; number: string }>('/api/v1/sales/contract-number', {
      method: 'POST',
      body: { sourceId, requestKey },
      signal,
    }),
  list: (
    kind: string,
    state: string,
    search: string,
    page: number,
    signal?: AbortSignal,
    rfqId?: string,
    validity?: { from?: string; before?: string; effectiveOnly?: boolean },
    columns?: Partial<SalesColumnFilters>,
    work?: string,
  ) =>
    request<{ items: SalesDoc[]; page: number; totalPages: number; totalCount: number }>(
      `/api/v1/sales/documents?${new URLSearchParams({ ...(kind ? { kind } : {}), ...(state ? { state } : {}), ...(search ? { search } : {}), ...(rfqId ? { rfqId } : {}), ...(validity?.from ? { validUntilFrom: validity.from } : {}), ...(validity?.before ? { validUntilBefore: validity.before } : {}), ...(validity?.effectiveOnly ? { effectiveOnly: 'true' } : {}), ...(columns?.number?.trim() ? { number: columns.number.trim() } : {}), ...(columns?.partner?.trim() ? { partner: columns.partner.trim() } : {}), ...(columns?.destination?.trim() ? { destination: columns.destination.trim() } : {}), ...(work ? { work } : {}), page: String(page) })}`,
      { signal },
    ),
  get: (id: string, signal?: AbortSignal) => request<SalesDoc>(`/api/v1/sales/documents/${id}`, { signal }),
  history: (id: string, signal?: AbortSignal) =>
    request<SalesRevision[]>(`/api/v1/sales/documents/${id}/history`, { signal }),
  save: (id: string | null, body: SalesInput) =>
    request<SalesDoc>(`/api/v1/sales/documents${id ? `/${id}` : ''}`, {
      method: id ? 'PUT' : 'POST',
      body: prepareSalesInput(body),
    }),
  act: (
    doc: SalesDoc,
    action: string,
    message: string,
    requestKey: string,
    holdId?: string,
    occurredOn?: string,
    receiptLines?: GoodsReceiptInput[],
  ) =>
    request<SalesDoc>(`/api/v1/sales/documents/${doc.id}/actions`, {
      method: 'POST',
      body: { action, message, requestKey, expectedVersion: doc.version, holdId, occurredOn, receiptLines },
    }),
  compatibleQuotes: (id: string, signal?: AbortSignal) =>
    request<SalesDoc[]>(`/api/v1/sales/documents/${id}/compatible-quotes`, { signal }),
  sourceLines: (id: string, target: string, signal?: AbortSignal) =>
    request<{ lineId: string; available: number }[]>(
      `/api/v1/sales/documents/${id}/source-lines?target=${encodeURIComponent(target)}`,
      { signal },
    ),
  flow: (id: string, signal?: AbortSignal) => request<SalesFlow>(`/api/v1/sales/documents/${id}/flow`, { signal }),
  options: (id: string, target: string, signal?: AbortSignal) =>
    request<SalesOption[]>(`/api/v1/sales/documents/${id}/settlement-options?target=${encodeURIComponent(target)}`, {
      signal,
    }),
  allocate: (doc: SalesDoc, allocations: SalesAllocation[], requestKey: string) =>
    request<SalesDoc>(`/api/v1/sales/documents/${doc.id}/allocations`, {
      method: 'POST',
      body: { requestKey, expectedVersion: doc.version, allocations },
    }),
  dispute: (
    doc: SalesDoc,
    action: string,
    message: string,
    requestKey: string,
    caseId?: string,
    settlement?: { priceReduction: number; acceptRejectedGoods: boolean },
  ) =>
    request<SalesDoc>(`/api/v1/sales/documents/${doc.id}/cases`, {
      method: 'POST',
      body: { requestKey, expectedVersion: doc.version, action, message, caseId, ...settlement },
    }),
  paymentSchedule: (
    doc: SalesDoc,
    action: PaymentScheduleAction,
    reason: string,
    requestKey: string,
    terms?: PaymentScheduleTerms,
  ) =>
    request<SalesDoc>(`/api/v1/sales/documents/${doc.id}/payment-schedule`, {
      method: 'POST',
      body: { requestKey, expectedVersion: doc.version, action, reason, terms },
    }),
  orderChange: (
    doc: SalesDoc,
    body: {
      action: 'Propose' | 'Accept' | 'Reject' | 'Withdraw'
      destination?: string
      neededOn?: string | null
      reason?: string
      lines?: OrderChangeLine[]
      requestKey: string
    },
  ) =>
    request<SalesDoc>(`/api/v1/sales/documents/${doc.id}/order-change`, {
      method: 'POST',
      body: { ...body, expectedVersion: doc.version },
    }),
  team: (signal?: AbortSignal) => request<SalesTeam[]>('/api/v1/sales/team', { signal }),
  invite: (organizationId: string, email: string, role: string, active = true) =>
    request<SalesTeam[]>('/api/v1/sales/team', { method: 'POST', body: { organizationId, email, role, active } }),
  join: (organization: string) =>
    request<SalesTeam[]>(`/api/v1/sales/team/${organization}/join`, { method: 'POST', body: {} }),
  revoke: (user: string) => request<SalesTeam[]>(`/api/v1/sales/team/${user}/revoke`, { method: 'POST', body: {} }),
  upload: (id: string, file: File, shared: boolean, requestKey?: string) => {
    const body = new FormData()
    body.append('file', file)
    body.append('shared', String(shared))
    if (requestKey) body.append('requestKey', requestKey)
    return request<{ id: string; name: string; shared: boolean; size?: number }>(
      `/api/v1/sales/documents/${id}/files`,
      { method: 'POST', body },
    )
  },
  deleteFile: (id: string, file: string) =>
    request<SalesDoc>(`/api/v1/sales/documents/${id}/files/${file}`, { method: 'DELETE' }),
  download: (id: string, file: string) =>
    request<Blob>(`/api/v1/sales/documents/${id}/files/${file}`, { responseType: 'blob' }),
}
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
export const stateLabel = (s: string, vi: boolean) =>
  vi
    ? (viStates[s] ?? s)
    : s === 'ChangesRequested'
      ? 'Awaiting seller changes'
      : s === 'AwaitingSeller'
        ? 'Awaiting seller confirmation'
        : s === 'Approved'
          ? 'Terms sent'
          : s === 'PendingApproval'
            ? 'Not sent'
            : s
const enActions: Record<string, string> = {
  Submit: 'Send terms',
  PlaceOrder: 'Place order',
  ConfirmOrder: 'Confirm order',
  ProposeChange: 'Propose changes',
  SendQuote: 'Send quotation',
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
    ORDER_AMOUNTS_LOCKED: [
      'Đơn đã có bước thực hiện. Giữ giá và lượng đã chốt; dùng trả hàng hoặc đóng phần còn lại để điều chỉnh nghĩa vụ.',
      'Execution has started. Use returns or close the remaining quantity to adjust obligations.',
    ],
    ORDER_CHANGE_PENDING: ['Đang có đề xuất điều chỉnh chờ xử lý.', 'An order amendment is already pending.'],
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
  const labels: Record<string, string> = {
    CONTRACT_DATES_INVALID:
      'Nhập ngày hiệu lực và ngày hết hiệu lực hợp đồng; ngày hết hiệu lực phải bằng hoặc sau ngày hiệu lực.',
    REQUEST_CHANGED: 'Dữ liệu đã thay đổi. Tải lại bản mới trước khi thao tác.',
    REQUEST_KEY_REUSED: 'Mã gửi đã dùng cho nội dung khác. Kiểm tra chứng từ trước khi gửi lại.',
    SOURCE_UNAVAILABLE: 'Nguồn đã hết hạn, chưa được chốt, bị đóng hoặc đang treo.',
    SOURCE_QUANTITY_EXCEEDED: 'Số lượng vượt phần nguồn còn khả dụng, kể cả phiếu nháp đang giữ nguồn.',
    SOURCE_ROUTE_CONFLICT: 'Đã có chứng từ theo tuyến khác. Tiếp tục từ chứng từ đó để tránh ghi nhận hai lần.',
    PAYMENT_EXCEEDS_BALANCE: 'Khoản thu vượt số tiền còn lại, kể cả khoản đang chờ đối chiếu.',
    INVOICE_EXCEEDS_BALANCE: 'Giá trị hóa đơn vượt phần nguồn còn lại.',
    DOCUMENT_HAS_DEPENDENCIES: 'Chứng từ đã có bước sau; không thể sửa hoặc bỏ duyệt trực tiếp.',
    DOCUMENT_HAS_PENDING_CHILDREN: 'Còn chứng từ con chưa xử lý xong.',
    COMMERCIAL_TERMS_REQUIRED: 'Cần hiệu lực còn hạn, giao hàng, thanh toán và giá dương cho từng dòng.',
    EXTERNAL_REFERENCE_REQUIRED: 'Cần số tham chiếu và đơn vị phát hành/nguồn xác nhận.',
    REASON_REQUIRED: 'Nhập nội dung hoặc lý do tối thiểu 3 ký tự.',
    APPROVER_UNAVAILABLE: 'Người duyệt chưa nhận lời mời hoặc không còn quyền.',
    SALES_NOT_FOUND: 'Không tìm thấy chứng từ hoặc bạn chưa được phép xem.',
    TEAM_ACCOUNT_UNAVAILABLE: 'Cần tài khoản nhân sự đã đăng ký khác chủ sở hữu.',
    INCOTERM_INVALID: 'Chọn Incoterm hợp lệ và nhập địa điểm cụ thể.',
    DOCUMENT_LOCKED: 'Chứng từ đã khóa; cần bản sửa đổi hoặc xử lý bước sau.',
    SALES_ACTION_FORBIDDEN: 'Bạn không có quyền hoặc trạng thái không cho phép thao tác.',
    DOCUMENT_ON_HOLD: 'Chứng từ còn lý do treo chưa được xử lý.',
    SOURCE_PRICE_MISMATCH: 'Giá, thuế và chiết khấu bước thực hiện phải khớp nguồn đã chốt.',
    FILE_INVALID: 'Chỉ nhận PDF, PNG, JPEG hợp lệ, tối đa 5 MB.',
    DISCOUNT_EXCEEDS_AMOUNT: 'Chiết khấu vượt tiền hàng.',
  }
  if (code.startsWith('ORDER_NOT_READY:'))
    return vi
      ? 'Đơn chưa đủ điều kiện hoàn tất. Xem các việc còn lại tại tab Tiến độ & đối soát.'
      : 'The order is not ready. Review the blockers in Progress & reconciliation.'
  Object.assign(labels, {
    ALLOCATION_EXCEEDS_PAYMENT: 'Tổng phân bổ vượt khoản thu còn khả dụng.',
    ALLOCATION_INVOICE_INVALID: 'Hóa đơn chưa xác nhận hoặc khác đối tác / tiền tệ.',
    ALLOCATION_ORDER_MISMATCH: 'Tiền cọc chỉ phân bổ cho hóa đơn của đúng đơn hàng.',
    REFUND_EXCEEDS_PAYMENT: 'Số tiền hoàn vượt khoản đã thu còn khả dụng.',
    REFUND_ALLOCATION_REQUIRED: 'Khoản tiền đã phân bổ hóa đơn: cần chọn hóa đơn được đảo phân bổ khi hoàn.',
    REFUND_ALLOCATION_EXCEEDED: 'Số tiền đảo phân bổ vượt phần còn lại trên hóa đơn.',
    CREDIT_RETURN_REQUIRED: 'Chọn phiếu hàng trả đã xác nhận và nhập lý do điều chỉnh.',
    CREDIT_RETURN_MISMATCH: 'Phiếu hàng trả phải thuộc cùng đơn hàng.',
    CREDIT_EXCEEDS_RETURN: 'Lượng điều chỉnh vượt lượng hàng trả còn lại.',
    CREDIT_EXCEEDS_INVOICE: 'Giá trị điều chỉnh vượt hóa đơn gốc.',
    CASE_RESOLUTION_REQUIRED: 'Vụ việc cần được hai bên chấp nhận phương án xử lý để bỏ treo.',
    CASE_COUNTERPARTY_REQUIRED: 'Bên còn lại cần xác nhận phương án xử lý.',
    INSPECTION_QUANTITY_REQUIRED: 'Tổng lượng đạt và không đạt phải bằng lượng kiểm tra.',
    PAYMENT_AMOUNT_REQUIRED: 'Nhập số tiền dương; khoản thu/hoàn không có phí hoặc chiết khấu.',
  })
  labels.RFQ_RESPONSE_DEADLINE_PASSED = 'Đã hết hạn nhận báo giá mới. Buyer cần gia hạn hoặc lập RFQ mới.'
  labels.STATEMENT_PERIOD_INVALID = 'Kiểm tra kỳ đối soát và ngày đến hạn.'
  labels.EXCHANGE_RATE_REQUIRED =
    'Báo giá ngoại tệ cần tỷ giá tham chiếu VND, ngày tỷ giá và nguồn tỷ giá. Không tự dùng tỷ giá 1.'
  Object.assign(labels, {
    COMMISSION_POLICY_REQUIRED: 'Cần chính sách hoa hồng đã được Seller chấp nhận.',
    COMMISSION_RATE_LOCKED: 'Đơn đã lưu tỷ lệ hoa hồng; chính sách mới không sửa tỷ lệ của đơn này.',
    COMMISSION_POLICY_NOT_FOUND: 'Không tìm thấy chính sách hoặc bạn không phải Seller của chính sách.',
    COMMISSION_POLICY_INVALID: 'Nhập tỷ lệ từ 0 đến 100% và điều khoản phí tối thiểu 3 ký tự.',
    COMMISSION_RECEIPT_EXCEEDS_DUE: 'Tiền phí ghi nhận vượt phần Seller còn phải trả hoặc sai độ chính xác tiền tệ.',
    MARKETPLACE_ADMIN_REQUIRED: 'Chức năng này chỉ dành cho quản trị sàn hoặc chủ Seller được phép.',
  })
  labels.TAX_CODE_MISMATCH = 'Mã thuế không khớp cách xử lý hoặc thuế suất. Chọn lại từ danh mục thuế.'
  labels.NUMBER_RESERVATION_INVALID = 'Số chứng từ không còn hợp lệ. Mở lại phiếu để lấy số mới.'
  labels.CREDIT_CLOSED_QUANTITY_REQUIRED = 'Cần phiếu hàng trả hoặc phần lượng chưa giao đã được hai bên xác nhận đóng.'
  labels.CLOSED_QUANTITY_ALREADY_CREDITED =
    'Phần đóng đã có chứng từ điều chỉnh giảm. Lập cam kết mới nếu cần đặt thêm; không bỏ đóng trực tiếp.'
  labels.CREDIT_EXCEEDS_CLOSED_QUANTITY = 'Lượng điều chỉnh vượt phần chưa giao đã thống nhất đóng còn lại.'
  labels.INVOICE_QUANTITY_EXCEEDED = 'Tổng lượng hóa đơn qua các tuyến vượt lượng của dòng đơn hàng.'
  labels.SOURCE_TERMS_MISMATCH =
    'Các báo giá phải cùng hai bên, tiền tệ, thị trường và điều kiện giao hàng, thanh toán, đóng gói, ngày giao.'
  labels.EXTERNAL_REFERENCE_ALREADY_RECORDED =
    'Số chứng từ của nguồn phát hành này đã được ghi nhận. Mở chứng từ cũ để đối chiếu; dùng phân bổ nhiều hóa đơn cho cùng một khoản thu.'
  if (!vi) return `${code || 'Request failed'}. Your input is preserved; check the document and retry.`
  return (
    labels[code] ??
    `Chưa thực hiện được (${code || 'lỗi kết nối'}). Nội dung đã nhập được giữ lại; vui lòng kiểm tra và thử lại.`
  )
}
