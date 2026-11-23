import { ApiError, request } from '../../../shared/api/client'

export type BankAccount = { id: string; bankName: string; maskedAccount: string; accountHolder: string; status: string; isDefault: boolean; verifiedAt: string }
export type BankPayment = { id: string; orderId: string; installmentKey: string; paymentCode: string; transferMemo?: string; expectedAmount: number; paidAmount: number; remainingAmount: number; status: string; bankName: string; accountNumber: string; accountHolder: string; qrImageUrl: string | null; expiresAt: string }
export type PaymentContext = { enabled: boolean; hasActiveAccount: boolean; requests: BankPayment[] }
export const bankingApi = {
  accounts: (signal?: AbortSignal) => request<{ enabled: boolean; accounts: BankAccount[] }>('/api/v1/banking/accounts', { signal }),
  sync: () => request<BankAccount[]>('/api/v1/banking/accounts/sync', { method: 'POST' }),
  link: (unlink?: string) => request<{ hostedLinkUrl: string; expiresAt: string }>(unlink ? `/api/v1/banking/accounts/${unlink}/unlink` : '/api/v1/banking/accounts/link', { method: 'POST' }),
  setDefault: (id: string) => request<BankAccount[]>(`/api/v1/banking/accounts/${id}/default`, { method: 'POST' }),
  payments: (id: string, signal?: AbortSignal) => request<PaymentContext>(`/api/v1/banking/orders/${id}/payments`, { signal }),
  createPayment: (id: string, installmentKey: string, signal?: AbortSignal) => request<BankPayment>(`/api/v1/banking/orders/${id}/payments`, { method: 'POST', body: { installmentKey }, signal }),
}
export function bankingError(error: unknown, vi: boolean) {
  const code = error instanceof ApiError ? error.code : ''
  if (code === 'BANK_VERIFICATION_REQUIRED') return vi ? 'Hoàn tất xác minh hồ sơ L1 trước khi liên kết ngân hàng.' : 'Complete L1 profile verification before linking a bank account.'
  if (code === 'BANK_ACCOUNT_UNAVAILABLE') return vi ? 'Tài khoản nhận chưa sẵn sàng. Người bán cần kiểm tra liên kết ngân hàng.' : 'The receiving account is unavailable. The seller needs to check their bank connection.'
  if (code === 'BANK_PAYMENT_UNAVAILABLE' || code === 'PAYMENT_NOT_DUE') return vi ? 'Khoản thanh toán đã thay đổi hoặc đang chờ đối soát. Vui lòng kiểm tra lịch thanh toán.' : 'This installment changed or has a pending payment. Please check the payment schedule.'
  if (code === 'BANK_AUTOMATION_DISABLED') return vi ? 'Thanh toán tự động chưa được bật.' : 'Automatic payments are not enabled yet.'
  return vi ? 'Chưa kết nối được dịch vụ ngân hàng. Vui lòng thử lại sau.' : 'The banking service is unavailable. Please try again later.'
}
