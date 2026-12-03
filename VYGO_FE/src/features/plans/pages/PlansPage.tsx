import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { workspacePath } from '../../auth/api/authApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { plansMessages } from '../i18n/plansMessages'
import '../styles/plans.css'
import MemberPanel from '../../trade/components/MemberPanel'

type IconKind = 'check' | 'plus' | 'arrow'

function PlanIcon({ kind, size = 22 }: { kind: IconKind; size?: number }) {
  const paths: Record<IconKind, ReactNode> = {
    check: <path d="m5 12 4 4L19 6" />,
    plus: <path d="M12 5v14M5 12h14" />,
    arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
  }
  return (
    <svg
      width={size}
      height={size}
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
  const benefits = t.benefits[audience]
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

        <div className="plans-grid" key={audience}>
          <article className="plan-card plan-basic" aria-labelledby="plan-basic-title">
            <div className="plan-card-top">
              <h2 id="plan-basic-title">Free</h2>
            </div>
            <p className="plan-description">{t.descriptions[audience][0]}</p>
            <div className="plan-price">
              <div className="plan-price-line">
                <strong>
                  0<span>₫</span>
                </strong>
                <span className="plan-price-period">{t.perMonth}</span>
              </div>
              <p>{t.basicPriceNote}</p>
            </div>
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
                <PlanIcon kind="arrow" size={18} />
              </Link>
            </div>
            <div className="plan-benefits">
              <p>{vi ? 'Công cụ để bắt đầu' : 'Your essential toolkit'}</p>
              <ul>
                {benefits[0].map((feature) => (
                  <li key={feature}>
                    <span className="plan-check">
                      <PlanIcon kind="check" size={14} />
                    </span>
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          </article>

          <article className="plan-card plan-member" aria-labelledby="plan-member-title">
            <span className="plan-ribbon">{vi ? 'Dùng thử miễn phí 30 ngày' : 'Free 30-day trial'}</span>
            <div className="plan-card-top">
              <h2 id="plan-member-title">
                Member <span className="plan-demo">DEMO</span>
              </h2>
            </div>
            <p className="plan-description">{t.descriptions[audience][1]}</p>
            <div className="plan-price">
              <div className="plan-price-line">
                <strong>
                  0<span>₫</span>
                </strong>
                <span className="plan-price-period">/ 30 {vi ? 'ngày' : 'days'}</span>
              </div>
              <p>{vi ? 'Dùng thử mô phỏng, không thu phí' : 'A simulated trial, free of charge'}</p>
            </div>
            <div className="plan-action plan-member-action">
              <MemberPanel key={user?.id ?? 'guest'} activation />
            </div>
            <div className="plan-benefits">
              <p>{vi ? 'Toàn bộ quyền lợi Free, cùng với' : 'Everything in Free, plus'}</p>
              <ul>
                {benefits[1].map((feature) => (
                  <li key={feature}>
                    <span className="plan-check">
                      <PlanIcon kind="check" size={14} />
                    </span>
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          </article>
        </div>

        <section className="plans-faq" aria-labelledby="plans-faq-title">
          <div className="plans-faq-intro">
            <p className="plans-eyebrow">{vi ? 'GIẢI ĐÁP THẮC MẮC' : 'GOOD TO KNOW'}</p>
            <h2 id="plans-faq-title">{vi ? 'Trước khi bạn bắt đầu' : 'Before you get started'}</h2>
            <p>{vi ? 'Những điều cần biết về gói tài khoản VYGO.' : 'A few things to know about your VYGO plan.'}</p>
          </div>
          <div className="plans-faq-items">
            {t.faqs.map((faq) => (
              <details key={faq.question}>
                <summary>
                  {faq.question}
                  <span className="plans-faq-toggle">
                    <PlanIcon kind="plus" size={18} />
                  </span>
                </summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <p className="plans-pricing-note">
          {vi
            ? 'Kết nối đối tác dịch vụ và báo cáo AI Trust / Risk chưa mở.'
            : 'Provider referrals and AI Trust / Risk reports are not available yet.'}
        </p>
      </div>
    </div>
  )
}
