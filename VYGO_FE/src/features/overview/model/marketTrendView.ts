import { type Product } from '../../catalog/api/catalogApi'
import { catalogMessages, catalogUnit } from '../../catalog/i18n/catalogMessages'
import type { Locale } from '../../../shared/i18n/messages'
import type { CategoryTrend, NextTrend, TrendingProduct } from '../api/marketTrendsApi'
import type { trendMessages, ProductTab, Confidence, SupplyBalance } from '../i18n/trendMessages'

type Copy = (typeof trendMessages)['vi']

export const productPath = (product: Product) => `/products/${product.id}`

export function unitOf(product: Product, locale: Locale) {
  return catalogUnit(catalogMessages[locale], product.unit)
}

export function priceOf(product: Product, locale: Locale, copy: Copy) {
  if (product.referencePrice === null) return copy.contactPrice
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: product.currency,
    maximumFractionDigits: product.currency === 'VND' ? 0 : 2,
  }).format(product.referencePrice)
}

/** Demand (open requests + scheduled needs) against supply (listed products). */
export function balanceOf(item: CategoryTrend): SupplyBalance {
  const demand = (item.openRequests ?? 0) + item.upcomingNeeds
  const listings = item.listings ?? 0
  if (demand === 0) return listings === 0 ? 'balanced' : 'plenty'
  if (listings === 0 || demand >= listings) return 'scarce'
  return listings >= demand * 4 ? 'plenty' : 'balanced'
}

/** Labels for a monthly series ending in the UTC month of `end`. */
export function monthLabels(count: number, end: string, locale: Locale) {
  const last = new Date(end)
  const format = new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' })
  return Array.from({ length: count }, (_, index) =>
    format.format(new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() - (count - 1 - index), 1))),
  )
}

export type TrendEntry = TrendingProduct | { product: Product; signal: 'new' }

export const productTabs: ProductTab[] = ['trending', 'gainers', 'orders', 'rfqs', 'new']

export function filterProducts(products: TrendingProduct[], newListings: Product[], tab: ProductTab): TrendEntry[] {
  const active = products.filter((item) => item.signal === 'activity')
  switch (tab) {
    case 'gainers':
      return active
        .filter((item) => item.currentActivity > item.previousActivity)
        .sort(
          (a, b) =>
            (b.growthPercent ?? Infinity) - (a.growthPercent ?? Infinity) || b.currentActivity - a.currentActivity,
        )
    case 'orders':
      return active.filter((item) => item.orders > 0).sort((a, b) => b.orders - a.orders)
    case 'rfqs':
      return active.filter((item) => item.rfqs > 0).sort((a, b) => b.rfqs - a.rfqs)
    case 'new':
      return newListings.map((product) => ({ product, signal: 'new' }))
    default:
      return products
  }
}

/** How tight the forecast range is around the expected value. */
export function confidenceOf(item: NextTrend): Confidence {
  const spread =
    item.forecast.reduce((sum, month) => sum + (month.high - month.low) / Math.max(1, 2 * month.expected), 0) /
    Math.max(1, item.forecast.length)
  return spread <= 0.35 ? 'high' : spread <= 0.7 ? 'medium' : 'low'
}
