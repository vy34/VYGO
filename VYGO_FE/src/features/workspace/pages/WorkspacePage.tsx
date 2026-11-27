import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { ApiError } from '../../../shared/api/client'
import { workspaceApi } from '../api/workspaceApi'
import { useAuth } from '../../auth/providers/AuthProvider'
import type { UserRole } from '../../auth/api/authApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import VerificationWorkspace from '../../onboarding/components/VerificationWorkspace'
import BuyerSetupSummary from '../../onboarding/components/BuyerSetupSummary'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { workspaceMessages } from '../../../shared/i18n/workspaceMessages'
import '../styles/workspace.css'
import MemberPanel from '../../trade/components/MemberPanel'

export default function WorkspacePage({ role }: { role: UserRole }) {
  const { user } = useAuth()
  const location = useLocation()
  const { t, locale } = useLocale()
  const copy = workspaceMessages[locale]
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    void workspaceApi
      .checkAccess(role.toLowerCase(), controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setState('ready')
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setState(error instanceof ApiError && error.status === 403 ? 'forbidden' : 'error')
      })
    return () => controller.abort()
  }, [role, attempt])
  if (state === 'loading')
    return (
      <div className="page-message" role="status">
        {t.checking}
      </div>
    )
  if (state !== 'ready')
    return (
      <div className="page-message" role="alert">
        <p>{state === 'forbidden' ? t.forbiddenText : t.connectionError}</p>
        <button className="button" onClick={() => setAttempt((current) => current + 1)}>
          {t.retry}
        </button>
      </div>
    )
  if (!user) return null
  const title = role === 'Buyer' ? t.buyerWorkspace : role === 'Seller' ? t.sellerWorkspace : t.adminWorkspace
  const intro = role === 'Seller' ? copy.sellerIntro : role === 'Buyer' ? copy.buyerIntro : copy.adminIntro
  const base = `/${role.toLowerCase()}`
  type Action = { to: string; icon: OverviewIconName; nav: string; title: string; description: string; action: string }
  const actions: Action[] =
    role === 'Seller'
      ? [
          {
            to: '/seller/products',
            icon: 'box',
            nav: copy.products,
            title: copy.productTitle,
            description: copy.productText,
            action: copy.productAction,
          },
          {
            to: '/seller/profile',
            icon: 'briefcase',
            nav: copy.profile,
            title: copy.profileTitle,
            description: copy.profileText,
            action: copy.profileAction,
          },
          {
            to: '/seller/onboarding?edit=1',
            icon: 'shield',
            nav: copy.verification,
            title: copy.verificationTitle,
            description: copy.verificationText,
            action: copy.verificationAction,
          },
          {
            to: '/rfqs',
            icon: 'request',
            nav: copy.requests,
            title: copy.requestsTitle,
            description: copy.requestsText,
            action: copy.requestsAction,
          },
        ]
      : role === 'Buyer'
        ? [
            {
              to: '/products',
              icon: 'sprout',
              nav: copy.products,
              title: copy.explore,
              description: copy.exploreText,
              action: copy.exploreAction,
            },
            {
              to: '/suppliers',
              icon: 'briefcase',
              nav: copy.suppliers,
              title: copy.suppliers,
              description: copy.suppliersText,
              action: copy.suppliersAction,
            },
            {
              to: '/buyer/onboarding?edit=1',
              icon: 'request',
              nav: copy.needs,
              title: copy.needs,
              description: copy.needsText,
              action: copy.needsAction,
            },
          ]
        : [
            {
              to: '/admin/commissions',
              icon: 'list',
              nav: locale === 'vi' ? 'Hoa h?ng & ??i so?t' : 'Commission & statements',
              title: locale === 'vi' ? 'Ch?nh s?ch ph? s?n' : 'Marketplace commission',
              description:
                locale === 'vi'
                  ? 'Thi?t l?p ch?nh s?ch cho Seller tr??c ??n ??u ti?n, l?p k? ??i so?t v? nh?c ph?.'
                  : 'Configure seller policies before their first order, create statements and send reminders.',
              action: locale === 'vi' ? 'Qu?n l? hoa h?ng' : 'Manage commission',
            },
            {
              to: '/admin/orders',
              icon: 'request',
              nav: locale === 'vi' ? 'Đơn hàng trên sàn' : 'Marketplace orders',
              title: locale === 'vi' ? 'Theo dõi giao dịch' : 'Transaction oversight',
              description:
                locale === 'vi'
                  ? 'Theo dõi đơn Buyer–Seller, giao nhận, thanh toán và vụ việc.'
                  : 'Monitor buyer–seller orders, fulfillment, payments and disputes.',
              action: locale === 'vi' ? 'Xem đơn hàng' : 'View orders',
            },
            {
              to: '#workspace-verification',
              icon: 'shield',
              nav: copy.review,
              title: copy.review,
              description: copy.reviewText,
              action: copy.reviewAction,
            },
          ]
  return (
    <section
      className={`workspace workspace-dashboard${role === 'Seller' ? ' seller-dashboard' : ''}`}
      aria-labelledby="workspace-title"
    >
      {role !== 'Seller' && (
        <nav className="workspace-breadcrumb" aria-label={t.home}>
          <Link to="/">{t.home}</Link>
          <span>/</span>
          <span>{title}</span>
        </nav>
      )}
      {role === 'Seller' ? (
        <h1 id="workspace-title" className="sr-only">
          {title}
        </h1>
      ) : (
        <header className="workspace-heading">
          <div>
            <p className="eyebrow">{title}</p>
            <h1 id="workspace-title">
              {t.welcome}, {user.displayName}.
            </h1>
            <p className="workspace-intro">{intro}</p>
          </div>
          <Link className="workspace-discover" to="/products">
            <OverviewIcon name="globe" size={17} />
            {copy.explore}
            <OverviewIcon name="arrow" size={16} />
          </Link>
        </header>
      )}
      {role === 'Buyer' && (
        <>
          <div className="trade-actions">
            <Link to="/rfqs">{locale === 'vi' ? 'RFQ / Yêu cầu kết nối' : 'RFQs / Connection requests'}</Link>
            <Link to="/buyer/matching">{locale === 'vi' ? 'Nhà cung cấp phù hợp' : 'Supplier matches'}</Link>
          </div>
          <MemberPanel />
        </>
      )}
      {location.state?.onboardingComplete === role && (
        <ToastNotice variant="success">
          {copy.saved}
          {role === 'Seller' && ` · L${location.state.trustLevel ?? 0}`}
        </ToastNotice>
      )}
      <div className="workspace-dashboard-layout">
        <aside className="workspace-sidebar">
          <nav className="workspace-navigation" aria-label={copy.navigation}>
            <Link to={base} aria-current="page">
              <OverviewIcon name="grid" size={18} />
              {copy.overview}
            </Link>
            {actions.map((item) =>
              item.to.startsWith('#') ? (
                <a key={item.to} href={item.to}>
                  <OverviewIcon name={item.icon} size={18} />
                  {item.nav}
                </a>
              ) : (
                <Link key={item.to} to={item.to}>
                  <OverviewIcon name={item.icon} size={18} />
                  {item.nav}
                </Link>
              ),
            )}
          </nav>
          <details className="workspace-account" open>
            <summary>
              {copy.account}
              <OverviewIcon name="down" size={14} />
            </summary>
            {user.companyName && <p className="workspace-company">{user.companyName}</p>}
            <dl>
              <div>
                <dt>{t.displayName}</dt>
                <dd>{user.displayName}</dd>
              </div>
              <div>
                <dt>{t.accountEmail}</dt>
                <dd>{user.email}</dd>
              </div>
              <div>
                <dt>{t.accountRoles}</dt>
                <dd className="role-badges">
                  {user.roles.map((value) => (
                    <span key={value}>{t[value]}</span>
                  ))}
                </dd>
              </div>
            </dl>
          </details>
          {role === 'Seller' && (
            <>
              <div className="workspace-plan">
                <div className="workspace-sidebar-label">
                  <OverviewIcon name="award" size={17} />
                  <span>{locale === 'vi' ? 'Gói tài khoản' : 'Account plan'}</span>
                </div>
                <MemberPanel />
                <Link className="workspace-plan-link" to="/plans">
                  {locale === 'vi' ? 'Xem quyền lợi' : 'View benefits'}
                  <OverviewIcon name="arrow" size={14} />
                </Link>
              </div>
              <Link className="workspace-help" to="/guide">
                <OverviewIcon name="document" size={20} />
                <span>
                  <strong>{copy.help}</strong>
                  <small>{copy.helpText}</small>
                </span>
                <OverviewIcon name="chevron" size={16} />
              </Link>
            </>
          )}
        </aside>
        <div className="workspace-content">
          {role === 'Seller' && (
            <div className="workspace-section-heading">
              <h2>{copy.tools}</h2>
              <p>{copy.toolsIntro}</p>
            </div>
          )}
          <div className="workspace-action-grid">
            {actions.map((item, index) => {
              const content = (
                <>
                  <span className="workspace-action-icon">
                    <OverviewIcon name={item.icon} size={23} />
                  </span>
                  <h2>{item.title}</h2>
                  <p>{item.description}</p>
                  <span className="workspace-action-link">
                    {item.action}
                    <OverviewIcon name="arrow" size={16} />
                  </span>
                </>
              )
              const className = `workspace-action-card${index === 0 ? ' workspace-action-primary' : ''}`
              return item.to.startsWith('#') ? (
                <a key={item.to} className={className} href={item.to}>
                  {content}
                </a>
              ) : (
                <Link key={item.to} className={className} to={item.to}>
                  {content}
                </Link>
              )
            })}
          </div>
          {role === 'Buyer' && <BuyerSetupSummary />}
          {role !== 'Buyer' && (
            <div id="workspace-verification" className="workspace-verification">
              <VerificationWorkspace admin={role === 'Admin'} />
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
