import type { SalesDoc } from './salesApi'
import { commercialPrintStyles } from './commercialPrintStyles'
import { formatCalendarDate } from '../../shared/i18n/calendarDate'

/** Only partner-visible fields belong in the printed quotation. */
export function quotationPrintHtml(value: SalesDoc, vi: boolean) {
  const t = (vietnamese: string, english: string) => vi ? vietnamese : english
  const esc = (input: unknown) => String(input ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
  const money = (input: number) => esc(new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: value.currency }).format(input))
  const quantity = (input: number) => esc(new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { maximumFractionDigits: 6 }).format(input))
  const date = (input: string | null | undefined, withTime = false) => {
    if (!input) return ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return formatCalendarDate(input, 'vi')
    const parsed = new Date(input)
    if (Number.isNaN(parsed.getTime())) return ''
    return parsed.toLocaleDateString('en-GB') + (withTime ? ` ${parsed.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}` : '')
  }
  const field = (label: string, content: unknown, full = true) => `<div class="term${full ? ' full' : ''}"><dt>${esc(label)}</dt><dd>${esc(content)}</dd></div>`
  const taxTreatment = (line: SalesDoc['lines'][number]) => {
    const label = line.taxTreatment === 'Rate' ? `${quantity(line.taxRate)}%` : esc(({ Exempt: t('Không chịu thuế', 'Exempt'), NotDeclared: t('Không kê khai', 'Not declared') } as Record<string, string>)[line.taxTreatment] ?? line.taxTreatment)
    return `${line.taxCode ? `${esc(line.taxCode)} · ` : ''}${label}`
  }
  const rows = value.lines.map((line, index) => `<tr><td class="center">${index + 1}</td><td><strong>${esc(line.name)}</strong>${line.specifications ? `<div class="specifications">${esc(line.specifications)}</div>` : ''}</td><td class="center">${esc(line.unit)}</td><td class="quantity">${quantity(line.quantity)}</td><td class="quantity">${money(line.unitPrice)}</td><td class="quantity">${money(line.discount)}</td><td class="center">${taxTreatment(line)}</td><td class="quantity">${money(line.tax)}</td><td class="quantity">${money(line.total)}</td></tr>`).join('')
  const created = new Date(value.createdAt)
  const documentDate = Number.isNaN(created.getTime()) ? '' : vi ? `Ngày ${String(created.getDate()).padStart(2, '0')} tháng ${String(created.getMonth() + 1).padStart(2, '0')} năm ${created.getFullYear()}` : date(value.createdAt)
  const draft = ['Draft', 'PendingApproval', 'Approved'].includes(value.state)
  const goods = value.lines.reduce((sum, line) => sum + line.net + line.discount, 0)
  const discount = value.lines.reduce((sum, line) => sum + line.discount, 0)
  const tax = value.total - value.lines.reduce((sum, line) => sum + line.net, 0) - value.fee
  return `<!doctype html><html lang="${vi ? 'vi' : 'en'}"><head><meta charset="utf-8"><title>${t('Giấy báo giá', 'Quotation')} ${esc(value.number)} / ${esc(value.revision)}</title><style>${commercialPrintStyles}
    .quotation-header { margin-bottom: 14px; }
    .quotation-company { margin-bottom: 18px; }
    .quotation-address { margin-top: 4px; font-size: 11pt; font-weight: normal; white-space: pre-wrap; overflow-wrap: anywhere; }
    .quotation-header h1 { text-align: center; }
    .quotation-date-row { display: grid; grid-template-columns: 1fr 1fr 1fr; align-items: baseline; gap: 8px; }
    .quotation-date { grid-column: 2; text-align: center; font-size: 11pt; white-space: nowrap; }
    .quotation-reference { text-align: right; overflow-wrap: anywhere; }
    .quotation-draft { text-align: center; }
    .quotation-parties { grid-template-columns: 145px minmax(0, 1fr); gap: 2px 10px; }
    .quotation-parties dd { min-height: 1.35em; }
    .quotation-items { font-size: 9pt; }
    .quotation-items th, .quotation-items td { padding: 6px 4px; }
    .specifications { margin-top: 4px; font-weight: normal; }
    .totals { width: 65%; margin: 0 0 18px auto; border-collapse: collapse; font-size: 11pt; break-inside: avoid; }
    .totals th, .totals td { padding: 4px 0 4px 12px; text-align: right; font-weight: normal; }
    .totals td { font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
    .totals .grand-total > * { border-top: 1px solid #555; padding-top: 8px; font-size: 13pt; font-weight: bold; }
  </style></head><body><main class="sheet">
    <header class="quotation-header"><div class="quotation-company"><div class="company">${esc(value.sellerName)}</div>${value.sellerAddress?.trim() ? `<div class="quotation-address">${esc(value.sellerAddress)}</div>` : ''}</div><h1>${t('GIẤY BÁO GIÁ', 'QUOTATION')}</h1><div class="quotation-date-row"><div class="quotation-date">${esc(documentDate)}</div><div class="quotation-reference">${t('Số phiếu', 'Quotation no.')}: ${esc(value.number)}</div></div>${draft ? `<div class="quotation-draft"><div class="draft">${t('BẢN DỰ THẢO / CHƯA PHÁT HÀNH CHÍNH THỨC', 'DRAFT / NOT ISSUED')}</div></div>` : ''}</header>
    <dl class="details quotation-parties"><dt>${t('Đơn vị', 'Company')}</dt><dd>${esc(value.buyerName)}</dd><dt>${t('Nơi giao', 'Delivery location')}</dt><dd>${esc(value.destination)}</dd></dl>
    <table class="items quotation-items"><colgroup><col style="width:5%"><col style="width:22%"><col style="width:6%"><col style="width:8%"><col style="width:12%"><col style="width:11%"><col style="width:10%"><col style="width:12%"><col style="width:14%"></colgroup><thead><tr>${[t('STT', 'No.'), t('Hàng hóa / Quy cách', 'Item / Specifications'), t('ĐVT', 'Unit'), t('Số lượng', 'Quantity'), t('Đơn giá', 'Unit price'), t('Chiết khấu', 'Discount'), t('Thuế suất', 'Tax treatment'), t('Tiền thuế', 'Tax amount'), t('Thành tiền', 'Amount')].map(label => `<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${rows}<tr class="summary"><td colspan="9">${t('Số mặt hàng báo giá', 'Number of quoted items')}: <strong>${value.lines.length}</strong></td></tr></tbody></table>
    <table class="totals" aria-label="${t('Tổng hợp giá trị chứng từ', 'Document totals')}"><tbody><tr><th scope="row">${t('Tiền hàng', 'Goods amount')}</th><td>${money(goods)}</td></tr><tr><th scope="row">${t('Chi phí', 'Charges')}</th><td>${money(value.fee)}</td></tr><tr><th scope="row">${t('Tiền chiết khấu', 'Discount')}</th><td>${money(discount)}</td></tr><tr><th scope="row">${t('Tiền thuế', 'Tax')}</th><td>${money(tax)}</td></tr><tr class="grand-total"><th scope="row">${t('Tổng cộng', 'Total')}</th><td>${money(value.total)}</td></tr></tbody></table>
    <section><h2>${t('Thông tin giao hàng & điều kiện báo giá', 'Delivery & quotation terms')}</h2><dl class="terms">
      ${field(t('Hiệu lực đến', 'Valid until'), date(value.validUntil, true), false)}
      ${field(t('Tiền tệ', 'Currency'), value.currency, false)}
      ${field(t('Phiên bản', 'Revision'), value.revision, false)}
      ${value.sources?.length ? field(t('Tham chiếu', 'References'), value.sources.map(source => `${source.number} / ${source.revision}`).join(', ')) : ''}
      ${field(t('Hình thức giao hàng', 'Delivery method'), value.deliveryMethod)}
      ${field(t('Ngày giao hàng', 'Delivery date'), date(value.neededOn), false)}
      ${field(t('Loại giao dịch', 'Market'), value.market === 'Domestic' ? t('Nội địa', 'Domestic') : value.market === 'International' ? t('Quốc tế', 'International') : value.market, false)}
      ${value.incoterm || value.incotermPlace ? field('Incoterms® 2020', [value.incoterm, value.incotermPlace].filter(Boolean).join(' · ')) : ''}
      ${field(t('Đóng gói', 'Packaging'), value.packaging)}
      ${field(t('Thanh toán', 'Payment terms'), value.paymentTerms)}
      ${value.currency !== 'VND' ? field(t('Tỷ giá tham chiếu VND', 'Reference VND exchange rate'), [value.exchangeRate, value.currency, date(value.exchangeRateDate), value.exchangeRateSource].filter(Boolean).join(' · ')) : ''}
    </dl></section>
    ${value.notes?.trim() ? `<section class="notes"><strong>${t('Ghi chú gửi đối tác', 'Notes to counterparty')}</strong><p>${esc(value.notes)}</p></section>` : ''}
    <section class="signatures" aria-label="${t('Chữ ký', 'Signatures')}"><div><strong>${t('Người lập báo giá', 'Prepared by')}</strong><em>${t('(Ký, ghi rõ họ tên)', '(Signature and full name)')}</em><div class="signature-space"></div></div><div><strong>${t('Đại diện bên bán', 'Seller representative')}</strong><em>${t('(Ký, ghi rõ họ tên)', '(Signature and full name)')}</em><div class="signature-space"></div><div class="signature-name">${esc(value.sellerName)}</div></div></section>
  </main></body></html>`
}
