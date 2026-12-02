const fieldLabels: Record<string, string> = {
  name: 'Tên hàng',
  unit: 'Đơn vị tính',
  quantity: 'Số lượng',
  unitPrice: 'Giá báo',
  discountRate: 'Chiết khấu (%)',
  taxTreatment: 'Xử lý thuế',
  taxCode: 'Mã thuế',
  taxRate: 'Thuế suất',
  specifications: 'Quy cách',
  lot: 'Lô hàng',
  warehouse: 'Kho',
  acceptedQuantity: 'Số lượng đạt',
  rejectedQuantity: 'Số lượng không đạt',
  effectiveFrom: 'Ngày hiệu lực',
  effectiveUntil: 'Ngày hết hiệu lực',
  validUntil: 'Hạn xác nhận điều kiện',
  neededOn: 'Ngày cần hàng',
  shipByOn: 'Hạn bàn giao',
  quotedDeliveryOn: 'Ngày bàn giao dự kiến',
  requestedDeliveryOn: 'Ngày bàn giao mong muốn',
  deliveryLeadDays: 'Số ngày xử lý đơn',
  paymentTerms: 'Điều kiện thanh toán',
  destination: 'Nơi nhận hàng',
  deliveryMethod: 'Hình thức giao hàng',
  incoterm: 'Incoterm',
  incotermPlace: 'Địa điểm Incoterm',
  currency: 'Tiền tệ',
  exchangeRate: 'Tỷ giá',
  exchangeRateDate: 'Ngày tỷ giá',
  exchangeRateSource: 'Nguồn tỷ giá',
  documentDiscount: 'Chiết khấu toàn phiếu',
  fee: 'Chi phí',
  feeTaxRate: 'Thuế suất phí',
  packaging: 'Đóng gói',
  notes: 'Ghi chú',
  internalNotes: 'Ghi chú nội bộ',
  actionMessage: 'Nội dung',
  rfqId: 'RFQ nguồn',
  sourceId: 'Chứng từ nguồn',
  lines: 'Danh sách hàng hóa',
}

const enFieldLabels: Record<string, string> = {
  name: 'Item name',
  unit: 'Unit',
  quantity: 'Quantity',
  unitPrice: 'Unit price',
  discountRate: 'Discount (%)',
  taxTreatment: 'Tax treatment',
  taxCode: 'Tax code',
  taxRate: 'Tax rate',
  specifications: 'Specifications',
  lot: 'Lot',
  warehouse: 'Warehouse',
  acceptedQuantity: 'Accepted quantity',
  rejectedQuantity: 'Rejected quantity',
  effectiveFrom: 'Effective from',
  effectiveUntil: 'Effective until',
  validUntil: 'Terms valid until',
  neededOn: 'Required date',
  shipByOn: 'Shipment deadline',
  quotedDeliveryOn: 'Estimated delivery date',
  requestedDeliveryOn: 'Requested delivery date',
  deliveryLeadDays: 'Processing days',
  paymentTerms: 'Payment terms',
  destination: 'Destination',
  deliveryMethod: 'Delivery method',
  incoterm: 'Incoterm',
  incotermPlace: 'Incoterm place',
  currency: 'Currency',
  exchangeRate: 'Exchange rate',
  exchangeRateDate: 'Exchange rate date',
  exchangeRateSource: 'Exchange rate source',
  documentDiscount: 'Document discount',
  fee: 'Fee',
  feeTaxRate: 'Fee tax rate',
  packaging: 'Packaging',
  notes: 'Notes',
  internalNotes: 'Internal notes',
  actionMessage: 'Message',
  rfqId: 'Source RFQ',
  sourceId: 'Source document',
  lines: 'Items',
}

export function salesValidationError(errors: Record<string, string[]>, vi: boolean) {
  const hasConversionError = Object.keys(errors).some((path) => path.startsWith('$.'))
  const details = Object.entries(errors).flatMap(([path, messages]) => {
    // A JSON conversion failure also produces a misleading missing action-parameter error.
    if (hasConversionError && path === 'r') return []
    const normalized = path.replace(/^\$\.?/, '')
    const line = /^lines(?:\[(\d+)\]|\.(\d+))\.(.+)$/i.exec(normalized)
    const field = line ? line[3] : normalized
    const key = field.charAt(0).toLowerCase() + field.slice(1)
    const label = (vi ? fieldLabels : enFieldLabels)[key] ?? field
    const prefix = line ? `${vi ? 'Dòng' : 'Line'} ${Number(line[1] ?? line[2]) + 1} · ` : ''
    return messages.map((message) => {
      const detail =
        ['effectiveFrom', 'effectiveUntil', 'neededOn', 'exchangeRateDate'].includes(key) &&
        message.includes('could not be converted')
          ? vi
            ? 'Nhập ngày hợp lệ hoặc để trống nếu chưa có.'
            : 'Enter a valid date or leave this field empty.'
          : message
      return `${prefix}${label ? `${label}: ` : ''}${detail}`
    })
  })
  return (
    (vi ? 'Dữ liệu chưa hợp lệ. ' : 'Some information is invalid. ') +
    (details.length
      ? details.join(' ')
      : vi
        ? 'Vui lòng kiểm tra các trường của chứng từ.'
        : 'Please check the document fields.')
  )
}
