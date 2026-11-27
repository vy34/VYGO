import type { RfqDraft } from '../api/tradeApi'
import { incotermLocationError } from './incotermLocation.ts'

export function validateRfq(
  form: Pick<RfqDraft, 'sellerId' | 'subject' | 'message' | 'items' | 'terms' | 'kind'>,
  options: {
    send: boolean
    vi: boolean
    confirmed: boolean
    deadlineInvalid: boolean
    sampleProductIds: string[]
    now?: number
  },
) {
  const { send, vi, confirmed, deadlineInvalid, sampleProductIds, now = Date.now() } = options
  const errors: Record<string, string> = {}
  const t = (vietnamese: string, english: string) => (vi ? vietnamese : english)
  const locationError = incotermLocationError(form.terms)
  if (locationError)
    errors[locationError] = t(
      'Địa điểm Incoterm tối đa 300 ký tự.',
      'Use at most 300 characters for the Incoterm place.',
    )
  if (!form.sellerId) errors.seller = t('Chọn nhà cung cấp.', 'Select a supplier.')
  if (send && form.subject.trim().length < 3)
    errors.subject = t('Nhập tiêu đề tối thiểu 3 ký tự.', 'Enter a subject of at least 3 characters.')
  if (send && form.terms.contactEmail && !/^[^\s@]+@[^\s@]+$/.test(form.terms.contactEmail))
    errors.email = t('Nhập địa chỉ email hợp lệ.', 'Enter a valid email address.')
  if (deadlineInvalid)
    errors.deadline = t(
      'Nhập hạn nhận báo giá theo ngày/tháng/năm và giờ:phút (24 giờ).',
      'Enter the deadline as dd/mm/yyyy HH:mm (24-hour time).',
    )
  else if (send && form.terms.responseDeadline && new Date(form.terms.responseDeadline).getTime() <= now)
    errors.deadline = t('Hạn nhận báo giá phải ở tương lai.', 'The response deadline must be in the future.')
  form.items.forEach((item, index) => {
    if (send && item.name.trim().length < 2)
      errors[`item-name-${index}`] = t(
        `Dòng ${index + 1}: nhập tên mặt hàng tối thiểu 2 ký tự.`,
        `Line ${index + 1}: enter an item name of at least 2 characters.`,
      )
    if (
      !Number.isFinite(item.quantity) ||
      item.quantity < (send ? 0.001 : 0) ||
      (send && item.quantity > 1_000_000_000) ||
      Math.abs(Math.round(item.quantity * 1000) - item.quantity * 1000) > 0.0000001
    ) {
      errors[`item-quantity-${index}`] = t(
        `Dòng ${index + 1}: nhập số lượng ${send ? 'lớn hơn 0, tối đa 1 tỷ' : 'không âm'}, tối đa 3 số lẻ.`,
        `Line ${index + 1}: enter a ${send ? 'positive quantity up to 1 billion' : 'non-negative quantity'} with up to 3 decimals.`,
      )
    }
  })
  if (send) {
    if (
      form.kind === 'Sample' &&
      (form.items.length !== 1 || !sampleProductIds.includes(form.items[0].productId || ''))
    )
      errors['item-name-0'] = t(
        'Chọn một sản phẩm có hỗ trợ mẫu của nhà cung cấp.',
        'Choose one sample-enabled product from this supplier.',
      )
    if (!form.terms.destination.trim())
      errors.destination = t('Nhập nơi nhận/giao hàng.', 'Enter the delivery destination.')
    if (form.terms.incoterm && !form.terms.incotermPlace?.trim())
      errors.incotermPlace = t('Nhập địa điểm Incoterm.', 'Enter the Incoterm named place.')
    if (form.message.trim().length < 10)
      errors.message = t('Mô tả nhu cầu tối thiểu 10 ký tự.', 'Describe the request in at least 10 characters.')
    if (!confirmed)
      errors.confirm = t('Xác nhận nội dung trước khi gửi.', 'Review and confirm the request before sending.')
  }
  return errors
}

export function rfqErrorTab(key: string) {
  if (key.startsWith('item-')) return 'lines'
  if (key === 'destination' || key === 'incotermPlace') return 'delivery'
  if (key === 'message') return 'terms'
  return null
}
