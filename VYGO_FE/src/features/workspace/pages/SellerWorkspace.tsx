import '../../../shared/styles/page-titles.css'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation, useMatch } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { ApiError } from '../../../shared/api/client'
import { workspaceApi } from '../api/workspaceApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import SellerNavigation from '../components/SellerNavigation'
import PaymentAttention from '../components/PaymentAttention'
import OrderActivityCharts from '../components/OrderActivityCharts'
import SellerCommissionAttention from '../components/SellerCommissionAttention'
import WorkspaceAccount from '../components/WorkspaceAccount'
import type { OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { suppliersApi } from '../../suppliers/api/suppliersApi'
import { catalogApi } from '../../catalog/api/catalogApi'
import { tradeApi } from '../../trade/api/tradeApi'
import VerificationWorkspace from '../../onboarding/components/VerificationWorkspace'
import L3Workspace from '../../onboarding/components/L3Workspace'
import '../styles/seller-workspace.css'
import '../../onboarding/styles/seller-verification-page.css'
import '../styles/seller-overview-art.css'

export default function SellerWorkspace() {
  const { locale, t } = useLocale()
  const { user } = useAuth()
  const location = useLocation()
  const isOverview = useMatch('/seller')
  const [access, setAccess] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void workspaceApi
      .checkAccess('seller', controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setAccess('ready')
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setAccess(error instanceof ApiError && error.status === 403 ? 'forbidden' : 'error')
      })
    return () => controller.abort()
  }, [attempt, user?.id])
  if (access === 'loading')
    return (
      <div className="page-message" role="status">
        {t.checking}
      </div>
    )
  if (access !== 'ready')
    return (
      <div className="page-message" role="alert">
        <p>{access === 'forbidden' ? t.forbiddenText : t.connectionError}</p>
        <button
          className="button"
          onClick={() => {
            setAccess('loading')
            setAttempt((value) => value + 1)
          }}
        >
          {t.retry}
        </button>
      </div>
    )
  const vi = locale === 'vi'
  return (
    <section className="seller-studio" aria-label={t.sellerWorkspace}>
      {!isOverview && <SellerNavigation />}
      <div className="ss-layout">
        <div className="ss-body">
          {location.state?.onboardingComplete === 'Seller' && (
            <ToastNotice variant="success">
              <OverviewIcon name="check" size={17} />
              {vi ? 'Đã lưu hồ sơ của bạn.' : 'Your profile has been saved.'}
            </ToastNotice>
          )}
          <Outlet />
        </div>
      </div>
    </section>
  )
}

type Summary = {
  storefrontName: string | undefined
  products: number | undefined
  requests: number | undefined
  failed: boolean
}

