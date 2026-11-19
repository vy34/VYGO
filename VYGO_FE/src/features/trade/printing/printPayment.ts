import type { SalesDoc } from '../api/salesApi'
import { paymentStatusLabel } from '../model/paymentStatus'
import { commercialPrintStyles } from './commercialPrintStyles'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'

/** A payment declaration is distinct from the seller's confirmation of funds. */
export function paymentPrintHtml(doc: SalesDoc, vi: boolean) {
  const t = (vn: string, en: string) => vi ? vn : en
  const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!))
  const money = (value: number) => esc(new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: doc.currency }).format(value))
  const date = (value: string | null | undefined) => {
    if (!value) return ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatCalendarDate(value, vi ? 'vi' : 'en')
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString(vi ? 'vi-VN' : 'en-GB')
  }
  const created = new Date(doc.createdAt)
  const documentDate = Number.isNaN(created.getTime()) ? '' : vi ? `Ngày ${String(created.getDate()).padStart(2, '0')} tháng ${String(created.getMonth() + 1).padStart(2, '0')} năm ${created.getFullYear()}` : date(doc.createdAt)
  const draft = ['Draft', 'PendingApproval', 'Approved'].includes(doc.state)
  const status = paymentStatusLabel(doc.state, vi)
  const field = (label: string, value: unknown) => value === null || value === undefined || value === '' ? '' : `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`
  return `<!doctype html><html lang="${vi ? 'vi' : 'en'}"><head><meta charset="utf-8"><title>${t('Phiếu ghi nhận thanh toán', 'Payment record')} ${esc(doc.number)}</title><style>${commercialPrintStyles}
    .payment-company { margin-bottom: 18px; }
    .payment-address { margin-top: 4px; font-size: 11pt; white-space: pre-wrap; }
    .payment-header { margin-bottom: 20px; }
    .payment-header h1, .payment-draft { text-align: center; }
    .payment-date-row { display: grid; grid-template-columns: 1fr 1fr 1fr; align-items: baseline; gap: 8px; font-size: 11pt; }
    .payment-date { grid-column: 2; text-align: center; white-space: nowrap; }
    .payment-reference { text-align: right; overflow-wrap: anywhere; }
    .payment-parties, .payment-information { grid-template-columns: 145px minmax(0, 1fr); gap: 8px 12px; }
    .payment-amount { margin: 22px 0; padding: 14px 0; border-block: 1px solid #555; display: flex; justify-content: space-between; align-items: baseline; gap: 20px; break-inside: avoid; }
    .payment-amount strong { font-size: 16pt; text-align: right; font-variant-numeric: tabular-nums; }
    .payment-status { margin: 0 0 20px; }
    .payment-allocations { margin-top: 16px; }
  </style></head><body><main class="sheet">
    <header class="payment-header"><div class="payment-company"><div class="company">${esc(doc.sellerName)}</div>${doc.sellerAddress?.trim() ? `<div class="payment-address">${esc(doc.sellerAddress)}</div>` : ''}</div>
      <h1>${t('PHIẾU GHI NHẬN THANH TOÁN', 'PAYMENT RECORD')}</h1><div class="payment-date-row"><div class="payment-date">${esc(documentDate)}</div><div class="payment-reference">${t('Số phiếu', 'Record no.')}: ${esc(doc.number)}</div></div>
      ${draft ? `<div class="payment-draft"><span class="draft">${t('CHƯA XÁC NHẬN NHẬN TIỀN', 'RECEIPT OF FUNDS NOT CONFIRMED')}</span></div>` : ''}
    </header>
    <dl class="details payment-parties">${field(t('Bên trả tiền', 'Payer'), doc.buyerName)}${field(t('Bên nhận tiền', 'Payee'), doc.sellerName)}${field(t('Tham chiếu', 'References'), doc.sources?.map(source => `${source.number} / ${source.revision}`).join(', '))}</dl>
    <div class="payment-amount"><span>${t('Số tiền khai báo', 'Declared payment')}</span><strong>${money(doc.paidAmount)}</strong></div>
    <p class="payment-status"><strong>${t('Trạng thái', 'Status')}:</strong> ${esc(status)}</p>
    <section><h2>${t('Thông tin thanh toán', 'Payment information')}</h2><dl class="details payment-information">
      ${field(t('Tiền tệ', 'Currency'), doc.currency)}${field(t('Điều kiện thanh toán', 'Payment terms'), doc.paymentTerms)}${field(t('Số tham chiếu ERP / ngân hàng', 'ERP / bank reference'), doc.externalReference)}${field(t('Đơn vị phát hành / nguồn xác nhận', 'Issuer / confirmation source'), doc.issuer)}${field(t('Phiên bản', 'Revision'), doc.revision)}
      ${doc.currency !== 'VND' && doc.exchangeRate ? field(t('Tỷ giá tham chiếu', 'Reference exchange rate'), `${doc.exchangeRate} VND / ${doc.currency}`) + field(t('Ngày tỷ giá', 'Exchange rate date'), date(doc.exchangeRateDate)) + field(t('Nguồn tỷ giá', 'Exchange rate source'), doc.exchangeRateSource) : ''}
    </dl></section>
    ${doc.allocations?.length ? `<section class="payment-allocations"><h2>${t('Phân bổ thanh toán', 'Payment allocations')}</h2><table class="items"><thead><tr><th scope="col">${t('Hóa đơn', 'Invoice')}</th><th scope="col">${t('Số tiền', 'Amount')}</th></tr></thead><tbody>${doc.allocations.map(a => `<tr><td>${esc(a.number)}</td><td class="quantity">${money(a.amount)}</td></tr>`).join('')}</tbody></table></section>` : ''}
    ${doc.files.some(file => file.shared) ? `<section><h2>${t('Minh chứng thanh toán', 'Payment proof')}</h2><ul>${doc.files.filter(file => file.shared).map(file => `<li>${esc(file.name)}</li>`).join('')}</ul></section>` : ''}
    ${doc.notes?.trim() ? `<section class="notes"><strong>${t('Ghi chú', 'Notes')}</strong><p>${esc(doc.notes)}</p></section>` : ''}
    <section class="signatures" aria-label="${t('Chữ ký', 'Signatures')}"><div><strong>${t('Người trả tiền', 'Payer')}</strong><em>${t('(Ký, ghi rõ họ tên)', '(Signature and full name)')}</em><div class="signature-space"></div><div class="signature-name">${esc(doc.buyerName)}</div></div><div><strong>${t('Người nhận tiền', 'Payee')}</strong><em>${t('(Ký, ghi rõ họ tên)', '(Signature and full name)')}</em><div class="signature-space"></div><div class="signature-name">${esc(doc.sellerName)}</div></div></section>
  </main></body></html>`
}
