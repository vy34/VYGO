import { commercialPrintStyles } from './commercialPrintStyles'
import type { Rfq } from '../api/tradeApi'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'

const escapeHtml = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!,
  )

/** Keep the print document independent of the editor's active tab and screen styles. */
export function rfqPrintHtml(value: Rfq, vi: boolean) {
  const t = (vietnamese: string, english: string) => (vi ? vietnamese : english)
  const esc = escapeHtml
  const terms = value.terms
  const date = (input?: string | null, withTime = false) => {
    if (!input) return ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return formatCalendarDate(input, 'vi')
    const parsed = new Date(input)
    if (Number.isNaN(parsed.getTime())) return ''
    const day = parsed.toLocaleDateString('en-GB')
    return withTime
      ? `${day} ${parsed.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}`
      : day
  }
  const field = (label: string, content: unknown, full = false) =>
    `<div class="term${full ? ' full' : ''}"><dt>${esc(label)}</dt><dd>${esc(content)}</dd></div>`
  const quantity = new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { maximumFractionDigits: 3 })
  const rows = value.items
    .map(
      (item, index) =>
        `<tr><td class="center">${index + 1}</td><td>${esc(item.name)}</td><td class="center">${esc(item.unit)}</td><td class="quantity">${esc(quantity.format(item.quantity))}</td><td>${esc(item.specifications)}</td></tr>`,
    )
    .join('')
  const blankRows = Array.from(
    { length: Math.max(0, 5 - value.items.length) },
    () => '<tr class="blank" aria-hidden="true"><td></td><td></td><td></td><td></td><td></td></tr>',
  ).join('')
  return `<!doctype html><html lang="${vi ? 'vi' : 'en'}"><head><meta charset="utf-8"><title>${esc(t('Yêu cầu báo giá', 'Request for quotation'))} ${esc(value.number || value.id)}</title><style>${commercialPrintStyles}</style></head><body><main class="sheet">
    <header class="masthead"><div><p class="eyebrow">${t('Đơn vị yêu cầu', 'Requesting company')}</p><div class="company">${esc(value.buyerName)}</div></div><div class="reference"><strong>VYGO · RFQ</strong><div>${t('Số phiếu', 'Request no.')}: <b>${esc(value.number || value.id)}</b></div><div>${t('Phiên bản', 'Revision')}: ${esc(value.revision || 1)}</div></div></header>
    <div class="title"><h1>${value.kind === 'Sample' ? t('PHIẾU YÊU CẦU MẪU', 'SAMPLE REQUEST') : t('PHIẾU YÊU CẦU BÁO GIÁ', 'REQUEST FOR QUOTATION')}</h1><p>${t('Ngày lập', 'Document date')}: ${esc(date(value.createdAt))}</p>${value.status === 'Draft' ? `<div class="draft">${t('BẢN NHÁP · CHƯA GỬI', 'DRAFT · NOT SUBMITTED')}</div>` : ''}</div>
    <dl class="details"><dt>${t('Kính gửi', 'To')}</dt><dd><strong>${esc(value.sellerName)}</strong></dd><dt>${t('Người liên hệ', 'Contact')}</dt><dd>${esc([terms?.contactName, terms?.contactEmail].filter(Boolean).join(' · '))}</dd><dt>${t('Nội dung yêu cầu', 'Subject')}</dt><dd>${esc(value.subject)}</dd></dl>
    <table class="items"><colgroup><col style="width:6%"><col style="width:30%"><col style="width:9%"><col style="width:14%"><col style="width:41%"></colgroup><thead><tr><th scope="col">${t('STT', 'No.')}</th><th scope="col">${t('Tên mặt hàng', 'Item name')}</th><th scope="col">${t('ĐVT', 'Unit')}</th><th scope="col">${t('Số lượng', 'Quantity')}</th><th scope="col">${t('Quy cách / Chất lượng', 'Specifications / Quality')}</th></tr></thead><tbody>${rows}${blankRows}<tr class="summary"><td colspan="5">${t('Số mặt hàng yêu cầu', 'Number of requested items')}: <strong>${value.items.length}</strong></td></tr></tbody></table>
    <section><h2>${t('Thông tin giao hàng & điều kiện đề nghị', 'Delivery & requested terms')}</h2><dl class="terms">
      ${field(t('Nơi nhận / Cảng', 'Destination / Port'), terms?.destination, true)}
      ${field(t('Hình thức giao hàng đề nghị', 'Requested delivery method'), terms?.deliveryMethod, true)}
      ${field(t('Ngày cần hàng', 'Required date'), date(terms?.neededOn))}
      ${field(t('Hạn nhận báo giá', 'Response deadline'), date(terms?.responseDeadline, true))}
      ${field(t('Loại giao dịch', 'Market'), terms?.market === 'Domestic' ? t('Nội địa', 'Domestic') : terms?.market === 'International' ? t('Quốc tế', 'International') : '')}
      ${field(t('Tiền tệ đề nghị', 'Requested currency'), terms?.currency)}
      ${terms?.incoterm || terms?.incotermPlace ? field('Incoterms® 2020', [terms.incoterm, terms.incotermPlace].filter(Boolean).join(' · '), true) : ''}
      ${field(t('Đóng gói', 'Packaging'), terms?.packaging, true)}
      ${field(t('Thanh toán', 'Payment terms'), terms?.paymentTerms, true)}
    </dl></section>
    ${value.message.trim() ? `<section class="notes"><strong>${t('Nội dung nhu cầu / Ghi chú', 'Request / Notes')}</strong><p>${esc(value.message)}</p></section>` : ''}
    ${terms?.sampleRequirements?.trim() ? `<section class="notes"><strong>${t('Yêu cầu chất lượng / Kiểm nghiệm', 'Quality / Testing requirements')}</strong><p>${esc(terms.sampleRequirements)}</p></section>` : ''}
    <section class="signatures" aria-label="${t('Chữ ký', 'Signatures')}"><div><strong>${t('Người lập yêu cầu', 'Prepared by')}</strong><em>${t('(Ký, ghi rõ họ tên)', '(Signature and full name)')}</em><div class="signature-space"></div><div class="signature-name">${esc(terms?.contactName)}</div></div><div><strong>${t('Đại diện bên mua', 'Buyer representative')}</strong><em>${t('(Ký, ghi rõ họ tên)', '(Signature and full name)')}</em><div class="signature-space"></div></div></section>
    <p class="document-note">${t('Phiếu này ghi nhận nhu cầu đề nghị báo giá, không thay thế báo giá được chấp thuận hoặc đơn hàng đã chốt.', 'This document records a quotation request and does not replace an accepted quotation or confirmed order.')}</p>
  </main></body></html>`
}

export function printRfq(value: Rfq, vi: boolean) {
  const win = window.open('', '_blank', 'width=1100,height=800')
  if (!win) return false
  win.opener = null
  win.document.write(rfqPrintHtml(value, vi))
  win.document.close()
  win.focus()
  win.print()
  return true
}
