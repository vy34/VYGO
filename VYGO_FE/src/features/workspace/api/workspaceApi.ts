import { getJson, request } from '../../../shared/api/client'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type OrderActivity = {
  months: { month: string; count: number }[]
  statuses: { status: string; count: number }[]
  total: number
}

export type PaymentAttentionStatus = 'Overdue' | 'Today' | 'Upcoming' | 'Pending'

export type PaymentAttentionRow = {
  orderId: string
  orderNumber: string
  partnerName: string
  currency: string
  installmentKey: string
  label: string
  dueOn: string | null
  overdueDays: number
  status: PaymentAttentionStatus
  amount: number
}

type ShipmentAttentionRow = {
  orderId: string
  orderNumber: string
  partnerName: string
  dueOn: string
  status: Exclude<PaymentAttentionStatus, 'Pending'>
}

export type WorkAttention = {
  payments: PaymentAttentionRow[]
  shipments: ShipmentAttentionRow[]
}

export type RevenueSnapshot = {
  currencies: {
    currency: string
    received: number
    charged: number
    outstanding: number
    sellerCredit: number
    pendingConfirmation: number
  }[]
  receipts: { currency: string; amount: number; createdAt: string }[]
}

export type BusinessProfile = {
  companyName: string
  taxId: string
  registrationNumber: string
  businessType: string
  country: string
  province: string
  address: string
  website: string
  contactName: string
  contactEmail: string
  phone: string
  completed: boolean
}

export type AdminBusiness = {
  id: string
  companyName: string
  taxId: string
  contactName: string
  email: string
  emailConfirmed: boolean
  createdAt: string
  isBuyer: boolean
  isSeller: boolean
  completed: boolean
  sellerProfileId: string | null
  sellerStatus: string | null
  trustLevel: number
  buyer: BusinessProfile | null
  seller: BusinessProfile | null
  suspended: boolean
  version: string
  canModerate: boolean
}

export type AdminBusinessPage = { items: AdminBusiness[]; page: number; totalCount: number; totalPages: number }

export type AdminBusinessFilters = { search: string; role: string; status: string; page: number }

export type ModerationHistory = {
  items: { id: string; actorName: string; action: string; reason: string; createdAt: string }[]
  page: number
  totalPages: number
}

export type ModerationInput = { action: 'Suspend' | 'Restore'; reason: string; expectedVersion: string }

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

const businesses = '/api/v1/admin/businesses'

export const workspaceApi = {
  /** Resolves when the current user may open the `role` workspace (lower-case); rejects with 403 otherwise. */
  checkAccess: (role: string, signal?: AbortSignal) => getJson(`/api/v1/workspaces/${role}`, signal),

  orderActivity: (workspace: 'buyer' | 'seller', months: number, signal?: AbortSignal) =>
    request<OrderActivity>(`/api/v1/sales/${workspace}-order-activity?months=${months}`, { signal }),
  workAttention: (workspace: 'buyer' | 'seller', signal?: AbortSignal) =>
    request<WorkAttention>(`/api/v1/sales/work-attention?workspace=${workspace}`, { signal }),
  revenue: (from: Date, before: Date, signal?: AbortSignal) =>
    getJson<RevenueSnapshot>(
      `/api/v1/admin/marketplace/revenue?${new URLSearchParams({ from: from.toISOString(), before: before.toISOString() })}`,
      signal,
    ),

  businesses: ({ search, role, status, page }: AdminBusinessFilters, signal?: AbortSignal) =>
    getJson<AdminBusinessPage>(
      `${businesses}?${new URLSearchParams({ search, role, status, page: String(Math.floor(page)) })}`,
      signal,
    ),
  business: (businessId: string, signal?: AbortSignal) => getJson<AdminBusiness>(`${businesses}/${businessId}`, signal),
  moderationHistory: (businessId: string, page: number, signal?: AbortSignal) =>
    getJson<ModerationHistory>(`${businesses}/${businessId}/history?page=${page}`, signal),
  moderate: (businessId: string, body: ModerationInput) =>
    request(`${businesses}/${businessId}/moderation`, { method: 'POST', body }),
}
