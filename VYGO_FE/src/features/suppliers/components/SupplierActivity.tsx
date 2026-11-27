import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { Supplier } from '../api/suppliersApi'

export default function SupplierActivity({ activity, vi }: { activity: Supplier['activity']; vi: boolean }) {
  const locale = vi ? 'vi-VN' : 'en-US'
  const customers = [...(activity?.customers ?? [])].sort((a, b) => b.completedCount - a.completedCount).slice(0, 5)
  return (
    <aside className="sd-activity" aria-labelledby="supplier-activity-heading">
      <div className="sd-activity-heading">
        <h2 id="supplier-activity-heading">
          {vi ? (
            <>
              Khách hàng <em>tiêu biểu</em>
            </>
          ) : (
            <>
              Featured <em>customers</em>
            </>
          )}
        </h2>
        <OverviewIcon name="sprout" size={28} />
      </div>
      <div className="sd-activity-customers">
        {customers.length ? (
          <ul>
            {customers.map((customer, index) => (
              <li key={index}>
                <span
                  className={`sd-customer-monogram${customer.avatarDataUrl ? ' has-image' : ''}`}
                  aria-hidden="true"
                >
                  {customer.avatarDataUrl ? (
                    <img src={customer.avatarDataUrl} alt="" loading="lazy" />
                  ) : (
                    customer.name.trim().charAt(0).toLocaleUpperCase(locale)
                  )}
                </span>
                <div className="sd-customer-info">
                  <strong>{customer.name}</strong>
                  <span>
                    {vi
                      ? `${customer.completedCount.toLocaleString(locale)} giao dịch hoàn tất`
                      : `${customer.completedCount.toLocaleString(locale)} completed ${customer.completedCount === 1 ? 'trade' : 'trades'}`}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sd-activity-note">
            {!activity?.customers
              ? vi
                ? 'Danh sách khách hàng hiện chưa khả dụng.'
                : 'The customer list is currently unavailable.'
              : vi
                ? 'Chưa có khách hàng có giao dịch hoàn tất.'
                : 'No customers with completed trades yet.'}
          </p>
        )}
      </div>
    </aside>
  )
}
