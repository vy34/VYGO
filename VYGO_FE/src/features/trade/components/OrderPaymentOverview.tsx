import type { SalesDoc } from '../api/salesTypes'
import { paymentTriggerLabel } from '../model/paymentSchedule'

export default function OrderPaymentOverview({ doc, vi }: { doc: SalesDoc; vi: boolean }) {
  if (!doc.money) return null
  const totals = doc.money
  const discount = totals.lateShipmentDiscount ?? 0
  const paidPercent =
    totals.expected > 0
      ? Math.min(
          totals.outstanding > 0 ? 99 : 100,
          Math.max(0, Math.round((totals.netReceived / totals.expected) * 100)),
        )
      : 0
  const installments = doc.paymentSchedule?.active
    ? doc.paymentSchedule.installments.filter((row) => row.outstanding > 0)
    : []
  const next = installments.find((row) => row.dueOn && row.dueOn <= doc.paymentSchedule!.today) ?? installments[0]
  const nextTerm = doc.paymentSchedule?.terms?.lines.find((line) => line.id === next?.lineId)
  const money = (amount: number) =>
    new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: doc.currency }).format(amount)
  const status =
    doc.state === 'Cancelled'
      ? vi
        ? 'Đơn đã hủy'
        : 'Order cancelled'
      : totals.outstanding <= 0
        ? vi
          ? 'Đã thanh toán đủ'
          : 'Paid in full'
        : totals.netReceived > 0
          ? vi
            ? 'Đã thanh toán một phần'
            : 'Partially paid'
          : vi
            ? 'Chưa thanh toán'
            : 'Unpaid'
  return (
    <section className="order-money-overview" aria-label={vi ? 'Thanh toán đơn hàng' : 'Order payment'}>
      <h4 className="order-payment-status" data-paid={doc.state !== 'Cancelled' && totals.outstanding <= 0}>
        {status}
      </h4>
      {discount > 0 && (
        <p className="order-payment-note">
          {vi ? 'Giảm 10% do đơn trước giao trễ' : '10% discount for a previous late shipment'}{' '}
          <strong>−{money(discount)}</strong>
        </p>
      )}
      <dl className="order-money-primary">
        <div>
          <dt>{vi ? 'Tổng cần thanh toán' : 'Total payable'}</dt>
          <dd>{money(totals.expected)}</dd>
        </div>
        <div>
          <dt>{vi ? 'Đã thanh toán' : 'Paid'}</dt>
          <dd>{money(totals.netReceived)}</dd>
        </div>
        <div>
          <dt>{vi ? 'Còn phải trả' : 'Remaining'}</dt>
          <dd>{money(totals.outstanding)}</dd>
        </div>
      </dl>
      {totals.expected > 0 && (
        <div className="order-payment-progress">
          <div>
            <span>{vi ? 'Tiến độ thanh toán' : 'Payment progress'}</span>
            <strong>{paidPercent}%</strong>
          </div>
          <progress max={100} value={paidPercent} aria-label={vi ? 'Tiến độ thanh toán' : 'Payment progress'} />
        </div>
      )}
      {next && (
        <p className="order-payment-next">
          <strong>
            {vi ? 'Khoản tiếp theo' : 'Next payment'}: {next.label} · {money(next.outstanding)}
          </strong>
          <span>
            {next.pending >= next.outstanding
              ? vi
                ? 'Đã khai báo, chờ người bán xác nhận'
                : 'Declared, awaiting seller confirmation'
              : next.dueOn
                ? `${vi ? 'Hạn thanh toán' : 'Due'}: ${new Date(`${next.dueOn}T00:00:00`).toLocaleDateString(vi ? 'vi-VN' : 'en-GB')}`
                : `${paymentTriggerLabel(next.trigger, vi)}${nextTerm?.days ? ` + ${nextTerm.days} ${vi ? 'ngày' : 'days'}` : ''}`}
          </span>
        </p>
      )}
      {totals.declaredPending > 0 && (
        <p className="order-payment-note">
          {vi ? 'Chờ người bán xác nhận' : 'Awaiting seller confirmation'}:{' '}
          <strong>{money(totals.declaredPending)}</strong>
        </p>
      )}
      {totals.refunded > 0 && (
        <p className="order-payment-note">
          {vi ? 'Đã hoàn tiền' : 'Refunded'}: <strong>{money(totals.refunded)}</strong>
        </p>
      )}
      {totals.overpaid > 0 && (
        <p className="order-payment-note">
          {doc.state === 'Cancelled'
            ? vi
              ? 'Tiền đã thu chờ xử lý'
              : 'Received funds awaiting settlement'
            : vi
              ? 'Thanh toán dư'
              : 'Overpaid'}
          : <strong>{money(totals.overpaid)}</strong>
        </p>
      )}
    </section>
  )
}
