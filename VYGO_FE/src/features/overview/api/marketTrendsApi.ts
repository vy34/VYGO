import { request } from '../../../shared/api/client'
import type { Product } from '../../catalog/api/catalogApi'
import type { SupplierTag } from '../../suppliers/api/suppliersApi'

export type TrendOutlook = 'rising' | 'steady' | 'cooling'

export type TrendingProduct = {
  rank: number
  product: Product
  /** activity: ranked by orders and RFQs; new: a fresh listing that fills the list. */
  signal: 'activity' | 'new'
  orders: number
  rfqs: number
  previousActivity: number
  currentActivity: number
  /** null when there was no activity in the previous window. */
  growthPercent: number | null
  weekly: number[]
}

export type CategoryTrend = {
  category: SupplierTag
  currentDemand: number
  previousDemand: number
  growthPercent: number | null
  upcomingNeeds: number
  nextNeededOn: string | null
  outlook: TrendOutlook
  /** Confirmed orders in the window. */
  orders: number
  /** Open sourcing requests: buyers searching now. */
  openRequests: number
  /** Published products: supply available now. */
  listings: number
}

export type UpcomingDemandMonth = { month: string; needs: number; topCategory: SupplierTag | null }

export type MarketTrends = {
  generatedAt: string
  windowDays: number
  summary: {
    publishedProducts: number
    publishedSuppliers: number
    confirmedOrders: number
    previousConfirmedOrders: number
    rfqs: number
    previousRfqs: number
    openSourcingRequests: number
  }
  products: TrendingProduct[]
  /** Newest published products. */
  newListings: Product[]
  categories: CategoryTrend[]
  upcoming: UpcomingDemandMonth[]
}

export const marketTrendsApi = {
  get: (signal?: AbortSignal) => request<MarketTrends>('/api/v1/market-trends', { auth: false, signal }),
}
