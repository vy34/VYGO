import { request } from '../../../shared/api/client'

export type CommissionBank = {
  currency: string
  bankName: string
  accountNumber: string
  accountHolder: string
  version: string
}
export type CommissionOrderState = 'Unpaid' | 'PartiallyPaid' | 'Pending' | 'AwaitingPolicy' | 'Settled'
export type CommissionOrder = {
  orderId: string
  orderNumber: string
  sellerId: string
  sellerName: string
  buyerName: string
  currency: string
  completedAt: string
  charge: number | null
  paid: number
  outstanding: number | null
  state: CommissionOrderState
}
export type CommissionOrderFilters = { number: string; seller: string; buyer: string; currency: string; state: string }
export type CommissionPayment = {
  id: string
  orderId: string
  orderNumber: string
  sellerId: string
  sellerName: string
  amount: number
  currency: string
  reference: string
  bankName: string
  accountNumber: string
  accountHolder: string
  transferMemo: string
  state: 'Pending' | 'Confirmed' | 'Rejected'
  paymentSource?: 'Manual' | 'SePayBankHub'
  reviewNote: string
  createdAt: string
  reviewedAt: string | null
  files: { id: string; name: string; contentType: string; size: number }[]
}
const path = '/api/v1/marketplace/commission-payments'
export const commissionPaymentsApi = {
  orders: (page: number, filters: CommissionOrderFilters, signal?: AbortSignal) =>
    request<{ items: CommissionOrder[]; page: number; totalPages: number; totalCount: number }>(
      `${path}/orders?${new URLSearchParams({ ...filters, page: String(page) })}`,
      { signal },
    ),
  pending: (signal?: AbortSignal) =>
    request<{ pendingCount: number; payments: CommissionPayment[] }>(`${path}/pending`, { signal }),
  bank: (currency: string, signal?: AbortSignal) =>
    request<CommissionBank | null>(`${path}/bank/${currency}`, { signal }),
  useLinkedBank: (expectedVersion: string) =>
    request<CommissionBank>('/api/v1/banking/platform/commission-account', {
      method: 'POST',
      body: { expectedVersion },
    }),
  saveBank: (currency: string, bank: Omit<CommissionBank, 'currency' | 'version'>, expectedVersion: string) =>
    request<CommissionBank>(`${path}/bank/${currency}`, { method: 'PUT', body: { ...bank, expectedVersion } }),
  list: (orderId?: string, sellerId?: string, signal?: AbortSignal) =>
    request<CommissionPayment[]>(
      `${path}?${new URLSearchParams({ ...(orderId ? { orderId } : {}), ...(sellerId ? { sellerId } : {}) })}`,
      { signal },
    ),
  submit: (order: string, body: FormData) =>
    request<CommissionPayment>(`${path}/orders/${order}`, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(120_000),
    }),
  review: (id: string, action: 'Confirm' | 'Reject', reference: string, note: string, requestKey: string) =>
    request<CommissionPayment>(`${path}/${id}/review`, {
      method: 'POST',
      body: { action, reference, note, requestKey },
    }),
  proof: (payment: string, file: string) => request<Blob>(`${path}/${payment}/files/${file}`, { responseType: 'blob' }),
}
