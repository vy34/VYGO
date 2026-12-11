import { randomUuid } from '../../../shared/lib/randomUuid'
import { useId } from 'react'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import type { PaymentScheduleLine, PaymentScheduleTerms } from '../api/salesOrderTypes'
import { paymentTriggerLabel, paymentScheduleTemplate, paymentScheduleChoices } from '../model/paymentSchedule'
import '../styles/payment-schedule.css'

export default function PaymentScheduleEditor({
  value,
  onChange,
  currency,
  total,
  vi,
  readOnly = false,
  showTemplates = true,
}: {
  value: PaymentScheduleTerms | null | undefined
  onChange: (value: PaymentScheduleTerms) => void
  currency: string
  total?: number
  vi: boolean
  readOnly?: boolean
  showTemplates?: boolean
}) {
  const id = useId()
  const update = (index: number, patch: Partial<PaymentScheduleLine>) => {
    if (value) onChange({ ...value, lines: value.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)) })
  }
  const round = (n: number) => Number(n.toFixed(currency === 'VND' ? 0 : 2))
  const assigned =
    value?.lines.reduce(
      (sum, line) =>
        sum +
        (line.amountType === 'Fixed'
          ? line.value
          : line.amountType === 'Percentage' && total != null
            ? round((total * line.value) / 100)
            : 0),
      0,
    ) ?? 0
  const formatAmount = (amount: number) =>
    new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency }).format(amount)
  const lineAmount = (line: PaymentScheduleLine) =>
    total == null
      ? vi
        ? 'Chưa có tổng tiền'
        : 'Total unavailable'
      : formatAmount(
          line.amountType === 'Balance'
            ? total - assigned
            : line.amountType === 'Fixed'
              ? line.value
              : round((total * line.value) / 100),
        )
  return (
    <section
      className="payment-schedule-editor"
      aria-label={vi ? 'Điều kiện và lịch thanh toán' : 'Payment schedule terms'}
    >
      {!readOnly && showTemplates && (
        <label data-field-size="standard">
          <span>{vi ? 'Mẫu thanh toán' : 'Payment template'}</span>
          <select
            value=""
            onChange={(event) => {
              if (event.target.value) onChange(paymentScheduleTemplate(event.target.value, vi))
            }}
          >
            <option value="">{vi ? 'Chọn mẫu để thiết lập lịch' : 'Choose a schedule template'}</option>
            {paymentScheduleChoices(vi).map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {!value ? (
        <p>
          {vi
            ? 'Chọn Điều kiện thanh toán ở phần thông tin chung để tạo lịch. Chọn Tùy chỉnh nếu cần tự thiết lập các đợt.'
            : 'Choose Payment terms in the document header to create a schedule. Choose Custom to set up your own installments.'}
        </p>
      ) : (
        <>
          <label data-field-size="standard">
            <span>{vi ? 'Múi giờ tính hạn' : 'Deadline timezone'}</span>
            <select
              disabled={readOnly}
              value={value.timeZoneId}
              onChange={(event) => onChange({ ...value, timeZoneId: event.target.value })}
            >
              <option value="Asia/Ho_Chi_Minh">{vi ? 'Việt Nam (UTC+7)' : 'Vietnam (UTC+7)'}</option>
              <option value="UTC">UTC</option>
              {!['Asia/Ho_Chi_Minh', 'UTC'].includes(value.timeZoneId) && (
                <option value={value.timeZoneId}>{value.timeZoneId}</option>
              )}
            </select>
          </label>
          <div
            className="payment-schedule-lines"
            role="region"
            aria-label={vi ? 'Các đợt thanh toán' : 'Payment installments'}
            tabIndex={0}
          >
            {value.lines.map((line, index) => (
              <fieldset key={line.id} className="payment-schedule-line">
                <legend>
                  {vi ? 'Đợt' : 'Installment'} {index + 1}
                </legend>
                <div className="payment-schedule-line-fields">
                  <label data-field-size="text">
                    <span>{vi ? 'Tên đợt' : 'Label'}</span>
                    <input
                      disabled={readOnly}
                      required
                      maxLength={120}
                      value={line.label}
                      onChange={(event) => update(index, { label: event.target.value })}
                    />
                  </label>
                  <label data-field-size="standard">
                    <span>{vi ? 'Cách tính tiền' : 'Amount type'}</span>
                    <select
                      value={line.amountType}
                      disabled={readOnly || index === value.lines.length - 1}
                      onChange={(event) =>
                        update(index, { amountType: event.target.value as PaymentScheduleLine['amountType'], value: 0 })
                      }
                    >
                      <option value="Percentage">%</option>
                      <option value="Fixed">{currency}</option>
                      {index === value.lines.length - 1 && (
                        <option value="Balance">{vi ? 'Phần còn lại' : 'Balance'}</option>
                      )}
                    </select>
                  </label>
                  {line.amountType !== 'Balance' ? (
                    <label data-field-size="short">
                      <span>
                        {line.amountType === 'Percentage'
                          ? vi
                            ? 'Tỷ lệ (%)'
                            : 'Percentage'
                          : vi
                            ? 'Số tiền'
                            : 'Amount'}
                      </span>
                      <input
                        disabled={readOnly}
                        required
                        type="number"
                        min={line.amountType === 'Percentage' ? 0.000001 : currency === 'VND' ? 1 : 0.01}
                        max={line.amountType === 'Percentage' ? 100 : undefined}
                        step={line.amountType === 'Percentage' ? '0.000001' : currency === 'VND' ? '1' : '0.01'}
                        value={line.value}
                        onChange={(event) => update(index, { value: Number(event.target.value) })}
                      />
                    </label>
                  ) : (
                    <div className="payment-schedule-balance" data-field-size="short">
                      <span>{vi ? 'Số tiền còn lại' : 'Balance amount'}</span>
                      <output aria-live="polite">{lineAmount(line)}</output>
                    </div>
                  )}
                  <label className="payment-schedule-trigger" data-field-size="standard">
                    <span>{vi ? 'Mốc tính hạn' : 'Due trigger'}</span>
                    <select
                      disabled={readOnly}
                      value={line.trigger}
                      onChange={(event) =>
                        update(index, {
                          trigger: event.target.value as PaymentScheduleLine['trigger'],
                          dueOn: null,
                          days: 0,
                          requiredBeforeDelivery: false,
                        })
                      }
                    >
                      {['OrderConfirmed', 'FullReceipt', 'EachReceipt', 'FixedDate'].map((trigger) => (
                        <option key={trigger} value={trigger}>
                          {paymentTriggerLabel(trigger, vi)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <fieldset disabled={readOnly} className="payment-schedule-timing">
                    {line.trigger === 'FixedDate' ? (
                      <label data-field-size="short" htmlFor={`${id}-${line.id}-due-on`}>
                        <span>{vi ? 'Ngày đến hạn' : 'Due date'}</span>
                        <LocalizedDateInput
                          id={`${id}-${line.id}-due-on`}
                          required
                          dayFirst
                          value={line.dueOn ?? ''}
                          onChange={(date) => update(index, { dueOn: date || null })}
                        />
                      </label>
                    ) : (
                      <label data-field-size="short">
                        <span>{vi ? 'Sau số ngày' : 'Days after'}</span>
                        <input
                          required
                          type="number"
                          min={0}
                          max={3650}
                          step={1}
                          value={line.days}
                          onChange={(event) => update(index, { days: Number(event.target.value) })}
                        />
                      </label>
                    )}
                  </fieldset>
                </div>
                <div className="payment-schedule-line-footer">
                  <label
                    className="payment-schedule-check"
                    title={
                      vi ? 'Phải nhận đủ khoản này trước khi giao hàng' : 'Must receive this amount before shipment'
                    }
                  >
                    <input
                      type="checkbox"
                      checked={line.requiredBeforeDelivery}
                      disabled={readOnly || !['OrderConfirmed', 'FixedDate'].includes(line.trigger)}
                      onChange={(event) => update(index, { requiredBeforeDelivery: event.target.checked })}
                    />
                    <span>{vi ? 'Thu trước giao hàng' : 'Before shipment'}</span>
                  </label>
                  <div className="payment-schedule-line-total">
                    <span>{vi ? 'Số tiền đợt này' : 'Installment amount'}</span>
                    <output aria-live="polite">
                      <strong>{lineAmount(line)}</strong>
                    </output>
                  </div>
                  {!readOnly && index < value.lines.length - 1 && (
                    <button
                      type="button"
                      aria-label={`${vi ? 'Xóa đợt' : 'Remove installment'} ${index + 1}`}
                      onClick={() => onChange({ ...value, lines: value.lines.filter((_, i) => i !== index) })}
                    >
                      {vi ? 'Xóa đợt' : 'Remove installment'}
                    </button>
                  )}
                </div>
              </fieldset>
            ))}
          </div>
          {!readOnly && value.lines.length < 12 && (
            <button
              type="button"
              aria-describedby={`${id}-balance`}
              onClick={() =>
                onChange({
                  ...value,
                  lines: [
                    ...value.lines.slice(0, -1),
                    {
                      id: randomUuid(),
                      label: vi ? 'Đợt thanh toán' : 'Installment',
                      amountType: 'Percentage',
                      value: 10,
                      trigger: 'OrderConfirmed',
                      days: 7,
                      dueOn: null,
                      requiredBeforeDelivery: false,
                    },
                    value.lines[value.lines.length - 1],
                  ],
                })
              }
            >
              {vi ? 'Thêm đợt' : 'Add installment'}
            </button>
          )}
          <p id={`${id}-balance`} className="payment-schedule-help">
            {vi
              ? 'Đợt cuối nhận phần còn lại và chênh lệch làm tròn. Đổi lịch sau chốt đơn cần bên còn lại chấp thuận.'
              : 'The last installment receives the balance and rounding remainder. Changes after order acceptance require counterparty approval.'}
          </p>
          {total != null && assigned > total && (
            <p role="alert">{vi ? 'Tổng các đợt vượt giá trị đơn.' : 'Installments exceed the order amount.'}</p>
          )}
        </>
      )}
    </section>
  )
}
