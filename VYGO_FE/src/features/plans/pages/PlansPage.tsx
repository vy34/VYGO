import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { workspacePath } from '../../auth/api/authApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { plansMessages } from '../../../shared/i18n/plansMessages'
import '../styles/plans.css'
import MemberPanel from '../../trade/components/MemberPanel'

function PlanIcon({ kind }: { kind: 'check' | 'leaf' | 'spark' | 'shield' | 'plus' }) {
  const paths = {
    check: <path d="m5 12 4 4L19 6" />,
    leaf: (
      <>
        <path d="M20 4c0 10-4 15-10 15a6 6 0 0 1-6-6C4 7 10 4 20 4Z" />
        <path d="M4 21 15 10" />
      </>
    ),
    spark: (
      <>
        <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z" />
      </>
    ),
    shield: (
      <>
        <path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
  }
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[kind]}
    </svg>
  )
}

export default function PlansPage() {
  const { locale } = useLocale()
  const t = plansMessages[locale]
  const { user, loading } = useAuth()
  const [params, setParams] = useSearchParams()
  const audience =
    params.get('audience') === 'buyer'
      ? 'buyer'
      : params.get('audience') === 'seller'
        ? 'seller'
        : user?.roles.includes('Buyer') && !user.roles.includes('Seller')
          ? 'buyer'
          : 'seller'
  const startPath = user ? workspacePath(user) : '/register?role=' + (audience === 'seller' ? 'Seller' : 'Buyer')
  const vi = locale === 'vi'
  const benefits =
    audience === 'buyer'
      ? [
          vi
            ? [
                'Lưu nhu cầu tìm nguồn hàng',
                'Tìm theo ngành hàng và cấp xác minh, có lý do phù hợp',
                'Xem và gửi RFQ theo hạn mức Free',
                'Theo dõi phản hồi từ Seller',
              ]
            : [
                'Save sourcing needs',
                'Match by category and trust, with reasons',
                'Send RFQs within your Free allowance',
                'Track seller responses',
              ],
          vi
            ? [
                'Tối đa 20 gợi ý thay vì 5',
                'Thêm so sánh MOQ, năng lực và thị trường tự khai',
                'Hạn mức RFQ cao hơn',
                'Dùng thử mô phỏng trong 30 ngày',
              ]
            : [
                'Up to 20 matches instead of 5',
                'Compare declared MOQ, capacity and markets',
                'Higher RFQ allowance',
                '30-day demo access',
              ],
        ]
      : [
          vi
            ? [
                'Tạo và công khai gian hàng, sản phẩm',
                'Nộp bằng chứng, theo dõi L1/L2',
                'Nhận, phản hồi và quản lý RFQ',
                'Thông tin xác minh có phạm vi và thời hạn',
              ]
            : [
                'Create and publish a storefront and products',
                'Submit evidence and track L1/L2',
                'Receive, respond to and manage RFQs',
                'Verification includes scope and validity',
              ],
          vi
            ? [
                'Ưu tiên trong cùng cấp xác minh khi matching',
                'Dùng thử mô phỏng trong 30 ngày',
                'Cấp L2 vẫn cần Admin kiểm tra bằng chứng',
              ]
            : [
                'Matching priority within the same trust level',
                '30-day demo access',
                'L2 still requires Admin review of evidence',
              ],
        ]
  return (
    <div className="plans-page">
      <div className="overview-container">
        <h1 className="sr-only">{t.nav}</h1>
        <div className="plans-audience" role="group" aria-label={t.audience}>
          {(['seller', 'buyer'] as const).map((role) => (
            <button
              key={role}
              type="button"
              aria-pressed={audience === role}
              onClick={() =>
                setParams((previous) => {
                  const next = new URLSearchParams(previous)
                  next.set('audience', role)
                  return next
                })
              }
            >
              {t[role]}
            </button>
          ))}
        </div>
        <div className="plans-grid">
          <article className="plan-card plan-basic" aria-labelledby="plan-basic-title">
            <div className="plan-card-top">
              <h2 id="plan-basic-title">Free</h2>
              <span className="plan-status is-available">{t.available}</span>
            </div>
            <h3 className="plan-headline">{t.basicTitle}</h3>
            <p className="plan-description">{t.descriptions[audience][0]}</p>
            <div className="plan-action">
              <Link
                className="plan-cta"
                to={startPath}
                aria-disabled={loading}
                onClick={(event) => {
                  if (loading) event.preventDefault()
                }}
              >
                {user ? t.workspace : t.start}
              </Link>
            </div>
            <div className="plan-price">
              <div className="plan-price-line">
                <strong>
                  0<span>₫</span>
                </strong>
                <span className="plan-price-period">{t.perMonth}</span>
              </div>
              <p>{t.basicPriceNote}</p>
            </div>
            <div className="plan-benefits">
              <p>{vi ? 'Công cụ để bắt đầu' : 'Your essential toolkit'}</p>
              <ul>
                {benefits[0].map((feature) => (
                  <li key={feature}>
                    <PlanIcon kind="check" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          </article>
          <article className="plan-card plan-member" aria-labelledby="plan-member-title">
            <div className="plan-card-top">
              <h2 id="plan-member-title">
                Member <span className="plan-demo">DEMO</span>
              </h2>
              <span className="plan-status">{vi ? 'Trải nghiệm 30 ngày' : '30-day experience'}</span>
            </div>
            <h3 className="plan-headline">{t.memberTitle}</h3>
            <p className="plan-description">{t.descriptions[audience][1]}</p>
            <div className="plan-action plan-member-action">
              <MemberPanel key={user?.id ?? 'guest'} activation />
            </div>
            <div className="plan-price">
              <div className="plan-price-line">
                <strong>{vi ? 'Miễn phí' : 'Free'}</strong>
                <span className="plan-price-period">/ 30 {vi ? 'ngày' : 'days'}</span>
              </div>
              <p>{vi ? 'Dùng thử mô phỏng, không thu phí' : 'A simulated trial, free of charge'}</p>
            </div>
            <div className="plan-benefits">
              <p>{vi ? 'Toàn bộ quyền lợi Free, cùng với' : 'Everything in Free, plus'}</p>
              <ul>
                {benefits[1].map((feature) => (
                  <li key={feature}>
                    <PlanIcon kind="check" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          </article>
        </div>
        <aside className="plans-trust-note">
          <span className="plans-trust-icon">
            <PlanIcon kind="shield" />
          </span>
          <div>
            <h2>
              {vi
                ? 'Kết nối tốt hơn, xác minh vẫn minh bạch.'
                : 'Better connections. The same transparent verification.'}
            </h2>
            <p>
              {vi
                ? 'Member mở rộng cơ hội kết nối. Cấp xác minh L1/L2 vẫn phụ thuộc vào hồ sơ, bằng chứng và quy trình thẩm định của VYGO.'
                : 'Member expands your connection opportunities. L1/L2 verification still depends on your profile, evidence and VYGO’s review process.'}
            </p>
          </div>
        </aside>
        <section className="plans-faq" aria-labelledby="plans-faq-title">
          <div>
            <p className="plans-eyebrow">{vi ? 'GIẢI ĐÁP THẮC MẮC' : 'GOOD TO KNOW'}</p>
            <h2 id="plans-faq-title">{vi ? 'Trước khi bạn bắt đầu' : 'Before you get started'}</h2>
            <p>{vi ? 'Những điều cần biết về gói tài khoản VYGO.' : 'A few things to know about your VYGO plan.'}</p>
          </div>
          <div className="plans-faq-items">
            {[
              {
                question: vi ? 'Dùng thử Member có mất phí không?' : 'Does the Member trial cost anything?',
                answer: vi
                  ? 'Không. Member hiện là trải nghiệm mô phỏng miễn phí trong 30 ngày. Bạn cần tạo tài khoản và xác nhận trước khi kích hoạt.'
                  : 'No. Member is currently a free, simulated 30-day experience. Create an account and confirm your consent before activating.',
              },
              {
                question: vi ? 'Member có tự nâng cấp xác minh không?' : 'Does Member upgrade my verification?',
                answer: vi
                  ? 'Không. Cấp xác minh được xét riêng theo bằng chứng. Cấp L2 vẫn cần Admin kiểm tra và phê duyệt.'
                  : 'No. Verification is reviewed separately based on evidence. L2 still requires Admin review and approval.',
              },
              {
                question: vi ? 'Tôi xem hạn mức sử dụng ở đâu?' : 'Where can I find my usage allowance?',
                answer: vi
                  ? 'Hạn mức hiện tại được hiển thị theo tài khoản. Lượt RFQ được tính theo tháng lịch UTC.'
                  : 'Your current allowance is shown in your account. RFQ usage is counted by UTC calendar month.',
              },
            ].map((faq) => (
              <details key={faq.question}>
                <summary>
                  {faq.question}
                  <PlanIcon kind="plus" />
                </summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>
        <p className="plans-pricing-note">
          {vi
            ? 'Hạn mức hiện tại được hiển thị theo tài khoản. Lượt RFQ tính theo tháng UTC; Member không thay đổi cấp xác minh. Provider/referral và báo cáo AI Risk chưa được mở.'
            : 'Your account shows its current allowance. RFQs are counted by UTC calendar month. Member does not change trust levels. Provider referrals and AI Risk reports are not available yet.'}
        </p>
      </div>
    </div>
  )
}
