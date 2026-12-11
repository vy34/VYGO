import { randomUuid } from '../../../shared/lib/randomUuid'
import type { PaymentScheduleLine, PaymentScheduleTerms } from '../api/salesOrderTypes'

export const paymentScheduleChoices = (vi: boolean) => [
  { value: 'advance', label: vi ? 'Trả trước 100%' : '100% advance' },
  { value: 'receipt', label: vi ? 'Trả khi nhận từng đợt hàng' : 'Pay on each receipt' },
  { value: 'net30each', label: vi ? '30 ngày sau từng lần nhận hàng' : '30 days after each receipt' },
  { value: 'net30', label: vi ? '30 ngày sau nhận đủ hàng' : '30 days after full receipt' },
  { value: 'depositReceipt', label: vi ? 'Cọc 30%, còn lại khi nhận đủ hàng' : '30% deposit, balance on full receipt' },
  {
    value: 'depositCredit',
    label: vi ? 'Cọc 30%, còn lại sau nhận đủ 15 ngày' : '30% deposit, balance 15 days after full receipt',
  },
  { value: 'deposit', label: vi ? 'Cọc 30%, còn lại trước giao' : '30% advance, balance before delivery' },
  { value: 'staged', label: vi ? 'Chia đợt 30% / 40% / còn lại' : '30% / 40% / balance' },
]

export const paymentTriggerLabel = (trigger: string, vi: boolean) =>
  ({
    OrderConfirmed: vi ? 'Sau khi chốt đơn' : 'After order acceptance',
    FullReceipt: vi ? 'Sau khi nhận đủ hàng' : 'After full receipt',
    EachReceipt: vi ? 'Sau từng lần nhận hàng' : 'After each receipt',
    FixedDate: vi ? 'Ngày cố định' : 'Fixed date',
  })[trigger] ?? trigger

export function paymentScheduleTemplate(template: string, vi: boolean): PaymentScheduleTerms {
  const line = (
    label: string,
    amountType: PaymentScheduleLine['amountType'],
    value: number,
    trigger: PaymentScheduleLine['trigger'],
    days: number,
    requiredBeforeDelivery = false,
  ): PaymentScheduleLine => ({
    id: randomUuid(),
    label,
    amountType,
    value,
    trigger,
    days,
    dueOn: null,
    requiredBeforeDelivery,
  })
  const balance = vi ? 'Phần còn lại' : 'Balance'
  const lines =
    template === 'advance'
      ? [line(vi ? 'Trả trước toàn bộ' : 'Full advance', 'Balance', 0, 'OrderConfirmed', 3, true)]
      : template === 'receipt'
        ? [line(vi ? 'Thanh toán khi nhận hàng' : 'Payment on receipt', 'Balance', 0, 'EachReceipt', 0)]
        : template === 'deposit'
          ? [
              line(vi ? 'Trả trước / Cọc 30%' : '30% advance / deposit', 'Percentage', 30, 'OrderConfirmed', 3, true),
              line(balance, 'Balance', 0, 'OrderConfirmed', 7, true),
            ]
          : template === 'depositReceipt' || template === 'depositCredit'
            ? [
                line(vi ? 'Cọc 30%' : '30% deposit', 'Percentage', 30, 'OrderConfirmed', 3, true),
                line(balance, 'Balance', 0, 'FullReceipt', template === 'depositCredit' ? 15 : 0),
              ]
            : template === 'staged'
              ? [
                  line(vi ? 'Trả trước / Cọc' : 'Advance / deposit', 'Percentage', 30, 'OrderConfirmed', 3, true),
                  line(vi ? 'Trước khi giao' : 'Before delivery', 'Percentage', 40, 'OrderConfirmed', 7, true),
                  line(balance, 'Balance', 0, 'EachReceipt', 30),
                ]
              : [line(balance, 'Balance', 0, template === 'net30each' ? 'EachReceipt' : 'FullReceipt', 30)]
  return { timeZoneId: 'Asia/Ho_Chi_Minh', lines }
}

