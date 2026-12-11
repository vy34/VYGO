import type { SalesDoc } from '../api/salesTypes'
import { paymentSchedulePrintHtml } from './printPaymentSchedule'
import { commercialPrintStyles } from './commercialPrintStyles'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'
import { stateLabel } from '../model/salesLabels'
import { orderStatusLabel } from '../model/orderStatus'
import { quotationDeliveryDescription } from '../model/shipmentDeadline'

/** Shared quotation layout for partner-visible quotations, orders, delivery notes and goods receipts. */
export function quotationPrintHtml(
  value: SalesDoc,
  vi: boolean,
  documentKind: 'Quotation' | 'Order' | 'Delivery' | 'Receipt' = 'Quotation',
) {
  const order = documentKind === 'Order'
  const delivery = documentKind === 'Delivery'
  const receipt = documentKind === 'Receipt'
  const handover = delivery || receipt
  const quoteOrder = order && value.deliveryMode
  const quotedDate = value.quotedDeliveryOn ?? value.shipByOn
  const quoteMode = value.deliveryMode ?? (quotedDate ? 'EstimatedDate' : 'AtOrder')
  const t = (vietnamese: string, english: string) => (vi ? vietnamese : english)
  const title = receipt
    ? t('Phiếu nhận hàng', 'Goods receipt')
    : delivery
      ? t('Phiếu giao hàng', 'Delivery note')
      : order
        ? t('Đơn hàng', 'Order')
        : t('Giấy báo giá', 'Quotation')
  const heading = receipt
    ? t('PHIẾU NHẬN HÀNG', 'GOODS RECEIPT')
    : delivery
      ? t('PHIẾU GIAO HÀNG', 'DELIVERY NOTE')
      : order
        ? t('ĐƠN ĐẶT HÀNG', 'PURCHASE ORDER')
        : t('GIẤY BÁO GIÁ', 'QUOTATION')
  const referenceLabel = receipt
    ? t('Số phiếu nhận', 'Receipt no.')
    : delivery
      ? t('Số phiếu giao', 'Delivery no.')
      : order
        ? t('Số đơn hàng', 'Order no.')
        : t('Số phiếu', 'Quotation no.')
  const issuerName = receipt ? value.buyerName : value.sellerName
  const issuerAddress = receipt ? '' : value.sellerAddress?.trim()
  const esc = (input: unknown) =>
    String(input ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    )
  const money = (input: number) =>
    esc(new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: value.currency }).format(input))
  const quantity = (input: number) =>
    esc(new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { maximumFractionDigits: 6 }).format(input))
  const date = (input: string | null | undefined, withTime = false) => {
    if (!input) return ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return formatCalendarDate(input, 'vi')
    const parsed = new Date(input)
    if (Number.isNaN(parsed.getTime())) return ''
    return (
      parsed.toLocaleDateString('en-GB') +
      (withTime ? ` ${parsed.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}` : '')
    )
  }
  const field = (label: string, content: unknown, full = true) =>
    `<div class="term${full ? ' full' : ''}"><dt>${esc(label)}</dt><dd>${esc(content)}</dd></div>`
  const taxTreatment = (line: SalesDoc['lines'][number]) => {
    const label =
      line.taxTreatment === 'Rate'
        ? `${quantity(line.taxRate)}%`
        : esc(
            (
              { Exempt: t('Không chịu thuế', 'Exempt'), NotDeclared: t('Không kê khai', 'Not declared') } as Record<
                string,
                string
              >
            )[line.taxTreatment] ?? line.taxTreatment,
          )
    return `${line.taxCode ? `${esc(line.taxCode)} · ` : ''}${label}`
  }
  const rows = value.lines
    .map(
      (line, index) =>
        `<tr><td class="center">${index + 1}</td><td><strong>${esc(line.name)}</strong>${line.specifications ? `<div class="specifications">${esc(line.specifications)}</div>` : ''}</td><td class="center">${esc(line.unit)}</td><td class="quantity">${quantity(line.quantity)}</td><td class="quantity">${money(line.unitPrice)}</td><td class="quantity">${money(line.discount)}</td><td class="center">${taxTreatment(line)}</td><td class="quantity">${money(line.tax)}</td><td class="quantity">${money(line.total)}</td></tr>`,
    )
    .join('')
  const created = new Date(value.createdAt)
  const documentDate = Number.isNaN(created.getTime())
    ? ''
    : vi
      ? `Ngày ${String(created.getDate()).padStart(2, '0')} tháng ${String(created.getMonth() + 1).padStart(2, '0')} năm ${created.getFullYear()}`
      : date(value.createdAt)
  const draft = ['Draft', 'PendingApproval', 'Approved'].includes(value.state)
  const goods = value.lines.reduce((sum, line) => sum + line.net + line.discount, 0)
  const discount = value.lines.reduce((sum, line) => sum + line.discount, 0)
  const tax = value.total - value.lines.reduce((sum, line) => sum + line.net, 0) - value.fee
  const quality = receipt
    ? `<section class="receipt-quality"><h2>${t('Kết quả nhận & kiểm hàng', 'Receipt & inspection results')}</h2><table class="items quotation-items"><colgroup><col style="width:5%"><col style="width:31%"><col style="width:16%"><col style="width:16%"><col style="width:16%"><col style="width:16%"></colgroup><thead><tr>${[t('STT', 'No.'), t('Hàng hóa', 'Item'), t('Đã nhận', 'Received'), t('Đạt', 'Accepted'), t('Không đạt', 'Rejected'), t('Chưa kiểm', 'Not inspected')].map((label) => `<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${value.lines.map((line, index) => `<tr><td class="center">${index + 1}</td><td>${esc(line.name)} (${esc(line.unit)})</td><td class="quantity">${quantity(line.quantity)}</td><td class="quantity">${quantity(line.acceptedQuantity)}</td><td class="quantity">${quantity(line.rejectedQuantity)}</td><td class="quantity">${quantity(Math.max(0, line.quantity - line.acceptedQuantity - line.rejectedQuantity))}</td></tr>`).join('')}</tbody></table></section>`
    : ''
  return `<!doctype html><html lang="${vi ? 'vi' : 'en'}"><head><meta charset="utf-8"><title>${esc(title)} ${esc(value.number)} / ${esc(value.revision)}</title><style>${commercialPrintStyles}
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
    <header class="quotation-header"><div class="quotation-company"><div class="company">${esc(issuerName)}</div>${issuerAddress ? `<div class="quotation-address">${esc(issuerAddress)}</div>` : ''}</div><h1>${esc(heading)}</h1><div class="quotation-date-row"><div class="quotation-date">${esc(documentDate)}</div><div class="quotation-reference">${esc(referenceLabel)}: ${esc(value.number)}</div></div>${draft ? `<div class="quotation-draft"><div class="draft">${t('BẢN DỰ THẢO / CHƯA PHÁT HÀNH CHÍNH THỨC', 'DRAFT / NOT ISSUED')}</div></div>` : ''}</header>
    <dl class="details quotation-parties"><dt>${receipt ? t('Bên giao', 'Supplier') : t('Đơn vị', 'Company')}</dt><dd>${esc(receipt ? value.sellerName : value.buyerName)}</dd><dt>${receipt ? t('Nơi nhận', 'Receiving location') : t('Nơi giao', 'Delivery location')}</dt><dd>${esc(value.destination)}</dd></dl>
    <table class="items quotation-items"><colgroup><col style="width:5%"><col style="width:22%"><col style="width:6%"><col style="width:8%"><col style="width:12%"><col style="width:11%"><col style="width:10%"><col style="width:12%"><col style="width:14%"></colgroup><thead><tr>${[t('STT', 'No.'), t('Hàng hóa / Quy cách', 'Item / Specifications'), t('ĐVT', 'Unit'), t('Số lượng', 'Quantity'), t('Đơn giá', 'Unit price'), t('Chiết khấu', 'Discount'), t('Thuế suất', 'Tax treatment'), t('Tiền thuế', 'Tax amount'), t('Thành tiền', 'Amount')].map((label) => `<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${rows}<tr class="summary"><td colspan="9">${order || handover ? t('Số mặt hàng', 'Number of items') : t('Số mặt hàng báo giá', 'Number of quoted items')}: <strong>${value.lines.length}</strong></td></tr></tbody></table>
    ${quality}
    <table class="totals" aria-label="${t('Tổng hợp giá trị chứng từ', 'Document totals')}"><tbody><tr><th scope="row">${t('Tiền hàng', 'Goods amount')}</th><td>${money(goods)}</td></tr><tr><th scope="row">${t('Chi phí', 'Charges')}</th><td>${money(value.fee)}</td></tr><tr><th scope="row">${t('Tiền chiết khấu', 'Discount')}</th><td>${money(discount)}</td></tr><tr><th scope="row">${t('Tiền thuế', 'Tax')}</th><td>${money(tax)}</td></tr><tr class="grand-total"><th scope="row">${t('Tổng cộng', 'Total')}</th><td>${money(value.total)}</td></tr></tbody></table>
    <section><h2>${order || handover ? t('Thông tin giao hàng & thanh toán', 'Delivery & payment terms') : t('Thông tin giao hàng & điều kiện báo giá', 'Delivery & quotation terms')}</h2><dl class="terms">
      ${order || handover ? field(t('Trạng thái', 'Status'), orderStatusLabel(value, vi) ?? stateLabel(value.state, vi), false) : ''}
      ${field(t('Hiệu lực đến', 'Valid until'), date(value.validUntil, true), false)}
      ${field(t('Tiền tệ', 'Currency'), value.currency, false)}
      ${field(t('Phiên bản', 'Revision'), value.revision, false)}
      ${value.sources?.length ? field(t('Tham chiếu', 'References'), value.sources.map((source) => `${source.number} / ${source.revision}`).join(', ')) : ''}
      ${field(t('Hình thức giao hàng', 'Delivery method'), value.deliveryMethod)}
      ${
        !order && !handover
          ? field(
              quoteMode === 'EstimatedDate'
                ? t('Ngày bàn giao dự kiến', 'Estimated delivery date')
                : t('Điều kiện bàn giao', 'Delivery terms'),
              quotationDeliveryDescription(quoteMode, value.deliveryLeadDays, quotedDate, vi),
            )
          : ''
      }
      ${!order && !handover && value.limitOrderQuantity ? field(t('Giới hạn đặt hàng', 'Order quantity limit'), t('Theo tổng số lượng báo giá của từng mặt hàng', 'Capped at the quoted quantity per item')) : ''}
      ${
        quoteOrder
          ? [
              field(t('Ngày bàn giao mong muốn', 'Requested delivery date'), date(value.requestedDeliveryOn)),
              field(t('Ngày bên bán đề xuất', 'Seller’s proposed date'), date(value.proposedDeliveryOn)),
              field(t('Ngày hẹn bàn giao', 'Agreed delivery date'), date(value.officialDeliveryOn)),
              field(t('Ngày bàn giao thực tế', 'Actual delivery date'), date(value.actualDeliveryOn)),
            ].join('')
          : ''
      }
      ${!quoteOrder && (order || handover) && value.shipByOn ? field(t('Hạn bàn giao', 'Ship by'), date(value.shipByOn)) : ''}
      ${!quoteOrder ? field(t('Ngày cần hàng', 'Required date'), date(value.neededOn), false) : ''}
      ${field(t('Loại giao dịch', 'Market'), value.market === 'Domestic' ? t('Nội địa', 'Domestic') : value.market === 'International' ? t('Quốc tế', 'International') : value.market, false)}
      ${value.incoterm || value.incotermPlace ? field('Incoterms® 2020', [value.incoterm, value.incotermPlace].filter(Boolean).join(' · ')) : ''}
      ${field(t('Đóng gói', 'Packaging'), value.packaging)}
      ${field(t('Thanh toán', 'Payment terms'), value.paymentTerms)}
      ${handover && value.externalReference ? field(t('Số chứng từ gốc', 'Original reference'), value.externalReference) : ''}
      ${handover && value.issuer ? field(t('Đơn vị phát hành', 'Issuer'), value.issuer) : ''}
      ${value.currency !== 'VND' ? field(t('Tỷ giá tham chiếu VND', 'Reference VND exchange rate'), [value.exchangeRate, value.currency, date(value.exchangeRateDate), value.exchangeRateSource].filter(Boolean).join(' · ')) : ''}
    </dl></section>
    ${paymentSchedulePrintHtml(value, vi)}
    ${value.notes?.trim() ? `<section class="notes"><strong>${t('Ghi chú gửi đối tác', 'Notes to counterparty')}</strong><p>${esc(value.notes)}</p></section>` : ''}
    <section class="signatures" aria-label="${t('Chữ ký', 'Signatures')}"><div><strong>${handover ? t('Người giao hàng', 'Delivered by') : order ? t('Đại diện bên mua', 'Buyer representative') : t('Người lập báo giá', 'Prepared by')}</strong><em>${t('(Ký, ghi rõ họ tên)', '(Signature and full name)')}</em><div class="signature-space"></div>${order || handover ? `<div class="signature-name">${esc(handover ? value.sellerName : value.buyerName)}</div>` : ''}</div><div><strong>${handover ? t('Người nhận hàng', 'Received by') : t('Đại diện bên bán', 'Seller representative')}</strong><em>${t('(Ký, ghi rõ họ tên)', '(Signature and full name)')}</em><div class="signature-space"></div><div class="signature-name">${esc(handover ? value.buyerName : value.sellerName)}</div></div></section>
  </main></body></html>`
}
