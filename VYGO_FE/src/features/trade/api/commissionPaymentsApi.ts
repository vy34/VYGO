import { request } from '../../../shared/api/client'

export type CommissionBank = { currency: string; bankName: string; accountNumber: string; accountHolder: string; version: string }
export type CommissionPayment = {
  id: string; orderId: string; orderNumber: string; sellerId: string; sellerName: string; amount: number; currency: string; reference: string
  bankName: string; accountNumber: string; accountHolder: string; transferMemo: string; state: 'Pending' | 'Confirmed' | 'Rejected'
  reviewNote: string; createdAt: string; reviewedAt: string | null; files: { id: string; name: string; contentType: string; size: number }[]
}
const path = '/api/v1/marketplace/commission-payments'
export const commissionPaymentsApi = {
  pending: (signal?: AbortSignal) => request<{ pendingCount: number; payments: CommissionPayment[] }>(`${path}/pending`, { signal }),
  bank: (currency: string, signal?: AbortSignal) => request<CommissionBank | null>(`${path}/bank/${currency}`, { signal }),
  saveBank: (currency: string, bank: Omit<CommissionBank, 'currency' | 'version'>, expectedVersion: string) => request<CommissionBank>(`${path}/bank/${currency}`, { method: 'PUT', body: { ...bank, expectedVersion } }),
  list: (orderId?: string, sellerId?: string, signal?: AbortSignal) => request<CommissionPayment[]>(`${path}?${new URLSearchParams({ ...(orderId ? { orderId } : {}), ...(sellerId ? { sellerId } : {}) })}`, { signal }),
  submit: (order: string, body: FormData) => request<CommissionPayment>(`${path}/orders/${order}`, { method: 'POST', body, signal: AbortSignal.timeout(120_000) }),
  review: (id: string, action: 'Confirm' | 'Reject', reference: string, note: string, requestKey: string) => request<CommissionPayment>(`${path}/${id}/review`, { method: 'POST', body: { action, reference, note, requestKey } }),
  proof: (payment: string, file: string) => request<Blob>(`${path}/${payment}/files/${file}`, { responseType: 'blob' }),
}
