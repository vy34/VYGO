import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { workspacePath } from '../features/auth/authApi'
import { useLocale } from '../shared/i18n/LocaleProvider'
import { plansMessages } from '../shared/i18n/plansMessages'
import './plans.css'
import MemberPanel from '../features/trade/MemberPanel'

export default function PlansPage() {
  const { locale } = useLocale(); const t = plansMessages[locale]
  const { user, loading } = useAuth()
  const [params, setParams] = useSearchParams()
  const audience = params.get('audience') === 'buyer' ? 'buyer' : params.get('audience') === 'seller' ? 'seller'
    : user?.roles.includes('Buyer') && !user.roles.includes('Seller') ? 'buyer' : 'seller'
  const startPath = user ? workspacePath(user) : '/register?role=' + (audience === 'seller' ? 'Seller' : 'Buyer')
  const vi = locale === 'vi'
  const benefits = audience === 'buyer'
    ? [vi ? ['Lưu nhu cầu tìm nguồn hàng', 'Tìm theo ngành hàng và cấp xác minh, có lý do phù hợp', 'Xem và gửi RFQ theo hạn mức Free', 'Theo dõi phản hồi từ Seller'] : ['Save sourcing needs', 'Match by category and trust, with reasons', 'Send RFQs within your Free allowance', 'Track seller responses'],
      vi ? ['Tối đa 20 gợi ý thay vì 5', 'Thêm so sánh MOQ, năng lực và thị trường tự khai', 'Hạn mức RFQ cao hơn', 'Dùng thử mô phỏng trong 30 ngày'] : ['Up to 20 matches instead of 5', 'Compare declared MOQ, capacity and markets', 'Higher RFQ allowance', '30-day demo access']]
    : [vi ? ['Tạo và công khai gian hàng, sản phẩm', 'Nộp bằng chứng, theo dõi L1/L2', 'Nhận, phản hồi và quản lý RFQ', 'Thông tin xác minh có phạm vi và thời hạn'] : ['Create and publish a storefront and products', 'Submit evidence and track L1/L2', 'Receive, respond to and manage RFQs', 'Verification includes scope and validity'],
      vi ? ['Ưu tiên trong cùng cấp xác minh khi matching', 'Dùng thử mô phỏng trong 30 ngày', 'Cấp L2 vẫn cần Admin kiểm tra bằng chứng'] : ['Matching priority within the same trust level', '30-day demo access', 'L2 still requires Admin review of evidence']]
  return <div className="plans-page"><div className="overview-container">
    <h1 className="sr-only">{t.nav}</h1>
    <div className="plans-audience" role="group" aria-label={t.audience}>{(['seller', 'buyer'] as const).map(role => <button key={role} type="button" aria-pressed={audience === role} onClick={() => setParams({ audience: role })}>{t[role]}</button>)}</div>
    <div className="plans-grid">
      <article className="plan-card plan-basic" aria-labelledby="plan-basic-title">
        <div className="plan-card-top"><h2 id="plan-basic-title">Free</h2><span className="plan-status is-available">{t.available}</span></div>
        <h3 className="plan-headline">{t.basicTitle}</h3><p className="plan-description">{t.descriptions[audience][0]}</p>
        <Link className="plan-cta" to={startPath} aria-disabled={loading} onClick={event => { if (loading) event.preventDefault() }}>{user ? t.workspace : t.start}</Link>
        <div className="plan-price"><div className="plan-price-line"><span className="plan-price-amount"><sup>₫</sup><strong>0</strong></span><span className="plan-price-period">{t.perMonth}</span></div><span>{t.basicPriceNote}</span></div>
        <div className="plan-benefits"><ul>{benefits[0].map(feature => <li key={feature}>{feature}</li>)}</ul></div>
      </article>
      <article className="plan-card plan-member" aria-labelledby="plan-member-title">
        <div className="plan-card-top"><h2 id="plan-member-title">Member · DEMO</h2><span className="plan-status">{vi ? 'Mô phỏng' : 'Demo'}</span></div>
        <h3 className="plan-headline">{t.memberTitle}</h3><p className="plan-description">{t.descriptions[audience][1]}</p>
        <div className="plan-price"><strong>{vi ? 'Dùng thử miễn phí · 30 ngày' : 'Free demo · 30 days'}</strong></div>
        <div className="plan-benefits"><ul>{benefits[1].map(feature => <li key={feature}>{feature}</li>)}</ul></div>
        <MemberPanel key={user?.id ?? 'guest'} activation />
      </article>
    </div>
    <p className="plans-pricing-note">{vi ? 'Hạn mức hiện tại được hiển thị theo tài khoản. Lượt RFQ tính theo tháng UTC; Member không thay đổi cấp xác minh. Provider/referral và báo cáo AI Risk chưa được mở.' : 'Your account shows its current allowance. RFQs are counted by UTC calendar month. Member does not change trust levels. Provider referrals and AI Risk reports are not available yet.'}</p>
  </div></div>
}
