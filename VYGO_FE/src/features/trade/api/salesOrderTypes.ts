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
export type DeliveryMode = 'ProcessingTime' | 'EstimatedDate' | 'AtOrder'
export type GoodsReceiptInput = { lineId: string; quantity: number; acceptedQuantity: number; rejectedQuantity: number }
export type OrderChangeLine = { lineId: string; quantity: number; unitPrice: number }
export type OrderChangeProposal = {
  id: string
  revision: number
  proposedByBuyer: boolean
  destination: string
  neededOn: string | null
  shipByOn?: string | null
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
type ShipmentDeadlineStatus = 'ShipmentDeadlineMissing' | 'ShipmentOverdue' | 'ShipmentRescheduleRequired'
export type OrderDeliveryTiming = {
  shipByOn: string | null
  receiveByOn: string | null
  today: string
  shipmentDeadlineStatus: ShipmentDeadlineStatus | null
  receiptOverdue: boolean
  deliveryDateRole?: 'Requested' | 'Proposed' | 'Official' | null
  shipmentCancellationRespondBy?: string | null
  shipmentCancellationResponseOverdue?: boolean
}
export type OrderOperations = {
  fulfillment: string
  shipmentDeadlineStatus?: ShipmentDeadlineStatus | null
  shipmentCancellation?: { reason: string; requestedAt: string; respondBy?: string; responseOverdue?: boolean } | null
  shipmentCancellationSupport?: ShipmentCancellationSupport | null
  receiptOverdue?: boolean
  deliveryTiming?: OrderDeliveryTiming | null
  payment: string
  canShip: boolean
  beforeDeliveryOutstanding: number
  due: number
  overdue: number
  pending: number
  nextDueOn: string | null
}
export type ShipmentCancellationSupport = {
  id: string
  reason: string
  requestedAt: string
  awaitingResponse: boolean
  response: string | null
  respondedAt: string | null
  sellerRespondBy?: string | null
  outcome?: string | null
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
