import type { SalesDoc } from '../api/salesTypes'
import type { DeliveryMode, PaymentScheduleTerms } from '../api/salesOrderTypes'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate.ts'

export function shipmentDateLabel(date: string, vi: boolean) {
  return formatCalendarDate(date, vi ? 'vi' : 'en')
}

export function shipmentResponseDeadlineLabel(date: string, vi: boolean) {
  return new Date(date).toLocaleString(vi ? 'vi-VN' : 'en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
}

export function shipmentToday(terms?: PaymentScheduleTerms | null, now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: terms?.timeZoneId ?? 'Asia/Ho_Chi_Minh' }).format(now)
}

export function quotationDeliveryDescription(
  mode: DeliveryMode | null | undefined,
  days: number | null | undefined,
  date: string | null | undefined,
  vi: boolean,
) {
  if (mode === 'ProcessingTime')
    return vi ? `${days} ngày kể từ khi xác nhận đơn` : `${days} days from order confirmation`
  if (mode === 'EstimatedDate' && date) return shipmentDateLabel(date, vi)
  return vi ? 'Thỏa thuận khi đặt hàng' : 'Agree when ordering'
}

export function orderConfirmationDeliveryDate(doc: SalesDoc) {
  return doc.state === 'AwaitingSeller' && doc.deliveryMode
    ? doc.requestedDeliveryOn
    : (doc.proposedDeliveryOn ?? doc.shipByOn)
}

export function deliveryAfterDays(today: string, days: number) {
  const date = new Date(`${today}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function suggestShipByOn(
  terms: PaymentScheduleTerms | null | undefined,
  installments?: { requiredBeforeDelivery: boolean; dueOn: string | null }[],
  today = shipmentToday(terms),
) {
  if (!terms) return null
  const date = (value: string) => new Date(`${value}T00:00:00Z`)
  const dates = installments
    ? installments.filter((row) => row.requiredBeforeDelivery).map((row) => row.dueOn)
    : terms.lines
        .filter((line) => line.requiredBeforeDelivery)
        .map((line) => {
          if (line.trigger === 'FixedDate') return line.dueOn
          const due = date(today)
          due.setUTCDate(due.getUTCDate() + line.days)
          return due.toISOString().slice(0, 10)
        })
  const suggested = date(dates.reduce<string>((latest, due) => (due && due > latest ? due : latest), today))
  let remaining = 2
  while (remaining > 0) {
    suggested.setUTCDate(suggested.getUTCDate() + 1)
    const weekday = suggested.getUTCDay()
    if (weekday !== 0 && weekday !== 6) remaining--
  }
  return suggested.toISOString().slice(0, 10)
}
