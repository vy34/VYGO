import { Link } from 'react-router'
import type { SalesDoc } from '../api/salesApi'
import { paymentTriggerLabel } from '../model/paymentSchedule'
import '../styles/payment-schedule.css'

export default function OrderPaymentSchedule({ doc, base, vi }: { doc: SalesDoc; base: string; vi: boolean }) {
  const schedule = doc.paymentSchedule
  const money = (amount: number) => new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: doc.currency }).format(amount)
  const date = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(vi ? 'vi-VN' : 'en-GB')
  return <section className="order-payment-schedule" aria-label={vi ? 'Lịch thanh toán đơn hàng' : 'Order payment schedule'}>
    <h4>{vi ? 'Các đợt thanh toán' : 'Payment installments'}</h4>
    {!schedule?.terms ? <p className="payment-schedule-help">{doc.paymentTerms || (vi ? 'Chưa có lịch thanh toán.' : 'No payment schedule yet.')}</p> : <>
      {!schedule.active && <p>{vi ? 'Lịch dự kiến, có hiệu lực khi hai bên chốt đơn.' : 'Proposed schedule, effective when both parties accept the order.'}</p>}
      {schedule.active && schedule.due > 0 && <p className="payment-schedule-due" data-overdue={schedule.overdue > 0}>{vi ? 'Cần thanh toán đến hạn' : 'Payment due'}: <strong>{money(schedule.due)}</strong>{schedule.overdue > 0 && <> · {vi ? 'Quá hạn' : 'Overdue'}: {money(schedule.overdue)}</>}</p>}
      {schedule.deliveryPaymentOverridden && <p className="payment-schedule-warning">{vi ? 'Đã được phép giao ngoại lệ. Nghĩa vụ thanh toán vẫn giữ nguyên.' : 'Delivery exception authorized. Payment obligations remain unchanged.'}</p>}
      {schedule.beforeDeliveryOutstanding > 0 && <p className="payment-schedule-warning">{vi ? 'Cần nhận thêm trước khi giao' : 'Required before shipment'}: <strong>{money(schedule.beforeDeliveryOutstanding)}</strong></p>}
      <ol className="payment-installments">{schedule.installments.map((row, index) => {
        const available = Math.min(Math.max(0, row.outstanding - row.pending), Math.max(0, (doc.money?.outstanding ?? 0) - (doc.money?.declaredPending ?? 0)))
        const term = schedule.terms?.lines.find(line => line.id === row.lineId)
        const timing = row.dueOn ? `${vi ? 'Hạn thanh toán' : 'Due'}: ${date(row.dueOn)}` : `${paymentTriggerLabel(row.trigger, vi)}${term?.days ? ` + ${term.days} ${vi ? 'ngày' : 'days'}` : ''}`
        const settled = row.outstanding <= 0
        const state = settled ? (vi ? 'Đã trả đủ' : 'Paid') : !schedule.active ? (vi ? 'Dự kiến' : 'Planned') : row.overdueDays > 0 ? `${vi ? 'Quá hạn' : 'Overdue'} ${row.overdueDays} ${vi ? 'ngày' : 'days'}` : row.pending >= row.outstanding ? (vi ? 'Chờ xác nhận' : 'Awaiting confirmation') : row.dueOn && row.dueOn <= schedule.today ? (vi ? 'Đến hạn' : 'Due') : (vi ? 'Chưa đến hạn' : 'Not due')
        return <li key={row.key} className="payment-installment" data-settled={settled} data-overdue={schedule.active && row.overdueDays > 0 && !settled}>
          <span className="payment-installment-step" aria-hidden="true">{settled ? '✓' : index + 1}</span>
          <div className="payment-installment-content">
            <header><strong>{row.label}</strong><span className="payment-installment-state">{state}</span></header>
            <p className="payment-installment-timing">{timing}{row.requiredBeforeDelivery && !settled && <> · {vi ? 'Cần trả đủ trước khi giao hàng' : 'Required before shipment'}</>}</p>
            <div className="payment-installment-amounts"><span>{vi ? 'Số tiền' : 'Amount'} <strong>{money(row.amount)}</strong></span>{!settled && <><span>{vi ? 'Đã trả' : 'Paid'} <strong>{money(row.received)}</strong></span><span>{vi ? 'Còn lại' : 'Remaining'} <strong>{money(row.outstanding)}</strong></span></>}</div>
            {row.pending > 0 && <p className="payment-installment-pending">{vi ? 'Chờ người bán xác nhận' : 'Awaiting seller confirmation'}: <strong>{money(row.pending)}</strong></p>}
            {schedule.active && available > 0 && doc.allowedActions.includes('Create:Payment') && <Link className="payment-installment-action" to={`${base}?source=${doc.id}&kind=Payment&installmentKey=${encodeURIComponent(row.key)}&amount=${available}`}>{vi ? doc.isBuyer ? 'Tôi đã chuyển tiền' : 'Ghi nhận tiền đã nhận' : doc.isBuyer ? 'I have paid' : 'Record received funds'}</Link>}
            {row.receipts.length > 0 && <div className="payment-installment-receipts">{row.receipts.map((receipt, receiptIndex) => <span key={`${receipt.documentId}-${receiptIndex}`}>{receipt.documentId ? <Link to={`${base}/${receipt.documentId}`}>{receipt.number}</Link> : (vi ? 'Khoản thu trước đây' : 'Previous receipt')}{receipt.paidOn ? ` · ${date(receipt.paidOn)}` : ''}</span>)}</div>}
          </div>
        </li>
      })}</ol>
    </>}
  </section>
}
