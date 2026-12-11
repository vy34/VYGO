import type { SalesInput } from '../api/salesTypes'
import { incotermLocationError } from './incotermLocation.ts'

export function validateQuotation(input: SalesInput, vi: boolean, deadlineInvalid = false, now = Date.now()) {
  const errors: Record<string, string> = {}
  const t = (vietnamese: string, english: string) => (vi ? vietnamese : english)
  const locationError = incotermLocationError(input)
  if (locationError)
    errors[locationError] = t(
      'Địa điểm Incoterm tối đa 300 ký tự.',
      'Use at most 300 characters for the Incoterm place.',
    )
  if (
    deadlineInvalid ||
    !input.validUntil ||
    !Number.isFinite(Date.parse(input.validUntil)) ||
    Date.parse(input.validUntil) <= now
  )
    errors.validUntil = t('Nhập hiệu lực báo giá hợp lệ và còn hạn.', 'Enter a valid quotation expiry in the future.')
  if (!input.paymentTerms.trim())
    errors.paymentTerms = t('Chọn hoặc nhập điều kiện thanh toán.', 'Select or enter payment terms.')
  if (!['VND', 'USD', 'EUR'].includes(input.currency)) errors.currency = t('Chọn tiền tệ.', 'Select a currency.')
  if (
    input.currency !== 'VND' &&
    (!input.exchangeRate || !Number.isFinite(input.exchangeRate) || input.exchangeRate <= 0 || input.exchangeRate > 1e9)
  )
    errors.exchangeRate = t(
      'Nhập tỷ giá VND lớn hơn 0, tối đa 1 tỷ.',
      'Enter a positive VND exchange rate up to one billion.',
    )
  if (!input.destination.trim()) errors.destination = t('Nhập nơi nhận/giao hàng.', 'Enter the delivery destination.')
  if (input.deliveryMode === 'EstimatedDate' && !input.quotedDeliveryOn)
    errors.quotedDeliveryOn = t('Nhập ngày bàn giao dự kiến.', 'Enter the estimated delivery date.')
  if (
    input.deliveryMode === 'ProcessingTime' &&
    (input.deliveryLeadDays == null || !Number.isInteger(input.deliveryLeadDays) || input.deliveryLeadDays < 0)
  )
    errors.deliveryLeadDays = t(
      'Nhập số ngày xử lý là số nguyên không âm.',
      'Enter a non-negative whole number of processing days.',
    )
  if (input.incoterm && !input.incotermPlace.trim())
    errors.incotermPlace = t('Nhập địa điểm / cảng Incoterm.', 'Enter the Incoterm named place.')
  if (!input.lines.length) errors['lines.0.name'] = t('Thêm ít nhất một mặt hàng.', 'Add at least one item.')
  input.lines.forEach((line, i) => {
    const prefix = vi ? `Dòng ${i + 1}: ` : `Line ${i + 1}: `
    if (!line.name?.trim()) errors[`lines.${i}.name`] = prefix + t('nhập tên hàng.', 'enter an item name.')
    if (!['kg', 'tons', 'containers', 'pieces', 'boxes'].includes(line.unit ?? ''))
      errors[`lines.${i}.unit`] = prefix + t('chọn đơn vị tính.', 'select a unit.')
    for (const key of ['quantity', 'unitPrice'] as const) {
      const value = line[key]
      if (!value || !Number.isFinite(value) || value <= 0 || value > 1e9)
        errors[`lines.${i}.${key}`] =
          prefix +
          (key === 'quantity'
            ? t('nhập số lượng lớn hơn 0, tối đa 1 tỷ.', 'enter a positive quantity up to one billion.')
            : t('nhập giá báo lớn hơn 0, tối đa 1 tỷ.', 'enter a positive unit price up to one billion.'))
    }
    if (!['Rate', 'Exempt', 'NotDeclared'].includes(line.taxTreatment ?? ''))
      errors[`lines.${i}.taxTreatment`] = prefix + t('chọn xử lý thuế.', 'select a tax treatment.')
    for (const key of ['discountRate', 'taxRate'] as const) {
      const value = line[key] ?? 0
      if (!Number.isFinite(value) || value < 0 || value > 100)
        errors[`lines.${i}.${key}`] = prefix + t('nhập tỷ lệ từ 0 đến 100%.', 'enter a rate from 0 to 100%.')
    }
  })
  return errors
}

export function quotationErrorTab(key: string) {
  if (key.startsWith('lines.')) return 'lines'
  if (['destination', 'incotermPlace', 'shipByOn', 'deliveryLeadDays', 'quotedDeliveryOn'].includes(key))
    return 'delivery'
  if (['documentDiscount', 'fee', 'feeTaxRate', 'exchangeRateDate', 'exchangeRateSource'].includes(key)) return 'costs'
  return null
}