export function paymentScheduleDescription(terms: PaymentScheduleTerms, vi: boolean) {
  return terms.lines
    .map(
      (line) =>
        `${line.label}: ${line.amountType === 'Percentage' ? `${line.value}%` : line.amountType === 'Fixed' ? line.value : vi ? 'phần còn lại' : 'balance'} · ${paymentTriggerLabel(line.trigger, vi)}${line.trigger === 'FixedDate' ? ` ${line.dueOn ?? ''}` : ` + ${line.days} ${vi ? 'ngày' : 'days'}`}${line.requiredBeforeDelivery ? (vi ? ' · phải nhận đủ trước giao' : ' · required before delivery') : ''}`,
    )
    .join('; ')
    .slice(0, 1000)
}

export function paymentScheduleEventText(action: string, message: string, currency: string, vi: boolean): string {
  if (action === 'CaseQualityAccepted')
    return vi
      ? 'Hai bên đã chấp nhận chất lượng theo phương án xử lý.'
      : 'Both parties accepted the goods under the agreed resolution.'
  if (action === 'CaseSettlementProposed' || action === 'CaseSettlementAccepted') {
    try {
      const data = JSON.parse(message)
      return `${vi ? 'Giảm tiền phải trả' : 'Price reduction'}: ${new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency }).format(data.PriceReduction)}${data.AcceptRejectedGoods ? (vi ? ' · Chấp nhận hàng không đạt theo thỏa thuận' : ' · Accept rejected goods as agreed') : ''}`
    } catch {
      return vi ? 'Xem phương án xử lý vụ việc.' : 'Review the agreed resolution.'
    }
  }
  if (action === 'ReturnTreatment')
    return message === 'Replacement'
      ? vi
        ? 'Đổi hàng, giao thay thế cùng mặt hàng'
        : 'Exchange for replacement goods'
      : vi
        ? 'Trả hàng, giảm nghĩa vụ thanh toán'
        : 'Return and reduce payment obligation'
  if (['OrderChangeAccepted', 'OrderChangeRejected', 'OrderChangeWithdrawn'].includes(action)) return ''
  if (action.startsWith('OrderChange')) {
    try {
      const data = JSON.parse(message)
      if (action === 'OrderChangeLine' || action === 'OrderChangePreviousLine') {
        const line = data.Line ?? data
        return `${vi ? 'Số lượng' : 'Quantity'}: ${line.Quantity} · ${vi ? 'Đơn giá' : 'Unit price'}: ${new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency }).format(line.UnitPrice)}`
      }
      return [data.Reason, data.Destination, data.NeededOn].filter(Boolean).join(' · ')
    } catch {
      return vi ? 'Xem điều chỉnh đơn hàng.' : 'Review the order amendment.'
    }
  }
  if (action === 'DeliveryPaymentOverride') return message.split(' · ').slice(1).join(' · ')
  if (!['PaymentSchedulePrevious', 'PaymentSchedulePreviousLine', 'PaymentScheduleProposedLine'].includes(action))
    return message
  try {
    const data = JSON.parse(message)
    if (action === 'PaymentSchedulePrevious')
      return `${vi ? 'Phiên bản' : 'Revision'} ${data.Revision} · ${data.TimeZoneId ?? ''}`
    return (
      paymentScheduleDescription(
        {
          timeZoneId: '',
          lines: [
            {
              id: '',
              label: data.Label,
              amountType: data.AmountType,
              value: data.Value,
              trigger: data.Trigger,
              days: data.Days,
              dueOn: data.DueOn,
              requiredBeforeDelivery: data.RequiredBeforeDelivery,
            },
          ],
        },
        vi,
      ) + (data.AmountType === 'Fixed' ? ` ${currency}` : '')
    )
  } catch {
    return vi ? 'Xem lịch thanh toán của đơn.' : 'Review the order payment schedule.'
  }
}
