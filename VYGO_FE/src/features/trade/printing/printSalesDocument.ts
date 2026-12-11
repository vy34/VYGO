import { contractExpired } from '../model/contractValidity'
import type { SalesDoc } from '../api/salesTypes'
import { paymentSchedulePrintHtml } from './printPaymentSchedule'
import { isCash } from '../api/salesTypes'
import { kindLabel, stateLabel } from '../model/salesLabels'
import { commercialPrintStyles } from './commercialPrintStyles'
import { quotationPrintHtml } from './printQuotation'
import { paymentPrintHtml } from './printPayment'

/** Print only information shared with the counterparty, using saved amounts. */
export function salesDocumentPrintHtml(doc: SalesDoc, vi: boolean) {
  if (doc.kind === 'Order') return quotationPrintHtml(doc, vi, 'Order')
  if (doc.kind === 'Delivery') return quotationPrintHtml(doc, vi, 'Delivery')
  if (doc.kind === 'Receipt') return quotationPrintHtml(doc, vi, 'Receipt')
  if (doc.kind === 'Payment') return paymentPrintHtml(doc, vi)
  const t = (vn: string, en: string) => (vi ? vn : en)
  const esc = (value: unknown) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
    )
  const number = (value: number) =>
    esc(new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { maximumFractionDigits: 6 }).format(value))
  const money = (value: number) =>
    esc(new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: doc.currency }).format(value))
  const date = (value: string | null | undefined) => {
    if (!value) return ''
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString('en-GB')
  }
  const field = (label: string, value: unknown) =>
    value === null || value === undefined || value === ''
      ? ''
      : `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`
  const unit = (value: string) =>
    vi
      ? (({ tons: 'tấn', containers: 'container', pieces: 'cái', boxes: 'thùng' } as Record<string, string>)[value] ??
        value)
      : value
  const rows = doc.lines
    .map((line, index) => {
      const tax =
        line.taxTreatment === 'Rate'
          ? `${number(line.taxRate)}%`
          : esc(
              line.taxTreatment === 'Exempt'
                ? t('Không chịu thuế', 'Exempt')
                : line.taxTreatment === 'NotDeclared'
                  ? t('Không kê khai', 'Not declared')
                  : t('Chưa xác định', 'Unspecified'),
            )
      return `<tr><td class="center">${index + 1}</td><td><strong>${esc(line.name)}</strong>${line.specifications ? `<small>${esc(line.specifications)}</small>` : ''}</td><td class="numeric">${number(line.quantity)}<small>${esc(unit(line.unit))}</small></td><td class="numeric">${number(line.unitPrice)}</td><td class="numeric">${number(line.discount)}<small>${number(line.discountRate)}%</small></td><td class="numeric">${number(line.tax)}<small>${tax}</small></td><td class="numeric"><strong>${number(line.total)}</strong></td></tr>`
    })
    .join('')
  const goods = doc.lines.reduce((sum, line) => sum + line.net + line.discount, 0)
  const discount = doc.lines.reduce((sum, line) => sum + line.discount, 0)
  const tax = doc.total - doc.lines.reduce((sum, line) => sum + line.net, 0) - doc.fee
  const totalRow = (label: string, value: number, grand = false) =>
    `<tr${grand ? ' class="grand-total"' : ''}><th scope="row">${esc(label)}</th><td>${money(value)}</td></tr>`
  const reference = ['Issue', 'Invoice', 'Payment', 'Advance', 'Refund', 'Return', 'Credit'].includes(doc.kind)
  return `<!doctype html><html lang="${vi ? 'vi' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(kindLabel(doc.kind, vi))} ${esc(doc.number)}</title><style>${commercialPrintStyles}
    body { font-family: Arial, sans-serif; font-size: 10pt; line-height: 1.5; }
    .print-brand { display: flex; justify-content: space-between; gap: 16px; padding-bottom: 10px; border-bottom: 2px solid #305b49; color: #244b3b; }
    .print-brand strong { font-size: 17pt; letter-spacing: 1px; }
    .print-brand span { align-self: center; font-size: 9pt; }
    .print-title { margin: 18px 0; text-align: center; }
    .print-title h1 { margin: 0 0 4px; font-size: 20pt; text-transform: uppercase; }
    .print-title p { margin: 3px 0; }
    .print-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; padding: 12px 0; margin: 0; border-block: 1px solid #c8d3cc; }
    .print-meta > div, .print-terms > div { display: grid; grid-template-columns: 105px minmax(0, 1fr); gap: 10px; }
    .print-meta dt, .print-terms dt { color: #555; }
    .print-parties { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin: 16px 0 20px; }
    .print-parties h2 { margin: 0 0 5px; color: #555; font-size: 9pt; }
    .print-parties p { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
    .currency { margin: 0 0 6px; text-align: right; color: #555; font-size: 9pt; }
    .items { font-size: 9pt; margin-bottom: 12px; }
    .items th, .items td { padding: 8px 5px; border-color: #bcc7c0; }
    .items th { background: #edf2ed; font-size: 8.5pt; }
    .items small { display: block; margin-top: 4px; color: #555; font-size: 8pt; font-weight: normal; }
    .items .numeric { text-align: right; white-space: nowrap; overflow-wrap: normal; font-variant-numeric: tabular-nums; }
    .items .numeric small { white-space: normal; }
    .print-totals { width: 58%; margin: 0 0 20px auto; border-collapse: collapse; break-inside: avoid; }
    .print-totals th, .print-totals td { padding: 4px 0 4px 12px; text-align: right; font-weight: normal; }
    .print-totals td { white-space: nowrap; font-variant-numeric: tabular-nums; }
    .print-totals .grand-total > * { padding-top: 9px; border-top: 2px solid #305b49; font-size: 12pt; font-weight: 700; }
    .print-section h2 { margin: 0 0 10px; padding-top: 12px; border-top: 1px solid #c8d3cc; font-size: 10pt; }
    .print-terms { display: grid; gap: 7px; margin: 0; }
    .print-section { margin-top: 16px; }
    .print-notes { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
    .print-footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #c8d3cc; color: #555; font-size: 8pt; }
    h1, h2, .print-parties { break-inside: avoid; }
  </style></head><body><main class="sheet">
    <header class="print-brand"><strong>VYGO</strong><span>${esc(doc.number)} · ${t('Phiên bản', 'Revision')} ${esc(doc.revision)}</span></header>
    <div class="print-title"><h1>${esc(kindLabel(doc.kind, vi))}</h1><p>${t('Số', 'No.')} <strong>${esc(doc.number)}</strong> · ${t('Ngày lập', 'Created')} ${esc(date(doc.createdAt))}</p>${['Draft', 'PendingApproval', 'Approved'].includes(doc.state) ? `<span class="draft">${t('BẢN NHÁP / CHƯA PHÁT HÀNH CHÍNH THỨC', 'DRAFT / NOT ISSUED')}</span>` : ''}</div>
    <dl class="print-meta">${field(t('Trạng thái', 'Status'), doc.completedAt ? t('Đã hoàn thành giao dịch', 'Trade completed') : contractExpired(doc) ? t('Hết hiệu lực', 'Expired') : stateLabel(doc.state, vi))}${doc.kind === 'Contract' ? field(t('Ngày hiệu lực', 'Effective from'), date(doc.effectiveFrom)) + field(t('Ngày hết hiệu lực', 'Effective until'), doc.effectiveUntil ? date(doc.effectiveUntil) : doc.effectiveFrom ? t('Không xác định thời hạn', 'Open-ended') : '') : ''}${doc.kind === 'Contract' ? '' : field(t('Hiệu lực đến', 'Valid until'), date(doc.validUntil))}${field(t('Giao dịch', 'Market'), doc.market === 'Domestic' ? t('Nội địa', 'Domestic') : t('Quốc tế', 'International'))}${field(t('Tham chiếu', 'References'), doc.sources?.map((source) => `${source.number} / ${source.revision}`).join(', '))}</dl>
    <section class="print-parties"><div><h2>${t('Bên bán', 'Seller')}</h2><p>${esc(doc.sellerName)}</p></div><div><h2>${t('Bên mua', 'Buyer')}</h2><p>${esc(doc.buyerName)}</p></div></section>
    ${!isCash(doc.kind) ? `<p class="currency">${t('Đơn vị tiền', 'Currency')}: ${esc(doc.currency)}</p><table class="items"><colgroup><col style="width:4%"><col style="width:27%"><col style="width:10%"><col style="width:15%"><col style="width:13%"><col style="width:13%"><col style="width:18%"></colgroup><thead><tr>${[t('STT', 'No.'), t('Hàng hóa / Quy cách', 'Item / Specifications'), t('Số lượng', 'Quantity'), t('Đơn giá', 'Unit price'), t('Chiết khấu', 'Discount'), t('Thuế', 'Tax'), t('Thành tiền', 'Amount')].map((label) => `<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>` : ''}
    <table class="print-totals" aria-label="${t('Tổng tiền', 'Totals')}"><tbody>${!isCash(doc.kind) ? totalRow(t('Tiền hàng', 'Goods amount'), goods) + totalRow(t('Chiết khấu', 'Discount'), discount) + (doc.fee ? totalRow(t('Chi phí chưa thuế', 'Charges before tax'), doc.fee) : '') + totalRow(t('Tiền thuế', 'Tax'), tax) : ''}${totalRow(isCash(doc.kind) ? t('Số tiền ghi nhận', 'Recorded amount') : t('Tổng cộng', 'Total'), isCash(doc.kind) ? doc.paidAmount : doc.total, true)}</tbody></table>
    ${!isCash(doc.kind) ? `<section class="print-section"><h2>${t('Giao hàng & thanh toán', 'Delivery & payment')}</h2><dl class="print-terms">${field(t('Nơi giao hàng', 'Destination'), doc.destination)}${field(t('Hình thức giao', 'Delivery method'), doc.deliveryMethod)}${field(t('Ngày cần hàng', 'Required date'), date(doc.neededOn))}${doc.shipByOn ? field(t('Hạn bàn giao', 'Ship by'), date(doc.shipByOn)) : ''}${field('Incoterms® 2020', [doc.incoterm, doc.incotermPlace].filter(Boolean).join(' · '))}${field(t('Đóng gói', 'Packaging'), doc.packaging)}${field(t('Thanh toán', 'Payment terms'), doc.paymentTerms)}</dl></section>` : ''}
    ${paymentSchedulePrintHtml(doc, vi)}
    ${doc.notes?.trim() ? `<section class="print-section"><h2>${t('Ghi chú', 'Notes')}</h2><p class="print-notes">${esc(doc.notes)}</p></section>` : ''}
    ${doc.currency !== 'VND' && doc.exchangeRate ? `<section class="print-section"><dl class="print-terms">${field(t('Tỷ giá tham chiếu', 'Reference exchange rate'), `${doc.exchangeRate} VND / ${doc.currency}`)}${field(t('Ngày tỷ giá', 'Exchange rate date'), date(doc.exchangeRateDate))}${field(t('Nguồn tỷ giá', 'Exchange rate source'), doc.exchangeRateSource)}</dl></section>` : ''}
    ${reference ? `<footer class="print-footer">${t('Chứng từ tham chiếu, không thay chứng từ gốc của đơn vị phát hành.', 'Reference record; does not replace the issuer’s original document.')}<dl class="print-terms">${field(t('Đơn vị phát hành', 'Issuer'), doc.issuer)}${field(t('Số chứng từ gốc', 'Original reference'), doc.externalReference)}</dl></footer>` : ''}
  </main></body></html>`
}
