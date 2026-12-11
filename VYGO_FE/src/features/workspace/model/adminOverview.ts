import { marketplaceApi } from '../../trade/api/marketplaceApi'
import type { MarketplaceOrder as Order } from '../../trade/api/marketplaceApi'
import { marketplaceOrderStatus } from '../../trade/model/marketplaceOrderStatus'

/** Every page of the order register, loaded four pages at a time and de-duplicated by id. */
export async function loadOrders(signal: AbortSignal) {
  const first = await marketplaceApi.orderRegisterPage(1, signal)
  const items = [...first.items]
  // The register API uses fixed page sizes. Include every page in dashboard totals.
  for (let page = 2; page <= first.totalPages; page += 4) {
    const pages = await Promise.all(
      Array.from({ length: Math.min(4, first.totalPages - page + 1) }, (_, i) =>
        marketplaceApi.orderRegisterPage(page + i, signal),
      ),
    )
    pages.forEach((result) => items.push(...result.items))
  }
  return [...new Map(items.map((order) => [order.id, order])).values()]
}

/** Dashboard status group: 0 completed, 1 in process, 2 on hold, 3 cancelled or declined. */
export function orderGroup(order: Order) {
  const status = marketplaceOrderStatus(order)
  if (status === 'TransactionCompleted') return 0
  if (status === 'OnHold') return 2
  if (status === 'Cancelled' || status === 'Declined') return 3
  return 1
}

export type ActivityPoint = { date: Date; created: number; completed: number }

/** Orders created and completed on each of the `days` local days ending with `today`. */
export function activityPoints(orders: Order[] | null, today: Date, days: number): ActivityPoint[] {
  return Array.from({ length: days }, (_, index) => {
    const start = new Date(today)
    start.setDate(start.getDate() - days + index + 1)
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    const inDay = (date: string | null) => date !== null && new Date(date) >= start && new Date(date) < end
    return {
      date: start,
      created: orders?.filter((order) => inDay(order.createdAt)).length ?? 0,
      completed: orders?.filter((order) => inDay(order.completedAt)).length ?? 0,
    }
  })
}

/** Donut segments as percentages of `total`, each starting where the previous one ends. */
export function donutSegments(groups: number[], total: number, colors: string[]) {
  const segments: { color: string; start: number; length: number }[] = []
  let angle = 0
  groups.forEach((count, index) => {
    const length = total ? (count / total) * 100 : 0
    segments.push({ color: colors[index], start: angle, length })
    angle += length
  })
  return segments
}
