import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { request } from '../../../shared/api/client'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { salesError } from '../model/salesLabels'

type Debt = {
  orderId: string
  orderNumber: string
  buyerName: string
  sellerName: string
  currency: string
  overdueAmount: number
  overdueDays: number
  escalated: boolean
  cancellationSettlementPending: boolean
}
export default function CustomerDebtsPanel({ vi }: { vi: boolean }) {
  const [rows, setRows] = useState<Debt[] | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void request<Debt[]>('/api/v1/marketplace/operations/customer-debts', { signal: controller.signal })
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
          ? 'Các khoản trễ từ 30 ngày cần admin phối hợp với nhà cung cấp xử lý. Các đơn tự hủy còn tiền đã thu được theo dõi riêng để xử lý hoàn tiền.'
          : 'Debts overdue by 30 days require admin and supplier follow-up. Funds received on automatically cancelled orders remain visible for refund settlement.'}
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
        <p>{vi ? 'Không có khoản cần xử lý.' : 'No debts to review.'}</p>
      ) : (
        <div className="sales-grid">
          <table>
            <thead>
              <tr>
                <th>{vi ? 'Đơn hàng' : 'Order'}</th>
                <th>{vi ? 'Khách hàng' : 'Buyer'}</th>
                <th>{vi ? 'Nhà cung cấp' : 'Supplier'}</th>
                <th>{vi ? 'Số tiền' : 'Amount'}</th>
                <th>{vi ? 'Xử lý' : 'Action'}</th>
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
