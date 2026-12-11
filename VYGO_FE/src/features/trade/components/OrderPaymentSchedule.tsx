import { Link } from 'react-router'
import { useCallback, useState } from 'react'
import OrderBankPaymentDialog from './OrderBankPaymentDialog'
import type { SalesDoc } from '../api/salesTypes'
import { paymentTriggerLabel } from '../model/paymentSchedule'
import '../styles/payment-schedule.css'

export default function OrderPaymentSchedule({
  doc,
  base,
  vi,
  onDocChange,
}: {
  doc: SalesDoc
  base: string
  vi: boolean
  onDocChange: (doc: SalesDoc) => void
}) {
  const [payingKey, setPayingKey] = useState<string | null>(null)
  const closePayment = useCallback(() => setPayingKey(null), [])
  const schedule = doc.paymentSchedule
  const availableTotal = Math.max(0, (doc.money?.outstanding ?? 0) - (doc.money?.declaredPending ?? 0))
  const canRecordPayment =
    schedule?.active &&
    doc.allowedActions.includes('Create:Payment') &&
    !doc.completedAt &&
    !doc.holds.some((hold) => hold.active)
  const installments = schedule?.installments.map((row) => {
    const available = Math.min(row.outstanding - row.pending, availableTotal)
    const recordUrl =
      canRecordPayment && row.dueOn && available > 0
        ? `${base}?source=${doc.id}&kind=Payment&installmentKey=${encodeURIComponent(row.key)}&amount=${available}`
        : undefined
    return { row, recordUrl }
  })
  const money = (amount: number) =>
    new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: doc.currency }).format(amount)
  const date = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(vi ? 'vi-VN' : 'en-GB')
  return (
    <section className="order-payment-schedule" aria-label={vi ? 'Lịch thanh toán đơn hàng' : 'Order payment schedule'}>
      <h4>{vi ? 'Các đợt thanh toán' : 'Payment installments'}</h4>
      {!schedule?.terms ? (
        <p className="payment-schedule-help">
          {doc.paymentTerms || (vi ? 'Chưa có lịch thanh toán.' : 'No payment schedule yet.')}
        </p>
      ) : (
        <>
          {!schedule.active && (
            <p>
              {doc.state === 'Cancelled'
                ? vi
                  ? 'Đơn đã hủy, lịch này ngừng yêu cầu thanh toán.'
                  : 'Order cancelled; this schedule no longer requests payment.'
                : vi
                  ? 'Lịch dự kiến, có hiệu lực khi hai bên chốt đơn.'
                  : 'Proposed schedule, effective when both parties accept the order.'}
            </p>
          )}
          {schedule.active && schedule.due > 0 && (
            <p className="payment-schedule-due" data-overdue={schedule.overdue > 0}>
              {vi ? 'Cần thanh toán đến hạn' : 'Payment due'}: <strong>{money(schedule.due)}</strong>
              {schedule.overdue > 0 && (
                <>
                  {' '}
                  · {vi ? 'Quá hạn' : 'Overdue'}: {money(schedule.overdue)}
                </>
              )}
            </p>
          )}
          {schedule.deliveryPaymentOverridden && (
            <p className="payment-schedule-warning">
              {vi
                ? 'Đã được phép giao ngoại lệ. Nghĩa vụ thanh toán vẫn giữ nguyên.'
                : 'Delivery exception authorized. Payment obligations remain unchanged.'}
            </p>
          )}
          {schedule.beforeDeliveryOutstanding > 0 && (
            <p className="payment-schedule-warning">
              {vi ? 'Cần nhận thêm trước khi giao' : 'Required before shipment'}:{' '}
              <strong>{money(schedule.beforeDeliveryOutstanding)}</strong>
            </p>
          )}
          <div
            className="payment-installments-scroll"
            role="region"
            aria-label={vi ? 'Bảng các đợt thanh toán' : 'Payment installments table'}
            tabIndex={0}
          >
            <table className="payment-installments-table">
              <thead>
                <tr>
                  <th scope="col">{vi ? 'Đợt thanh toán' : 'Installment'}</th>
                  <th scope="col">{vi ? 'Hạn / điều kiện thanh toán' : 'Due date / terms'}</th>
                  <th scope="col" className="payment-installment-money">
                    {vi ? 'Số tiền' : 'Amount'}
                  </th>
                  <th scope="col" className="payment-installment-money">
                    {vi ? 'Đã trả' : 'Paid'}
                  </th>
                  <th scope="col" className="payment-installment-money">
                    {vi ? 'Còn lại' : 'Remaining'}
                  </th>
                  <th scope="col">{vi ? 'Trạng thái' : 'Status'}</th>
                </tr>
              </thead>
              <tbody>
                {installments?.map(({ row, recordUrl }, index) => {
                  const term = schedule.terms?.lines.find((line) => line.id === row.lineId)
                  const timing = row.dueOn
                    ? date(row.dueOn)
                    : `${paymentTriggerLabel(row.trigger, vi)}${term?.days ? ` + ${term.days} ${vi ? 'ngày' : 'days'}` : ''}`
                  const settled = row.outstanding <= 0
                  return (
                    <tr
                      key={row.key}
                      className="payment-installment"
                      data-settled={settled}
                      data-overdue={schedule.active && row.overdueDays > 0 && !settled}
                    >
                      <th scope="row">
                        <span className="payment-installment-name">
                          {index + 1}. {row.label}
                        </span>
                        {row.receipts.length > 0 && (
                          <div className="payment-installment-receipts">
                            {row.receipts.map((receipt, receiptIndex) => (
                              <span key={`${receipt.documentId}-${receiptIndex}`}>
                                {receipt.documentId ? (
                                  <Link to={`${base}/${receipt.documentId}`}>{receipt.number}</Link>
                                ) : vi ? (
                                  'Khoản thu trước đây'
                                ) : (
                                  'Previous receipt'
                                )}
                                {receipt.paidOn ? ` · ${date(receipt.paidOn)}` : ''}
                              </span>
                            ))}
                          </div>
                        )}
                      </th>
                      <td className="payment-installment-timing">
                        {timing}
                        {row.requiredBeforeDelivery && !settled && (
                          <small>{vi ? 'Cần trả đủ trước khi giao hàng' : 'Required before shipment'}</small>
                        )}
                      </td>
                      <td className="payment-installment-money">{money(row.amount)}</td>
                      <td className="payment-installment-money">{money(row.received)}</td>
                      <td className="payment-installment-money">
                        <strong>{money(row.outstanding)}</strong>
                      </td>
                      <td>
                        {schedule.active && !settled && row.pending < row.outstanding && row.dueOn && (
                          <small className="payment-installment-state">
                            {row.overdueDays > 0
                              ? `${vi ? 'Quá hạn' : 'Overdue'} ${row.overdueDays} ${vi ? 'ngày' : 'days'}`
                              : row.dueOn === schedule.today
                                ? vi
                                  ? 'Đến hạn hôm nay'
                                  : 'Due today'
                                : vi
                                  ? 'Chưa đến hạn · Có thể trả sớm'
                                  : 'Not due · Early payment available'}
                          </small>
                        )}
                        {schedule.active && row.pending > 0 && row.pending < row.outstanding && (
                          <small>
                            {vi ? 'Chờ xác nhận' : 'Awaiting confirmation'}: {money(row.pending)}
                          </small>
                        )}
                        {doc.state === 'Cancelled' ? (
                          <span>{vi ? 'Đã hủy' : 'Cancelled'}</span>
                        ) : settled ? (
                          <strong className="payment-installment-paid">{vi ? 'Đã thanh toán' : 'Paid'}</strong>
                        ) : row.pending >= row.outstanding ? (
                          <span>{vi ? 'Chờ xác nhận' : 'Awaiting confirmation'}</span>
                        ) : doc.currency === 'VND' ? (
                          <button
                            type="button"
                            className="payment-installment-pay"
                            data-tone="primary"
                            disabled={!recordUrl}
                            title={
                              !row.dueOn
                                ? vi
                                  ? 'Chờ mốc thanh toán theo điều kiện đã chốt'
                                  : 'Waiting for the agreed payment milestone'
                                : undefined
                            }
                            onClick={() => setPayingKey(row.key)}
                          >
                            {vi ? 'Thanh toán' : 'Pay'}
                          </button>
                        ) : recordUrl ? (
                          <Link className="payment-installment-action" to={recordUrl}>
                            {vi ? 'Ghi nhận thanh toán' : 'Record payment'}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {payingKey && (
        <OrderBankPaymentDialog
          doc={doc}
          installmentKey={payingKey}
          recordUrl={installments?.find(({ row }) => row.key === payingKey)?.recordUrl}
          vi={vi}
          onClose={closePayment}
          onPaid={onDocChange}
        />
      )}
    </section>
  )
}
