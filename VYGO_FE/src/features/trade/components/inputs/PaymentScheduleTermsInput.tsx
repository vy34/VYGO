import type { PaymentScheduleTerms } from '../../api/salesOrderTypes'
import {
  paymentScheduleDescription,
  paymentScheduleTemplate,
  paymentScheduleChoices,
} from '../../model/paymentSchedule'

export default function PaymentScheduleTermsInput({
  value,
  terms,
  onChange,
  onCustomize,
  vi,
  readOnly = false,
}: {
  value: string
  terms: PaymentScheduleTerms | null | undefined
  vi: boolean
  readOnly?: boolean
  onChange: (label: string, terms: PaymentScheduleTerms) => void
  onCustomize: () => void
}) {
  if (readOnly) return <input readOnly value={value} />
  const selected = terms
    ? (paymentScheduleChoices(vi).find((choice) =>
        [choice.label, paymentScheduleChoices(!vi).find((other) => other.value === choice.value)?.label].includes(
          value,
        ),
      )?.value ?? 'custom')
    : value
      ? 'legacy'
      : ''
  return (
    <select
      value={selected}
      title={value}
      onChange={(event) => {
        const key = event.target.value
        if (key === 'custom') {
          const schedule = terms ?? paymentScheduleTemplate('net30each', vi)
          onChange(paymentScheduleDescription(schedule, vi), schedule)
          onCustomize()
        } else {
          const choice = paymentScheduleChoices(vi).find((item) => item.value === key)
          if (choice) onChange(choice.label, paymentScheduleTemplate(key, vi))
        }
      }}
    >
      <option value="" disabled>
        {vi ? 'Chọn điều kiện thanh toán' : 'Choose payment terms'}
      </option>
      {selected === 'legacy' && (
        <option value="legacy" disabled>
          {value}
        </option>
      )}
      {paymentScheduleChoices(vi).map((choice) => (
        <option key={choice.value} value={choice.value}>
          {choice.label}
        </option>
      ))}
      <option value="custom">
        {vi ? 'Tùy chỉnh — sửa trong Lịch thanh toán' : 'Custom — edit in Payment schedule'}
      </option>
    </select>
  )
}
