import { ApiError, request } from '../../../shared/api/client'
import { prepareSalesInput } from '../model/salesInput'
import type {
  GoodsReceiptInput,
  OrderChangeLine,
  OrderDeliveryTiming,
  PaymentScheduleAction,
  PaymentScheduleTerms,
} from './salesOrderTypes'
import type {
  SalesAllocation,
  SalesDoc,
  SalesFlow,
  SalesInput,
  SalesOption,
  SalesRevision,
  SalesTeam,
} from './salesTypes'

export type SalesColumnFilters = { number: string; partner: string; destination: string }
export type BuyerPurchaseFilter = {
  purchaseItem: string
  purchaseUnit: string
  purchaseCurrency: string
  purchaseMonths: string
}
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
    purchase?: BuyerPurchaseFilter,
  ): Promise<SalesPage<SalesRegisterRow>> => {
    const params = salesListQuery(kind, state, search, page, undefined, validity, columns, work)
    if (purchase) {
      for (const [key, value] of Object.entries(purchase)) if (value) params.set(key, value)
    }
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
