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
  /** Activity per calendar month (UTC), oldest first; the last entry is the current month. */
  monthly: number[]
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

export type NextTrendReason = 'scheduled-demand' | 'demand-gap' | 'momentum' | 'steady-climb'

/** Forecast demand for one month: an estimate with an ~80% range, never below the needs already scheduled. */
export type ForecastMonth = { month: string; expected: number; low: number; high: number; scheduled: number }

/** A category whose demand is forecast to rise, from its own monthly demand on VYGO. */
export type NextTrend = {
  rank: number
  category: SupplierTag
  /** Forecast rise in percent, damped for small categories; used for ranking. */
  score: number
  /** Supporting signals, strongest first; each one is backed by a figure below. */
  reasons: NextTrendReason[]
  /** Category demand per calendar month (UTC), oldest first; the last entry is the current month so far. */
  monthly: number[]
  /** The current month's demand when it ends. */
  currentMonthEstimate: number
  /** Average of the forecast months against the current month estimate; null when the estimate is zero. */
  forecastGrowthPercent: number | null
  /** The coming months, nearest first. */
  forecast: ForecastMonth[]
  currentDemand: number
  previousDemand: number
  growthPercent: number | null
  upcomingNeeds: number
  nextNeededOn: string | null
  openRequests: number
  listings: number
  /** The most active trending product in the category, if one is ranked. */
  topProduct: Product | null
  /** breakout: appeared or tripled from a small base; rising: up 15%+ in 30 days; steady: forecast up, 30 days level. */
  stage: TrendStage
  /** Last three months (current estimated) against the three before; null when those had none. */
  quarterGrowthPercent: number | null
  sellers: number
  /** Demand per seller: low means few sellers for the buyers. */
  competition: Competition
}

export type TrendStage = 'breakout' | 'rising' | 'steady'
export type Competition = 'low' | 'medium' | 'high'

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
  nextTrends: NextTrend[]
}

export const marketTrendsApi = {
  get: (signal?: AbortSignal) => request<MarketTrends>('/api/v1/market-trends', { auth: false, signal }),
}