export function SellerOverview() {
  const { locale } = useLocale()
  const { user } = useAuth()
  const vi = locale === 'vi'
  const [summary, setSummary] = useState<Summary | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const profile = suppliersApi.own(controller.signal).catch((error) => {
      if (error instanceof ApiError && error.status === 404) return null
      throw error
    })
    void Promise.allSettled([
      profile,
      catalogApi.own('pageSize=1', controller.signal),
      tradeApi.list(1, controller.signal, { kind: 'Quotation' }),
    ]).then(([own, products, requests]) => {
      if (controller.signal.aborted) return
      const profileMissing = own.status === 'fulfilled' && own.value === null
      setSummary({
        storefrontName: own.status === 'fulfilled' ? own.value?.profile.displayName : undefined,
        products: products.status === 'fulfilled' ? products.value.totalCount : profileMissing ? 0 : undefined,
        requests: requests.status === 'fulfilled' ? requests.value.totalCount : undefined,
        failed:
          own.status === 'rejected' ||
          (!profileMissing && products.status === 'rejected') ||
          requests.status === 'rejected',
      })
    })
    return () => controller.abort()
  }, [attempt, user?.id])
  const shortcuts: { label: string; count?: number; note: string; to: string; icon: OverviewIconName }[] = [
    {
      label: vi ? 'Yêu cầu báo giá' : 'Quote requests',
      count: summary?.requests,
      note: vi ? 'Tất cả yêu cầu đến nay' : 'All-time requests',
      to: '/seller/requests',
      icon: 'handshake',
    },
    {
      label: vi ? 'Sản phẩm' : 'Products',
      count: summary?.products,
      note: vi ? 'Bản nháp và sản phẩm công khai' : 'Drafts and published products',
      to: '/seller/products',
      icon: 'box',
    },
    {
      label: vi ? 'Gian hàng' : 'Storefront',
      note: vi ? 'Quản lý hồ sơ công khai' : 'Manage your public profile',
      to: '/seller/profile',
      icon: 'briefcase',
    },
    {
      label: vi ? 'Tin nhắn' : 'Messages',
      note: vi ? 'Hội thoại với đối tác' : 'Conversations with trading partners',
      to: '/seller/messages',
      icon: 'chat',
    },
  ]
  const number = new Intl.NumberFormat(locale)
  return (
    <div className="seller-overview">
      <header className="seller-overview-heading">
        <div className="seller-overview-heading-copy">
          {summary?.storefrontName && (
            <p>
              <OverviewIcon name="briefcase" size={16} />
              {summary.storefrontName}
            </p>
          )}
          <h1>{vi ? 'Tổng quan bán hàng' : 'Seller overview'}</h1>
        </div>
        <div className="seller-overview-actions">
          <Link to="/seller/sales" className="seller-overview-primary">
            <OverviewIcon name="document" size={18} />
            {vi ? 'Đơn hàng & báo giá' : 'Orders & quotes'}
          </Link>
          <a href="#seller-work-heading" className="seller-overview-secondary">
            {vi ? 'Việc cần xử lý' : 'Needs attention'}
          </a>
        </div>
        <SellerNavigation />
      </header>
      <nav className="seller-overview-shortcuts" aria-label={vi ? 'Công cụ bán hàng' : 'Sales tools'}>
        <ul aria-busy={!summary}>
          {shortcuts.map(({ to, icon, label, note, count }) => (
            <li key={to}>
              <Link to={to}>
                <span className="seller-shortcut-symbol">
                  <OverviewIcon name={icon} size={19} />
                </span>
                {count !== undefined && <span className="seller-shortcut-count">{number.format(count)}</span>}
                <strong>{label}</strong>
                <small>{note}</small>
              </Link>
            </li>
          ))}
        </ul>
        {!summary && (
          <p className="ss-loading" role="status">
            {vi ? 'Đang tải số liệu…' : 'Loading totals…'}
          </p>
        )}
        {summary?.failed && (
          <ToastNotice variant="error">
            <span>{vi ? 'Một số số liệu chưa tải được.' : 'Some totals could not be loaded.'}</span>
            <button
              type="button"
              onClick={() => {
                setSummary(null)
                setAttempt((value) => value + 1)
              }}
            >
              {vi ? 'Thử lại' : 'Retry'}
            </button>
          </ToastNotice>
        )}
      </nav>
      <section className="seller-work-queue" aria-labelledby="seller-work-heading">
        <h2 id="seller-work-heading" tabIndex={-1}>
          {vi ? 'Việc cần xử lý' : 'Needs attention'}
        </h2>
        <PaymentAttention workspace="seller" headingLevel={3} />
        <SellerCommissionAttention />
      </section>
      <OrderActivityCharts workspace="seller" />
    </div>
  )
}

export function SellerVerification() {
  const { locale } = useLocale()
  const { user } = useAuth()
  const [documentsOpen, setDocumentsOpen] = useState(false)
  return (
    <div className="ss-verification ss-verification--seller">
      <L3Workspace
        key={user?.id}
        renderIntegrated={(l3) => (
          <VerificationWorkspace
            l3={l3}
            showUpdateAction={false}
            documentsOpen={documentsOpen}
            onDocumentsClose={() => setDocumentsOpen(false)}
            renderHeader={() => (
              <header className="ss-page-heading verification-page-header" data-l3-navigation>
                <div className="verification-page-title-group">
                  <div className="verification-page-heading-copy">
                    <h1 id="verification-heading" className="workspace-page-title">
                      <OverviewIcon name="shield" size={22} />
                      {locale === 'vi' ? 'Hồ sơ xác minh' : 'Verification'}
                    </h1>
                    <p>
                      {locale === 'vi'
                        ? 'Quản lý giấy tờ và theo dõi kết quả xác minh.'
                        : 'Manage documents and track verification results.'}
                    </p>
                  </div>
                </div>
                <div className="verification-page-actions">
                  <button
                    type="button"
                    className="verification-update-action"
                    aria-expanded={documentsOpen}
                    aria-controls="verification-document-editor"
                    onClick={() => setDocumentsOpen(true)}
                  >
                    <OverviewIcon name="edit" size={16} />
                    {locale === 'vi' ? 'Cập nhật giấy tờ' : 'Update documents'}
                  </button>
                </div>
              </header>
            )}
          />
        )}
      />
    </div>
  )
}

export function SellerAccount() {
  return <WorkspaceAccount role="Seller" showBanking />
}
