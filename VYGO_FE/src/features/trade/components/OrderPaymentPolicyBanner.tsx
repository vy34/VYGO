import { Link } from 'react-router'
import type { SalesDoc } from '../api/salesTypes'

export default function OrderPaymentPolicyBanner({ doc, base, vi }: { doc: SalesDoc; base: string; vi: boolean }) {
  const policy = doc.paymentPolicy
  const restriction = doc.buyerPaymentRestriction
  return (
    <>
      {policy?.cancellationSettlementPending && (
        <p className="payment-policy-alert" role="status">
          {vi
            ? 'Đơn đã tự hủy vì quá hạn trước gửi hàng. Tiền đã thu đang chờ xử lý; xem tab Thanh toán để theo dõi và hoàn tiền.'
            : 'Automatically cancelled for overdue payment before shipment. Received funds await settlement; use the Payment tab to review and refund.'}
        </p>
      )}
      {policy?.shipmentBlocked && (
        <p className="payment-policy-alert" role="status">
          {vi
            ? 'Có khoản thanh toán quá hạn. Tạm dừng giao tiếp; hàng đã gửi và công nợ vẫn được giữ nguyên.'
            : 'An installment is overdue. Further shipments are paused; goods already sent and outstanding debt remain on record.'}
        </p>
      )}
      {policy?.disputed && (
        <p className="payment-policy-alert">
          {vi
            ? 'Đang có vụ việc hoặc tạm dừng xử lý. Tự hủy và hạn chế mua do đơn này tạm ngừng đến khi xử lý xong.'
            : 'An open dispute or hold pauses automatic cancellation and purchasing restrictions caused by this order.'}
        </p>
      )}
      {restriction?.creditBlocked && (
        <p className="payment-policy-alert" role="status">
          {restriction.newOrdersBlocked
            ? vi
              ? 'Đang bị chặn đơn mới với nhà cung cấp này do công nợ quá hạn từ 8 ngày.'
              : 'New orders with this supplier are blocked because debt is overdue by at least 8 days.'
            : vi
              ? 'Tạm ngừng mua trả chậm với nhà cung cấp này. Đơn mới phải thanh toán đầy đủ trước giao.'
              : 'Credit purchases with this supplier are paused. New orders must be fully prepaid before shipment.'}{' '}
          {restriction.debtOrderId && (
            <Link to={`${base}/${restriction.debtOrderId}?tab=payment`}>{restriction.debtOrderNumber}</Link>
          )}
        </p>
      )}
      {policy?.escalated && (
        <p className="payment-policy-alert">
          {vi
            ? 'Khoản nợ trễ từ 30 ngày, cần nhà cung cấp và admin phối hợp xử lý.'
            : 'This debt is overdue by at least 30 days and requires supplier and admin follow-up.'}
        </p>
      )}
    </>
  )
}
