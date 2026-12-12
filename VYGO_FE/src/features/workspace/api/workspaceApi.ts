import { getJson, request } from '../../../shared/api/client'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type OrderActivity = {
  months: { month: string; count: number }[]
  statuses: { status: string; count: number }[]
  total: number
  latestPendingOrder?: { id: string; number: string; buyerName: string } | null
}

export type SellerPerformance = {
  months: number
  money: {
    currency: string
    orders: number
    ordered: number
    collected: number
    outstanding: number
    overdue: number
    dueSoon: number
  }[]
  conversion: { requests: number; quoted: number; won: number; medianResponseHours: number | null }
  topProducts: { name: string; unit: string; currency: string; quantity: number; value: number; orders: number }[]
  destinations: { destination: string; orders: number }[]
  buyers: number
  repeatBuyers: number
  products?: SellerProductPerformance[]
  unassignedProductOrders?: number
}

export type BuyerPerformance = {
  months: number
  money: {
    currency: string
    orders: number
    ordered: number
    paid: number
    outstanding: number
    overdue: number
    dueSoon: number
  }[]
  sourcing: { requests: number; quoted: number; ordered: number; medianResponseHours: number | null }
  topPurchases: { name: string; unit: string; currency: string; quantity: number; value: number; orders: number }[]
  topSuppliers: { sellerProfileId: string; name: string; orders: number }[]
  suppliers: number
  repeatSuppliers: number
}

export type SellerProductPerformance = {
  productId: string
  nameVi: string
  nameEn: string | null
  status: 'Draft' | 'Published'
  isPublic: boolean
  orders: number
  quoteRequests: number
  quantities: { unit: string; quantity: number }[]
  orderValues: { currency: string; value: number }[]
}

export type BuyerRecommendation = {
  buyerId: string
  companyName: string
  categories: { code: string; nameVi: string; nameEn: string }[]
}

export type CustomerCategory = { code: string; nameVi: string; nameEn: string }

export type CustomerStage = 'Prospect' | 'Requested' | 'Quoted' | 'Customer'

export type CustomerNextAction =
  'RespondRequest' | 'FollowUpQuote' | 'FulfillOrder' | 'Reconnect' | 'Connect' | 'ContinueChat' | 'Nurture'

export type CustomerDocument = {
  id: string
  number: string
  title: string
  state: string
  at: string
  total: number | null
  currency: string | null
  validUntil: string | null
}

export type SellerCustomerLead = {
  buyerId: string
  companyName: string
  country: string | null
  stage: CustomerStage
  nextAction: CustomerNextAction
  categories: CustomerCategory[]
  matchingProducts: string[]
  marketOrders: number
  lastMarketPurchaseAt: string | null
  openRequests: number
  totalRequests: number
  latestRequest: CustomerDocument | null
  pendingQuotes: number
  wonQuotes: number
  lostQuotes: number
  latestQuote: CustomerDocument | null
  activeOrders: number
  completedOrders: number
  completedValue: { currency: string; amount: number }[]
  lastOrderAt: string | null
  declaredDemand: {
    quantity: string
    unit: string
    frequency: string
    categories?: CustomerCategory[] | null
    requestedCategoryCodes?: string[] | null
  } | null
  conversationId: string | null
  canConnect: boolean
  lastActivityAt: string | null
}

export type SellerDemand = {
  id: string
  productName: string
  category: CustomerCategory
  quantity: number
  unit: string
  destination: string
  neededOn: string | null
  createdAt: string
  quantityFits: boolean
  proposalSent: boolean
}

export type SellerCustomerInsights = {
  hasPublishedProfile: boolean
  demandsLocked: boolean
  summary: {
    total: number
    prospects: number
    requested: number
    quoted: number
    customers: number
    repeatCustomers: number
    needAction: number
    openDemands: number
  }
  leads: SellerCustomerLead[]
  demands: SellerDemand[]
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

  potentialBuyers: (signal?: AbortSignal) =>
    getJson<BuyerRecommendation[]>('/api/v1/workspaces/seller/potential-buyers', signal),
  sellerCustomers: (signal?: AbortSignal, demandMonths = 0) =>
    getJson<SellerCustomerInsights>(
      `/api/v1/workspaces/seller/customers${demandMonths ? `?demandMonths=${demandMonths}` : ''}`,
      signal,
    ),

  orderActivity: async (workspace: 'buyer' | 'seller', months: number, signal?: AbortSignal) => {
    const activity = await getJson<OrderActivity | null>(
      `/api/v1/sales/${workspace}-order-activity?months=${months}`,
      signal,
    )
    if (!Array.isArray(activity?.months) || !Array.isArray(activity.statuses) || !Number.isFinite(activity.total)) {
      throw new Error('Invalid order activity response')
    }
    return activity
  },
  sellerPerformance: (months: number, signal?: AbortSignal) =>
    getJson<SellerPerformance>(`/api/v1/sales/seller-performance?months=${months}`, signal),
  buyerPerformance: (months: number, signal?: AbortSignal) =>
    getJson<BuyerPerformance>(`/api/v1/sales/buyer-performance?months=${months}`, signal),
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
