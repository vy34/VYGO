import { request } from '../../../shared/api/client'

export type ProductEmailSettings = {
  enabled: boolean
  recipient: string | null
  pendingRecipient: string | null
  verificationExpiresAt: string | null
}

const recipient = '/api/v1/product-emails/recipient'

export const productEmailsApi = {
  settings: (signal?: AbortSignal) => request<ProductEmailSettings>('/api/v1/product-emails', { signal }),
  /** Sends a verification code to a new recipient address. */
  sendRecipient: (email: string, locale: string) =>
    request<ProductEmailSettings>(recipient, { method: 'POST', body: { email, locale } }),
  confirmRecipient: (code: string) =>
    request<ProductEmailSettings>(`${recipient}/confirm`, { method: 'POST', body: { code } }),
  cancelRecipient: () => request<ProductEmailSettings>(recipient, { method: 'DELETE' }),
}
