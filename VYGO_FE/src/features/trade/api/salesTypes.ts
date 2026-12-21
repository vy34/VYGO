import type {
  DeliveryMode,
  OrderChanges,
  OrderGuidance,
  OrderOperations,
  PaymentApplication,
  PaymentSchedule,
  PaymentScheduleTerms,
} from './salesOrderTypes'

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
  shipment?: { shippedOn: string; agreedShipByOn: string | null; isLate: boolean } | null
  paymentScheduleTerms?: PaymentScheduleTerms | null
  paymentSchedule?: PaymentSchedule | null
  paymentApplications?: PaymentApplication[]
  paymentDate?: string | null
  goodsReceivedOn?: string | null
  guidance?: OrderGuidance | null
  paymentSource?: 'UserRecorded' | 'SePayBankHub' | 'SePayWebhooks' | null
  canAddAttachments?: boolean
  effectiveFrom?: string | null
  effectiveUntil?: string | null
  workflowStatus?: string | null
  sellerAddress?: string
  deliveryMethod?: string
  buyerPlacedOrder?: boolean
  sellerEditingProposal?: boolean
  availableLateShipmentDiscountPercent?: number | null
  money?: {
    expected: number
    declaredPending: number
    received: number
    refunded: number
    netReceived: number
    outstanding: number
    overpaid: number
    invoiceApplied: number
    lateShipmentDiscount?: number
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
  shipByOn?: string | null
  destination: string
  deliveryMode?: DeliveryMode | null
  deliveryLeadDays?: number | null
  quotedDeliveryOn?: string | null
  requestedDeliveryOn?: string | null
  proposedDeliveryOn?: string | null
  officialDeliveryOn?: string | null
  expectedDeliveryOn?: string | null
  actualDeliveryOn?: string | null
  requestedDeliveryBeforeLeadTime?: boolean
  limitOrderQuantity?: boolean
  deliveryDateHistory?: {
    previousOn: string | null
    officialOn: string
    agreedAt: string
    agreedByBuyer: boolean
  }[]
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
  events: { id?: string; actorId: string; action: string; message: string; createdAt: string }[]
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
  | 'shipByOn'
  | 'deliveryMode'
  | 'deliveryLeadDays'
  | 'quotedDeliveryOn'
  | 'requestedDeliveryOn'
  | 'limitOrderQuantity'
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
