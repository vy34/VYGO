import { Link } from 'react-router'

export default function MemberToolsAccess({ seller, vi }: { seller: boolean; vi: boolean }) {
  return (
    <section className="member-tools-panel member-tools-state">
      <p>
        {seller
          ? vi
            ? 'Dùng thử Member để xem yêu cầu chưa gửi báo giá và báo giá sắp hết hạn.'
            : 'Try Member to see unanswered requests and expiring quotes.'
          : vi
            ? 'Dùng thử Member để đặt các báo giá đã nhận cạnh nhau.'
            : 'Try Member to compare your received quotations side by side.'}
      </p>
      <Link to={`/plans?audience=${seller ? 'seller' : 'buyer'}`} className="member-tools-primary">
        {vi ? 'Xem gói Member' : 'View Member plan'}
      </Link>
    </section>
  )
}
