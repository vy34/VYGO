import '../../../shared/styles/page-titles.css'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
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

export default function SellerWorkspace() {
  const { locale, t } = useLocale()
  const { user } = useAuth()
  const location = useLocation()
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
      <SellerNavigation />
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
  products: number | undefined
  requests: number | undefined
  failed: boolean
}

export function SellerOverview() {
  const { locale } = useLocale()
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
      tradeApi.list(1, controller.signal),
    ]).then(([own, products, requests]) => {
      if (controller.signal.aborted) return
      const profileMissing = own.status === 'fulfilled' && own.value === null
      setSummary({
        products: products.status === 'fulfilled' ? products.value.totalCount : profileMissing ? 0 : undefined,
        requests: requests.status === 'fulfilled' ? requests.value.totalCount : undefined,
        failed:
          own.status === 'rejected' ||
          (!profileMissing && products.status === 'rejected') ||
          requests.status === 'rejected',
      })
    })
    return () => controller.abort()
  }, [attempt])
  const stats: { label: string; value: string; note: string; to: string; icon: OverviewIconName }[] = [
    {
      label: vi ? 'Sản phẩm của bạn' : 'Your products',
      value: summary?.products === undefined ? '—' : new Intl.NumberFormat(locale).format(summary.products),
      note: vi ? 'Bản nháp & đang công khai' : 'Drafts & published',
      to: '/seller/products',
      icon: 'box',
    },
    {
      label: vi ? 'Bán hàng (RFQ)' : 'Sales (RFQ)',
      value: summary?.requests === undefined ? '—' : new Intl.NumberFormat(locale).format(summary.requests),
      note: vi ? 'Tất cả yêu cầu kết nối' : 'All connection requests',
      to: '/seller/requests',
      icon: 'handshake',
    },
  ]
  return (
    <div className="ss-overview ss-overview--payments seller-overview">
      <div className="ss-metrics" aria-busy={!summary}>
        {stats.map((stat) => (
          <Link key={stat.to} to={stat.to} className="ss-metric">
            <span className="ss-metric-icon">
              <OverviewIcon name={stat.icon} size={20} />
            </span>
            <strong>{stat.value}</strong>
            <span className="ss-metric-label">{stat.label}</span>
            <small>{stat.note}</small>
            <span className="ss-metric-open" aria-hidden="true">
              <OverviewIcon name="arrow" size={16} />
            </span>
          </Link>
        ))}
      </div>
      <PaymentAttention workspace="seller" compact />
      <SellerCommissionAttention />
      {!summary && (
        <p className="ss-loading" role="status">
          {vi ? 'Đang tải thông tin gian hàng…' : 'Loading your storefront…'}
        </p>
      )}
      {summary?.failed && (
        <ToastNotice variant="error">
          <span>{vi ? 'Một số thông tin chưa tải được.' : 'Some information could not be loaded.'}</span>
          <button
            onClick={() => {
              setSummary(null)
              setAttempt((value) => value + 1)
            }}
          >
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </ToastNotice>
      )}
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
