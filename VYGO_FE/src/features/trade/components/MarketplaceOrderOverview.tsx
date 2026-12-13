import { useState } from 'react'
import type { MarketplaceOrderDetail } from '../api/marketplaceApi'
import { actionLabel } from '../model/salesLabels'

type Props = { detail: MarketplaceOrderDetail; vi: boolean; locale: string }

const percent = (part: number, whole: number) => (whole > 0 ? Math.min(100, Math.max(0, (part / whole) * 100)) : 0)

export function orderProgress({ lines, linePrices, order, confirmedPaid }: MarketplaceOrderDetail) {
  const prices = new Map(linePrices?.map((price) => [price.lineId, price.unitPrice]))
  // Weight by value when prices are known, so lines in different units compare fairly.
  const weight = (lineId: string) => prices.get(lineId) || 1
  let due = 0
  let shipped = 0
  let received = 0
  for (const line of lines) {
    const w = weight(line.lineId)
    const open = Math.max(0, line.ordered - line.closed)
    due += open * w
    shipped += Math.min(line.shipped, open) * w
    received += Math.min(line.received, open) * w
  }
  return {
    shipped: percent(shipped, due),
    received: percent(received, due),
    paid: order.orderAmount > 0 ? percent(confirmedPaid, order.orderAmount) : confirmedPaid > 0 ? 100 : 0,
    items: lines.length,
  }
}

export default function MarketplaceOrderOverview({ detail, vi, locale }: Props) {
  const { order } = detail
  const progress = orderProgress(detail)
  const money = (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: order.currency }).format(n)
  const date = (value: string | null) => (value ? new Date(value).toLocaleDateString(locale) : '')
  const pct = (n: number) => `${Math.round(n)}%`
  const stopped = ['Cancelled', 'Declined'].includes(order.state)
  const steps: { label: string; value: number; note: string }[] = [
    { label: vi ? 'Đặt hàng' : 'Ordered', value: 100, note: date(order.createdAt) },
    { label: vi ? 'Giao hàng' : 'Shipped', value: progress.shipped, note: pct(progress.shipped) },
    { label: vi ? 'Nhận hàng' : 'Received', value: progress.received, note: pct(progress.received) },
    { label: vi ? 'Thanh toán' : 'Paid', value: progress.paid, note: pct(progress.paid) },
    {
      label: vi ? 'Hoàn thành' : 'Completed',
      value: order.completedAt ? 100 : 0,
      note: order.completedAt ? date(order.completedAt) : '',
    },
  ]
  const current = steps.findIndex((step) => step.value < 100)

  return (
    <section className="marketplace-order-overview" aria-label={vi ? 'Tổng quan đơn hàng' : 'Order overview'}>
      <ol className="marketplace-order-steps" data-stopped={stopped || undefined}>
        {steps.map((step, index) => (
          <li
            key={step.label}
            data-state={step.value >= 100 ? 'done' : index === current && !stopped ? 'current' : 'pending'}
          >
            <span className="marketplace-order-step-dot" aria-hidden="true">
              {step.value >= 100 ? '✓' : index + 1}
            </span>
            <strong>{step.label}</strong>
            {step.note && <small>{step.note}</small>}
          </li>
        ))}
      </ol>
      <div className="marketplace-order-kpis">
        <div>
          <span>{vi ? 'Giá trị đơn' : 'Order value'}</span>
          <strong>{money(order.orderAmount)}</strong>
          <small>
            {progress.items} {vi ? 'mặt hàng' : progress.items === 1 ? 'item' : 'items'}
          </small>
        </div>
        <div>
          <span>{vi ? 'Đã thanh toán' : 'Paid'}</span>
          <strong>{money(detail.confirmedPaid)}</strong>
          <meter min={0} max={100} value={progress.paid} aria-label={pct(progress.paid)} />
          <small>
            {detail.outstanding > 0
              ? `${vi ? 'Còn phải trả' : 'Outstanding'} ${money(detail.outstanding)}`
              : vi
                ? 'Đã thanh toán đủ'
                : 'Fully paid'}
          </small>
        </div>
        <div>
          <span>{vi ? 'Giao / nhận hàng' : 'Delivery'}</span>
          <strong>
            {pct(progress.shipped)} / {pct(progress.received)}
          </strong>
          <meter min={0} max={100} value={progress.received} aria-label={pct(progress.received)} />
          <small>{vi ? 'Đã giao / đã nhận theo giá trị' : 'Shipped / received by value'}</small>
        </div>
        {(detail.invoiced !== 0 || detail.credited !== 0) && (
          <div>
            <span>{vi ? 'Hóa đơn' : 'Invoiced'}</span>
            <strong>{money(detail.invoiced)}</strong>
            {detail.credited !== 0 && (
              <small>
                {vi ? 'Điều chỉnh giảm' : 'Credits'} {money(detail.credited)}
              </small>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

export function MarketplaceOrderHistory({ detail, vi, locale }: Props) {
  const [expanded, setExpanded] = useState(false)
  const events = [...detail.events].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  if (!events.length) return null
  const shown = expanded ? events : events.slice(0, 8)
  const readable = (message: string) => (message && !/^[[{]/.test(message.trim()) ? message : '')
  return (
    <section className="sales-tab-content marketplace-order-history">
      <h3>{vi ? 'Lịch sử đơn hàng' : 'Order history'}</h3>
      <ol>
        {shown.map((event, index) => (
          <li key={`${event.createdAt}-${index}`}>
            <time dateTime={event.createdAt}>
              {new Date(event.createdAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}
            </time>
            <div>
              <strong>{actionLabel(event.action, vi, 'Order')}</strong>
              {readable(event.message) && <p>{readable(event.message)}</p>}
            </div>
          </li>
        ))}
      </ol>
      {events.length > 8 && (
        <button type="button" className="marketplace-order-history-more" onClick={() => setExpanded((x) => !x)}>
          {expanded
            ? vi
              ? 'Thu gọn'
              : 'Show less'
            : `${vi ? 'Xem tất cả' : 'Show all'} (${events.length})`}
        </button>
      )}
    </section>
  )
}
