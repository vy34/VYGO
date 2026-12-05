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
import { ApiError, request } from '../../../shared/api/client'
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
  shipment?: { shippedOn: string; agreedShipByOn: string | null; isLate: boolean } | null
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
export type SalesColumnFilters = { number: string; partner: string; destination: string }
type SalesValidityFilter = { from?: string; before?: string; effectiveOnly?: boolean }
type SalesPage<T> = { items: T[]; page: number; totalPages: number; totalCount: number }
export type SalesRegisterRow = Pick<
  SalesDoc,
  | 'id'
  | 'kind'
  | 'number'
  | 'state'
  | 'buyerName'
  | 'sellerName'
  | 'destination'
  | 'currency'
  | 'total'
  | 'createdAt'
  | 'validUntil'
  | 'effectiveFrom'
  | 'effectiveUntil'
  | 'isBuyer'
  | 'completedAt'
  | 'workflowStatus'
  | 'commissionOutstanding'
> & {
  canEdit: boolean
  onHold: boolean
  paymentSchedule: { hasTerms: boolean; overdue: number; nextDueOn: string | null } | null
  deliveryTiming?: OrderDeliveryTiming | null
}

function salesListQuery(
  kind: string,
  state: string,
  search: string,
  page: number,
  rfqId?: string,
  validity?: SalesValidityFilter,
  columns?: Partial<SalesColumnFilters>,
  work?: string,
) {
  const params = new URLSearchParams({ page: String(page) })
  if (kind) params.set('kind', kind)
  if (state) params.set('state', state)
  if (search) params.set('search', search)
  if (rfqId) params.set('rfqId', rfqId)
  if (validity?.from) params.set('validUntilFrom', validity.from)
  if (validity?.before) params.set('validUntilBefore', validity.before)
  if (validity?.effectiveOnly) params.set('effectiveOnly', 'true')
  if (work) params.set('work', work)
  for (const key of ['number', 'partner', 'destination'] as const) {
    const term = columns?.[key]?.trim()
    if (term) params.set(key, term)
  }
  return params
}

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
    validity?: SalesValidityFilter,
    columns?: Partial<SalesColumnFilters>,
    work?: string,
  ) =>
    request<SalesPage<SalesDoc>>(
      `/api/v1/sales/documents?${salesListQuery(kind, state, search, page, rfqId, validity, columns, work)}`,
      { signal },
    ),
  register: async (
    kind: string,
    state: string,
    search: string,
    page: number,
    signal: AbortSignal,
    validity: SalesValidityFilter,
    columns: SalesColumnFilters,
    work?: string,
  ): Promise<SalesPage<SalesRegisterRow>> => {
    const params = salesListQuery(kind, state, search, page, undefined, validity, columns, work)
    try {
      return await request<SalesPage<SalesRegisterRow>>(`/api/v1/sales/documents/register?${params}`, { signal })
    } catch (error) {
      // Keep the register usable while a development or rolling deployment still serves the older API.
      if (!(error instanceof ApiError) || error.status !== 404 || error.code !== 'REQUEST_FAILED') throw error
      const full = await request<SalesPage<SalesDoc>>(`/api/v1/sales/documents?${params}`, { signal })
      return {
        ...full,
        items: full.items.map((doc) => ({
          ...doc,
          canEdit: doc.allowedActions.includes('Edit'),
          onHold: doc.holds.some((hold) => hold.active),
          deliveryTiming: doc.operations?.deliveryTiming,
          paymentSchedule: doc.paymentSchedule?.active
            ? {
                hasTerms: !!doc.paymentSchedule.terms,
                overdue: doc.paymentSchedule.overdue,
                nextDueOn: doc.paymentSchedule.nextDueOn,
              }
            : null,
        })),
      }
    }
  },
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
  confirmOrder: (doc: SalesDoc, shipByOn: string, requestKey: string) =>
    request<SalesDoc>(`/api/v1/sales/documents/${doc.id}/actions`, {
      method: 'POST',
      body: { action: 'ConfirmOrder', shipByOn, requestKey, expectedVersion: doc.version },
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
      shipByOn?: string | null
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
