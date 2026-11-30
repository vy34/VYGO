import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { marketplaceApi } from '../api/marketplaceApi'
import type { CustomerDebt } from '../api/marketplaceApi'
import { salesError } from '../model/salesLabels'

export default function CustomerDebtsPanel({ vi }: { vi: boolean }) {
  const [rows, setRows] = useState<CustomerDebt[] | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void marketplaceApi
      .customerDebts(controller.signal)
      .then(setRows)
      .catch((e) => {
        if (!controller.signal.aborted) setError(salesError(e, vi))
      })
    return () => controller.abort()
  }, [vi, retry])
  return (
    <section className="sales-tab-content">
      <h2>{vi ? 'Công nợ khách hàng' : 'Customer debts'}</h2>
      <p>
        {vi
          ? 'Số tiền còn thiếu được ghi nhận là nợ quá hạn ngay khi hết ngày đến hạn. Với đơn đã gửi hàng, mốc quá hạn 30 ngày dùng để thông báo admin phối hợp với nhà cung cấp. Tiền đã thu trên đơn tự hủy được theo dõi để hoàn trả.'
          : 'Unpaid amounts appear here as soon as the payment due date has passed. For shipped orders, 30 days overdue triggers an admin notification for supplier follow-up. Funds received on automatically cancelled orders are tracked for refund.'}
      </p>
      <button
        type="button"
        onClick={() => {
          setError('')
          setRetry((n) => n + 1)
        }}
      >
        {vi ? 'Tải lại' : 'Reload'}
      </button>
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {rows === null ? (
        <p>{vi ? 'Đang tải…' : 'Loading…'}</p>
      ) : rows.length === 0 ? (
        <p>{vi ? 'Không có khoản quá hạn hoặc khoản hoàn tiền chờ xử lý.' : 'No overdue payments or pending refunds.'}</p>
      ) : (
        <div className="sales-grid">
          <table>
            <thead>
              <tr>
                <th>{vi ? 'Đơn hàng' : 'Order'}</th>
                <th>{vi ? 'Khách hàng' : 'Buyer'}</th>
                <th>{vi ? 'Nhà cung cấp' : 'Supplier'}</th>
                <th>{vi ? 'Số tiền' : 'Amount'}</th>
                <th>{vi ? 'Trạng thái' : 'Status'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.orderId}>
                  <td>
                    <Link to={`/admin/orders/${row.orderId}`}>{row.orderNumber}</Link>
                  </td>
                  <td>{row.buyerName}</td>
                  <td>{row.sellerName}</td>
                  <td>
                    {new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', {
                      style: 'currency',
                      currency: row.currency,
                    }).format(row.overdueAmount)}
                  </td>
                  <td>
                    {row.cancellationSettlementPending
                      ? vi
                        ? 'Đã hủy · Chờ xử lý tiền đã thu'
                        : 'Cancelled · Funds awaiting settlement'
                      : `${vi ? 'Quá hạn' : 'Overdue'} ${row.overdueDays} ${vi ? 'ngày' : 'days'}${row.escalated ? (vi ? ' · Cần admin xử lý' : ' · Admin follow-up required') : ''}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
