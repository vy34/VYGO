import type { SalesDoc } from '../api/salesTypes'
import { paymentTriggerLabel } from '../model/paymentSchedule'

export function paymentSchedulePrintHtml(doc: SalesDoc, vi: boolean) {
  const terms = doc.paymentScheduleTerms
  if (!terms) return ''
  const esc = (value: unknown) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
    )
  const money = (value: number) =>
    esc(new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: doc.currency }).format(value))
  const date = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(vi ? 'vi-VN' : 'en-GB')
  const round = (amount: number) => Number(amount.toFixed(doc.currency === 'VND' ? 0 : 2))
  const assigned = terms.lines.reduce(
    (sum, line) =>
      sum +
      (line.amountType === 'Fixed'
        ? line.value
        : line.amountType === 'Percentage'
          ? round((doc.total * line.value) / 100)
          : 0),
    0,
  )
  const rows = terms.lines
    .map(
      (line) =>
        `<tr><td>${esc(line.label)}</td><td>${money(line.amountType === 'Balance' ? doc.total - assigned : line.amountType === 'Fixed' ? line.value : round((doc.total * line.value) / 100))}</td><td>${esc(paymentTriggerLabel(line.trigger, vi))} ${line.trigger === 'FixedDate' ? esc(line.dueOn ? date(line.dueOn) : '') : `+ ${line.days} ${vi ? 'ngày' : 'days'}`}${line.requiredBeforeDelivery ? `<br>${vi ? 'Phải nhận đủ trước giao' : 'Required before delivery'}` : ''}</td></tr>`,
    )
    .join('')
  return `<section><h2>${vi ? 'Lịch thanh toán đã thỏa thuận' : 'Agreed payment schedule'}</h2><p>${vi ? 'Ngày lịch, cuối ngày theo múi giờ' : 'Calendar days, end of day in'} ${esc(terms.timeZoneId)}</p><table><thead><tr><th>${vi ? 'Đợt' : 'Installment'}</th><th>${vi ? 'Số tiền' : 'Amount'}</th><th>${vi ? 'Điều kiện đến hạn' : 'Due condition'}</th></tr></thead><tbody>${rows}</tbody></table></section>`
}
