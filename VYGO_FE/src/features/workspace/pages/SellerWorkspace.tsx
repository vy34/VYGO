import '../../../shared/styles/page-titles.css'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { Outlet, useLocation, useMatch } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { ApiError } from '../../../shared/api/client'
import { workspaceApi } from '../api/workspaceApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import SellerNavigation from '../components/SellerNavigation'
import WorkQueue from '../components/WorkQueue'
import WorkspaceAccount from '../components/WorkspaceAccount'
import WorkspaceOverview from '../components/WorkspaceOverview'
import { tradeWorkspaceLabels } from '../i18n/workspaceMessages'
import type { OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { suppliersApi } from '../../suppliers/api/suppliersApi'
import { catalogApi } from '../../catalog/api/catalogApi'
import { tradeApi } from '../../trade/api/tradeApi'
import SellerFollowUps from '../components/SellerFollowUps'
import SellerSourcingPreview from '../components/SellerSourcingPreview'
import VerificationWorkspace from '../../onboarding/components/VerificationWorkspace'
import L3Workspace from '../../onboarding/components/L3Workspace'
import '../styles/seller-workspace.css'
import '../../onboarding/styles/seller-verification-page.css'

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
    <section
      className={`seller-studio${isOverview ? ' workspace-studio--overview' : ''}`}
      aria-label={t.sellerWorkspace}
    >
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
  storefrontName: string | undefined
  products: number | undefined
  requests: number | undefined
  awaiting: number | undefined
  inProgress: number | undefined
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
      workspaceApi.orderActivity('seller', 12, controller.signal),
    ]).then(([own, products, requests, activity]) => {
      if (controller.signal.aborted) return
      const profileMissing = own.status === 'fulfilled' && own.value === null
      const status = (name: string) =>
        activity.status === 'fulfilled'
          ? (activity.value.statuses.find((row) => row.status === name)?.count ?? 0)
          : undefined
      setSummary({
        storefrontName: own.status === 'fulfilled' ? own.value?.profile.displayName : undefined,
        products: products.status === 'fulfilled' ? products.value.totalCount : profileMissing ? 0 : undefined,
        requests: requests.status === 'fulfilled' ? requests.value.totalCount : undefined,
        awaiting: status('AwaitingConfirmation'),
        inProgress: status('InProgress'),
        failed:
          own.status === 'rejected' ||
          (!profileMissing && products.status === 'rejected') ||
          requests.status === 'rejected' ||
          activity.status === 'rejected',
      })
    })
    return () => controller.abort()
  }, [attempt, user?.id])
  const metrics = [
    {
      label: tradeWorkspaceLabels.sellerQuoteRequests[locale],
      count: summary?.requests,
      note: vi ? 'Tất cả yêu cầu đến nay' : 'All-time requests',
      to: '/seller/requests',
    },
    {
      label: vi ? 'Sản phẩm' : 'Products',
      count: summary?.products,
      note: vi ? 'Bản nháp và sản phẩm công khai' : 'Drafts and published products',
      to: '/seller/products',
    },
    {
      label: vi ? 'Đơn chờ xác nhận' : 'Orders to confirm',
      count: summary?.awaiting,
      note: vi ? 'Trong 12 tháng qua' : 'Last 12 months',
      to: '/seller/sales',
    },
    {
      label: vi ? 'Đơn đang thực hiện' : 'Orders in progress',
      count: summary?.inProgress,
      note: vi ? 'Trong 12 tháng qua' : 'Last 12 months',
      to: '/seller/sales',
    },
  ]
  const links: { label: string; to: string; icon: OverviewIconName }[] = [
    { label: tradeWorkspaceLabels.sellerTransactions[locale], to: '/seller/sales', icon: 'list' },
    {
      label: vi ? 'Gian hàng' : 'Storefront',
      to: '/seller/profile',
      icon: 'briefcase',
    },
    {
      label: vi ? 'Tin nhắn' : 'Messages',
      to: '/seller/messages',
      icon: 'chat',
    },
  ]
  const storefrontName = summary?.storefrontName
  return (
    <WorkspaceOverview
      workspace="seller"
      title={vi ? ['Tổng quan', 'bán hàng'] : ['Seller', 'overview']}
      account={storefrontName ? { name: storefrontName, to: '/seller/profile' } : undefined}
      navigationLabel={vi ? 'Công cụ bán hàng' : 'Sales tools'}
      links={links}
      metricsLabel={vi ? 'Số liệu bán hàng' : 'Sales totals'}
      metrics={metrics}
      loading={!summary}
      work={
        <>
          <WorkQueue workspace="seller" />
          <SellerFollowUps />
          <SellerSourcingPreview key={user?.id} />
        </>
      }
    >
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
    </WorkspaceOverview>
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
