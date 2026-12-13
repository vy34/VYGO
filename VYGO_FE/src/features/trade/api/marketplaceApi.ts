import { request } from '../../../shared/api/client'
import type { MarketplaceNotice } from '../model/notificationText'
import type { SalesFlow } from './salesTypes'
import type { ShipmentCancellationSupport } from './salesOrderTypes'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CommissionPolicy = { id: string; rate: number; terms: string; acceptedAt: string | null }

export type OrderCommission = {
  orderCompleted: boolean
  currency: string
  rate: number | null
  actualCollected: number
  charge: number
  paid: number
  outstanding: number
  sellerCredit: number
  entries: { baseChange: number; chargeChange: number; reason: string; createdAt: string }[]
  receipts: { amount: number; reference: string; issuer: string; createdAt: string }[]
}

export type CommissionCollection = {
  blocked: boolean
  canBlock: boolean
  reason: string
  orders: { orderId: string; number: string; day: number; paymentPending: boolean; outstanding: number }[]
}

export type FeeStatement = {
  id: string
  currency: string
  periodFrom: string
  periodTo: string
  dueOn: string
  createdAt: string
  remindedAt: string | null
  outstandingSnapshot: number
  outstandingNow: number
  lines: {
    orderId: string
    number: string
    openingCharge: number
    periodCharge: number
    totalCharge: number
    paidToDate: number
    due: number
    credit: number
  }[]
}

export type FeeStatementInput = {
  sellerId: string
  currency: string
  periodFrom: string
  periodTo: string
  dueOn: string
  requestKey: string
}

export type CustomerDebt = {
  orderId: string
  orderNumber: string
  buyerName: string
  sellerName: string
  currency: string
  overdueAmount: number
  overdueDays: number
  escalated: boolean
  cancellationSettlementPending: boolean
}

export type OperationsSeller = { id: string; name: string }

export type MarketplaceOrder = {
  workflowStatus?: string | null
  commissionOutstanding?: number
  shipmentCancellationNeedsSupport?: boolean
  id: string
  number: string
  sellerId: string
  buyerId: string
  sellerName: string
  buyerName: string
  currency: string
  orderAmount: number
  state: string
  onHold: boolean
  createdAt: string
  completedAt: string | null
}

export type MarketplaceOrderPage = { items: MarketplaceOrder[]; page: number; totalCount: number; totalPages: number }

export type MarketplaceOrderDetail = {
  order: MarketplaceOrder
  lines: SalesFlow['lines']
  documents: { id: string; number: string; kind: string; state: string; amount: number; externalReference: string }[]
  events: { action: string; message: string; createdAt: string }[]
  invoiced: number
  credited: number
  confirmedPaid: number
  outstanding: number
  hasOpenCase: boolean
  shipmentCancellationSupport?: ShipmentCancellationSupport | null
  terms?: MarketplaceOrderTerms | null
  linePrices?: { lineId: string; unitPrice: number; taxRate: number; total: number }[]
}

export type MarketplaceOrderTerms = {
  deliveryOn: string | null
  destination: string
  deliveryMethod: string
  incoterm: string
  incotermPlace: string
  paymentTerms: string
  notes: string
  net: number
  tax: number
  fee: number
  documentDiscount: number
}

export type MarketplaceOrderFilters = { number: string; seller: string; buyer: string; state?: string; page: number }

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

const marketplace = (admin: boolean) => (admin ? '/api/v1/admin/marketplace' : '/api/v1/marketplace')
const operations = '/api/v1/marketplace/operations'
const notices = `${operations}/notices`

export const marketplaceApi = {
  // Commission policies and per-order commission
  orderCommission: (orderId: string, admin: boolean, signal?: AbortSignal) =>
    request<OrderCommission>(`${marketplace(admin)}/orders/${orderId}/commission`, { signal }),
  commissionPolicies: (sellerId: string, admin: boolean, signal?: AbortSignal) =>
    request<CommissionPolicy[]>(
      admin
        ? `${marketplace(true)}/sellers/${sellerId}/commission-policies`
        : `${marketplace(false)}/commission-policies`,
      { signal },
    ),
  acceptCommissionPolicy: (policyId: string, admin: boolean) =>
    request(`${marketplace(admin)}/commission-policies/${policyId}/accept`, { method: 'POST', body: {} }),
  proposeCommissionPolicy: (admin: boolean, body: { sellerId: string; rate: number; terms: string }) =>
    request(`${marketplace(admin)}/commission-policies`, { method: 'POST', body }),
  applyCommissionPolicy: (orderId: string, admin: boolean, requestKey: string) =>
    request(`${marketplace(admin)}/orders/${orderId}/commission-policy`, { method: 'POST', body: { requestKey } }),

  // Commission collection (seller restriction while commission is overdue)
  commissionCollection: (sellerId: string, signal?: AbortSignal) =>
    request<CommissionCollection>(`/api/v1/marketplace/commission-collection/sellers/${sellerId}`, { signal }),
  setCommissionRestriction: (sellerId: string, blocked: boolean, reason: string) =>
    request<CommissionCollection>(`/api/v1/marketplace/commission-collection/sellers/${sellerId}/restriction`, {
      method: 'PUT',
      body: { blocked, reason },
    }),

  // Operations: sellers, fee statements, customer debts
  operationsSellers: (search: string, signal?: AbortSignal) =>
    request<OperationsSeller[]>(`${operations}/sellers?${new URLSearchParams({ search })}`, { signal }),
  feeStatements: (sellerId: string, signal?: AbortSignal) =>
    request<FeeStatement[]>(`${operations}/statements/${sellerId}`, { signal }),
  createFeeStatement: (body: FeeStatementInput) => request(`${operations}/statements`, { method: 'POST', body }),
  remindFeeStatement: (statementId: string) =>
    request(`${operations}/statements/${statementId}/remind`, { method: 'POST', body: {} }),
  customerDebts: (signal?: AbortSignal) => request<CustomerDebt[]>(`${operations}/customer-debts`, { signal }),

  // Notifications
  notices: (signal?: AbortSignal) => request<MarketplaceNotice[]>(notices, { signal }),
  markNoticeRead: (noticeId: string, signal?: AbortSignal) =>
    request<MarketplaceNotice[]>(`${notices}/${noticeId}/read`, { method: 'POST', signal }),
  markAllNoticesRead: () => request<MarketplaceNotice[]>(`${notices}/read-all`, { method: 'POST' }),
  deleteNotice: (noticeId: string) => request<MarketplaceNotice[]>(`${notices}/${noticeId}`, { method: 'DELETE' }),

  // Admin order oversight
  orders: ({ state, page, ...columns }: MarketplaceOrderFilters, signal?: AbortSignal) =>
    request<MarketplaceOrderPage>(
      `${marketplace(true)}/orders?${new URLSearchParams({ ...columns, ...(state ? { state } : {}), page: String(page) })}`,
      { signal },
    ),
  orderRegisterPage: (page: number, signal?: AbortSignal) =>
    request<MarketplaceOrderPage>(`${marketplace(true)}/orders?page=${page}`, { signal }),
  order: (orderId: string, signal?: AbortSignal) =>
    request<MarketplaceOrderDetail>(`${marketplace(true)}/orders/${orderId}`, { signal }),
  replyToShipmentCancellation: (orderId: string, supportId: string, message: string, requestKey: string) =>
    request<ShipmentCancellationSupport>(`${marketplace(true)}/orders/${orderId}/shipment-cancellation-support/reply`, {
      method: 'POST',
      body: { supportId, message, requestKey },
    }),
}
