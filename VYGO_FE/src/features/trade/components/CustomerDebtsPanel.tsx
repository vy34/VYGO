import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import ListCount from '../../../shared/components/tables/ListCount'
import { marketplaceApi } from '../api/marketplaceApi'
import type { CustomerDebt } from '../api/marketplaceApi'
import { formatMoney } from '../model/money'
import { salesError } from '../model/salesLabels'

function debtStatus(row: CustomerDebt, vi: boolean) {
  if (row.cancellationSettlementPending) {
    return {
      state: 'Cancelled',
      label: vi ? 'Đã hủy · Chờ xử lý tiền đã thu' : 'Cancelled · Funds awaiting settlement',
    }
  }
  const overdue = vi
    ? `Quá hạn ${row.overdueDays} ngày`
    : `Overdue by ${row.overdueDays} ${row.overdueDays === 1 ? 'day' : 'days'}`
  return row.escalated
    ? { state: 'Escalated', label: `${overdue} · ${vi ? 'Cần admin xử lý' : 'Admin follow-up required'}` }
    : { state: 'Overdue', label: overdue }
}

export default function CustomerDebtsPanel({ vi }: { vi: boolean }) {
  const [rows, setRows] = useState<CustomerDebt[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    void marketplaceApi
      .customerDebts(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setRows(value)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(salesError(e, vi))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [vi, retry])

  return (
    <section className="sales-register customer-debts" aria-labelledby="customer-debts-title">
      <h2 id="customer-debts-title">{vi ? 'Công nợ khách hàng' : 'Customer debts'}</h2>
      <p className="customer-debts-note">
        {vi
          ? 'Số tiền còn thiếu được ghi nhận là nợ quá hạn ngay khi hết ngày đến hạn. Với đơn đã gửi hàng, mốc quá hạn 30 ngày dùng để thông báo admin phối hợp với nhà cung cấp. Tiền đã thu trên đơn tự hủy được theo dõi để hoàn trả.'
          : 'Unpaid amounts appear here as soon as the payment due date has passed. For shipped orders, 30 days overdue triggers an admin notification for supplier follow-up. Funds received on automatically cancelled orders are tracked for refund.'}
      </p>
      <div className="sales-toolbar">
        <button type="button" disabled={loading} onClick={() => setRetry((n) => n + 1)}>
          <OverviewIcon name="refresh" size={16} />
          {vi ? 'Tải lại' : 'Reload'}
        </button>
        {(!error || rows) && <ListCount total={rows?.length} shown={rows?.length} />}
      </div>
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      <div
        className="sales-grid"
        aria-busy={loading}
        aria-label={vi ? 'Bảng công nợ khách hàng' : 'Customer debt table'}
        role="region"
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              <th scope="col">{vi ? 'Đơn hàng' : 'Order'}</th>
              <th scope="col">{vi ? 'Khách hàng' : 'Buyer'}</th>
              <th scope="col">{vi ? 'Nhà cung cấp' : 'Supplier'}</th>
              <th scope="col" className="sales-number">
                {vi ? 'Số tiền' : 'Amount'}
              </th>
              <th scope="col">{vi ? 'Trạng thái' : 'Status'}</th>
            </tr>
          </thead>
          <tbody>
            {rows?.length ? (
              rows.map((row) => {
                const status = debtStatus(row, vi)
                return (
                  <tr key={row.orderId}>
                    <td>
                      <Link to={`/admin/orders/${row.orderId}`}>{row.orderNumber}</Link>
                    </td>
                    <td>{row.buyerName}</td>
                    <td>{row.sellerName}</td>
                    <td className="sales-number">{formatMoney(row.overdueAmount, row.currency, vi)}</td>
                    <td>
                      <span className="sales-state" data-state={status.state}>
                        {status.label}
                      </span>
                    </td>
                  </tr>
                )
              })
            ) : (
              <tr>
                <td colSpan={5} className="customer-debts-message">
                  {loading
                    ? vi
                      ? 'Đang tải công nợ…'
                      : 'Loading customer debts…'
                    : error
                      ? vi
                        ? 'Chưa tải được công nợ. Vui lòng thử lại.'
                        : 'Could not load customer debts. Please retry.'
                      : vi
                        ? 'Không có khoản quá hạn hoặc khoản hoàn tiền chờ xử lý.'
                        : 'No overdue payments or pending refunds.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
