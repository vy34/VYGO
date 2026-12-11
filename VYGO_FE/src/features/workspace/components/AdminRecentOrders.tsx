import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { MarketplaceOrder as Order } from '../../trade/api/marketplaceApi'
import { marketplaceOrderStatusLabel } from '../../trade/model/marketplaceOrderStatus'
import { orderGroup } from '../model/adminOverview'

type Props = { orders: Order[] | null; locale: string; vi: boolean; unavailable: string }

/** The five most recently created marketplace orders. */
export default function AdminRecentOrders({ orders, locale, vi, unavailable }: Props) {
  const recent = [...(orders ?? [])].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 5)
  return (
    <section className="ad-panel ad-recent" aria-labelledby="ad-recent-title">
      <header className="ad-panel-heading">
        <div>
          <h2 id="ad-recent-title">{vi ? 'Đơn hàng gần đây' : 'Recent orders'}</h2>
          <p>{vi ? '5 đơn được tạo gần nhất trên sàn' : 'The 5 most recently created orders'}</p>
        </div>
        <Link to="/admin/orders">
          {vi ? 'Xem tất cả' : 'View all'}
          <OverviewIcon name="arrow" size={15} />
        </Link>
      </header>
      <div
        className="ad-table-scroll"
        role="region"
        aria-label={vi ? 'Bảng đơn hàng gần đây' : 'Recent orders table'}
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              {(vi
                ? ['Đơn hàng', 'Người mua / Người bán', 'Ngày tạo', 'Trạng thái']
                : ['Order', 'Buyer / Seller', 'Created', 'Status']
              ).map((label) => (
                <th key={label}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {recent.map((order) => (
              <tr key={order.id}>
                <td>
                  <Link to={`/admin/orders/${order.id}`}>{order.number}</Link>
                </td>
                <td>
                  <strong>{order.buyerName}</strong>
                  <small>{order.sellerName}</small>
                </td>
                <td>
                  <time dateTime={order.createdAt}>{new Date(order.createdAt).toLocaleDateString(locale)}</time>
                </td>
                <td>
                  <span className="ad-badge" data-group={orderGroup(order)}>
                    {marketplaceOrderStatusLabel(order, vi)}
                  </span>
                </td>
              </tr>
            ))}
            {(!orders || orders.length === 0) && (
              <tr>
                <td colSpan={4} className="ad-table-empty">
                  {orders
                    ? vi
                      ? 'Chưa có đơn hàng. Các giao dịch mới sẽ xuất hiện tại đây.'
                      : 'No orders yet. New transactions will appear here.'
                    : unavailable}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
