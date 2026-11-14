import OverviewIcon from '../../shared/components/OverviewIcon'
import type { Supplier } from './suppliersApi'

export default function SupplierActivity({ activity, vi }: { activity: Supplier['activity']; vi: boolean }) {
  const locale = vi ? 'vi-VN' : 'en-US'
  const customers = [...(activity?.customers ?? [])].sort((a, b) => b.completedCount - a.completedCount).slice(0, 5)
  return <aside className="sd-activity" aria-labelledby="supplier-activity-heading">
    <div className="sd-section-kicker"><OverviewIcon name="handshake" size={18} />{vi ? 'GHI NHẬN TRÊN VYGO' : 'RECORDED ON VYGO'}</div>
    <h2 id="supplier-activity-heading">{vi ? 'Hoạt động giao dịch' : 'Trading activity'}</h2>
    {activity && <dl className="sd-activity-stats">
      <div><dt>{vi ? 'Yêu cầu báo giá trong 90 ngày' : 'Quote requests in the last 90 days'}</dt><dd>{activity.recentInquiryCount.toLocaleString(locale)}</dd></div>
      <div><dt>{vi ? 'Giao dịch hai bên xác nhận hoàn tất' : 'Trades confirmed complete by both parties'}</dt><dd>{activity.completedCount.toLocaleString(locale)}</dd></div>
    </dl>}
    <div className="sd-activity-customers">
      <h3>{vi ? 'Khách hàng tiêu biểu' : 'Top customers'}</h3>
      {customers.length ? <ul>{customers.map((customer, index) => <li key={index}>
        <span className="sd-customer-monogram" aria-hidden="true">{customer.name.trim().charAt(0).toLocaleUpperCase(locale)}</span>
        <div className="sd-customer-info"><strong>{customer.name}</strong>
          <span>{vi ? `${customer.completedCount.toLocaleString(locale)} giao dịch hoàn tất` : `${customer.completedCount.toLocaleString(locale)} completed ${customer.completedCount === 1 ? 'trade' : 'trades'}`}</span>
        </div>
      </li>)}</ul> : <p className="sd-activity-note">{!activity?.customers
        ? (vi ? 'Danh sách khách hàng hiện chưa khả dụng.' : 'The customer list is currently unavailable.')
        : (vi ? 'Chưa có khách hàng có giao dịch hoàn tất.' : 'No customers with completed trades yet.')}</p>}
    </div>
  </aside>
}
