import '../../../shared/styles/page-titles.css'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, Outlet, useLocation, useMatch } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { ApiError } from '../../../shared/api/client'
import { workspaceApi, type OrderActivity, type SellerCustomerInsights } from '../api/workspaceApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import SellerNavigation from '../components/SellerNavigation'
import WorkQueue from '../components/WorkQueue'
import WorkspaceAccount from '../components/WorkspaceAccount'
import WorkspaceOverview, { WorkspaceTransactionCard } from '../components/WorkspaceOverview'
import { suppliersApi, type OwnProfile, type SupplierFilters } from '../../suppliers/api/suppliersApi'
import { supplierMessages } from '../../suppliers/i18n/supplierMessages'
import { catalogApi } from '../../catalog/api/catalogApi'
import { catalogError, catalogMessages } from '../../catalog/i18n/catalogMessages'
import { tradeApi, type RfqPage } from '../../trade/api/tradeApi'
import SellerBuyerRecommendations from '../components/SellerBuyerRecommendations'
import SellerLedger from '../components/SellerLedger'
import SellerProfileOverviewCard from '../components/SellerProfileOverviewCard'
import VerificationWorkspace from '../../onboarding/components/VerificationWorkspace'
import VerificationApprovalStamp from '../../onboarding/components/VerificationApprovalStamp'
import L3Workspace from '../../onboarding/components/L3Workspace'
import { readSellerOnboarding } from '../../onboarding/model/sellerOnboarding'
import '../styles/seller-workspace.css'
import '../../onboarding/styles/seller-verification-page.css'

const ProductEditor = lazy(() => import('../../catalog/components/ProductEditor'))
const ORDER_REFRESH_MS = 15_000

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
  sellerId: string
  published?: number
  drafts?: number
  requests?: RfqPage
}

export function SellerOverview() {
  const { locale, t } = useLocale()
  const { user } = useAuth()
  const vi = locale === 'vi'
  const catalog = catalogMessages[locale]
  const supplier = supplierMessages[locale]
  const [profileResult, setProfileResult] = useState<{
    sellerId: string
    profile?: OwnProfile | null
    failed: boolean
  }>()
  const [totals, setTotals] = useState<Summary>()
  const [orderSummary, setOrderSummary] = useState<{ sellerId: string; activity?: OrderActivity }>()
  const [attempt, setAttempt] = useState(0)
  const [filters, setFilters] = useState<SupplierFilters | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [editorError, setEditorError] = useState('')
  const [savedProduct, setSavedProduct] = useState('')
  const [customers, setCustomers] = useState<{
    sellerId: string
    demandMonths: number
    data?: SellerCustomerInsights
    failed: boolean
  }>()
  const [customerAttempt, setCustomerAttempt] = useState(0)
  const [ledgerMonths, setLedgerMonths] = useState(12)
  const sellerId = user?.id
  const currentProfile = profileResult?.sellerId === sellerId ? profileResult : undefined
  const profile = currentProfile?.profile
  const summary = totals?.sellerId === sellerId ? totals : undefined
  const currentOrders = orderSummary?.sellerId === sellerId ? orderSummary : undefined
  const currentCustomers = customers?.sellerId === sellerId ? customers : undefined
  const ledgerCustomers = currentCustomers?.demandMonths === ledgerMonths ? currentCustomers : undefined

  // The customer card and the open-demand section share one response per period.
  useEffect(() => {
    if (!sellerId) return
    const controller = new AbortController()
    void workspaceApi.sellerCustomers(controller.signal, ledgerMonths).then(
      (data) => {
        if (!controller.signal.aborted) setCustomers({ sellerId, demandMonths: ledgerMonths, data, failed: false })
      },
      () => {
        if (!controller.signal.aborted) setCustomers({ sellerId, demandMonths: ledgerMonths, failed: true })
      },
    )
    return () => controller.abort()
  }, [sellerId, customerAttempt, ledgerMonths])
  const retryCustomers = () => {
    setCustomers(undefined)
    setCustomerAttempt((value) => value + 1)
  }

  useEffect(() => {
    if (!sellerId) return
    const controller = new AbortController()
    void suppliersApi.own(controller.signal).then(
      (profile) => {
        if (!controller.signal.aborted) setProfileResult({ sellerId, profile, failed: false })
      },
      (error) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 404) {
          setProfileResult({ sellerId, profile: null, failed: false })
          return
        }
        setProfileResult((current) => ({
          sellerId,
          profile: current?.sellerId === sellerId ? current.profile : undefined,
          failed: true,
        }))
      },
    )
    void Promise.allSettled([
      catalogApi.own('pageSize=1&status=Published', controller.signal),
      catalogApi.own('pageSize=1&status=Draft', controller.signal),
      tradeApi.list(1, controller.signal, { kind: 'Quotation' }),
    ]).then(([published, drafts, requests]) => {
      if (controller.signal.aborted) return
      setTotals({
        sellerId,
        published: published.status === 'fulfilled' ? published.value.totalCount : undefined,
        drafts: drafts.status === 'fulfilled' ? drafts.value.totalCount : undefined,
        requests: requests.status === 'fulfilled' ? requests.value : undefined,
      })
    })
    return () => controller.abort()
  }, [attempt, sellerId])

  useEffect(() => {
    if (!sellerId) return
    const controller = new AbortController()
    let refreshing = false

    const refresh = async () => {
      if (refreshing || document.hidden) return
      refreshing = true
      try {
        const activity = await workspaceApi.orderActivity('seller', 12, controller.signal)
        if (!controller.signal.aborted) setOrderSummary({ sellerId, activity })
      } catch {
        if (!controller.signal.aborted) {
          setOrderSummary((current) => (current?.sellerId === sellerId ? current : { sellerId }))
        }
      } finally {
        refreshing = false
      }
    }

    void refresh()
    const timer = window.setInterval(refresh, ORDER_REFRESH_MS)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [sellerId, attempt])

  async function openProductEditor() {
    if (preparing || filters || !profile || profile.status === 'Suspended') return
    setPreparing(true)
    setEditorError('')
    try {
      setFilters(await suppliersApi.filters())
    } catch (error) {
      setEditorError(catalogError(catalog, error instanceof ApiError ? error.code : 'NETWORK_ERROR'))
    } finally {
      setPreparing(false)
    }
  }

  const level = profile?.profile.trustLevel
  const showVerificationStamp = level === 1 || level === 2 || level === 3
  const verificationLabels = [supplier.L0, supplier.L1, supplier.L2, supplier.L3]
  const locked = profile?.status === 'Suspended'
  const companyName = profile?.profile.displayName.trim() || (profile === null ? user?.companyName?.trim() : undefined)
  const summaryFailed =
    currentProfile?.failed ||
    (summary && (!summary.requests || (profile && (summary.published === undefined || summary.drafts === undefined))))
  const address =
    profile?.profile.storefront?.address?.trim() || (user ? readSellerOnboarding(user).company.address.trim() : '')
  const profileStatusLabels = {
    Published: vi ? 'Đang công khai' : 'Published',
    Draft: vi ? 'Chưa công khai' : 'Unpublished',
    Suspended: vi ? 'Hồ sơ nhà cung cấp tạm ngưng' : 'Profile suspended',
  }
  return (
    <WorkspaceOverview
      workspace="seller"
      insights={
        <SellerLedger
          key={sellerId}
          months={ledgerMonths}
          onMonthsChange={setLedgerMonths}
          customers={ledgerCustomers?.data}
          customersFailed={!!ledgerCustomers?.failed}
          refreshVersion={attempt}
        />
      }
      name={companyName}
      nameLoading={!currentProfile}
      mark={
        profile?.profile.avatarDataUrl ? (
          <img src={profile.profile.avatarDataUrl} alt="" />
        ) : (
          <OverviewIcon name="sprout" size={20} />
        )
      }
      address={address}
      profileStatus={
        profile && (
          <span className={`workspace-overview-status workspace-overview-status--${profile.status.toLowerCase()}`}>
            <span aria-hidden="true" />
            {profileStatusLabels[profile.status]}
          </span>
        )
      }
      attention={<WorkQueue workspace="seller" />}
      verificationBadge={
        showVerificationStamp && (
          <Link
            to="/seller/verification"
            className="workspace-overview-verification"
            aria-label={`L${level} · ${verificationLabels[level]}`}
            title={`L${level} · ${verificationLabels[level]}`}
          >
            <VerificationApprovalStamp level={level} vi={vi} />
          </Link>
        )
      }
      meta={
        level !== undefined &&
        !showVerificationStamp && (
          <span className="workspace-overview-level">
            <OverviewIcon name={level >= 2 ? 'verified' : 'shield'} size={15} />
            <strong>L{level}</strong>
            {verificationLabels[level]}
          </span>
        )
      }
      status={
        <>
          {(!currentProfile || !summary) && <p role="status">{t.checking}</p>}
          {(summaryFailed || (currentOrders && !currentOrders.activity)) && (
            <p role="alert" className="workspace-overview-feedback">
              {vi ? 'Một số số liệu chưa tải được.' : 'Some totals could not be loaded.'}{' '}
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  setTotals(undefined)
                  setAttempt((value) => value + 1)
                }}
              >
                {t.retry}
              </button>
            </p>
          )}
          {savedProduct && (
            <ToastNotice key={savedProduct} variant="success" onDismiss={() => setSavedProduct('')}>
              {catalog.saved} <Link to="/seller/products?status=Draft">{catalog.draft}</Link>
            </ToastNotice>
          )}
          {filters && (
            <Suspense fallback={<p role="status">{t.checking}</p>}>
              <ProductEditor
                initial={null}
                filters={filters}
                onClose={() => setFilters(null)}
                onReload={() => {
                  setFilters(null)
                  setAttempt((value) => value + 1)
                }}
                onSave={(item) => {
                  setFilters(null)
                  setSavedProduct(item.product.id)
                  setAttempt((value) => value + 1)
                }}
              />
            </Suspense>
          )}
        </>
      }
    >
      <WorkspaceTransactionCard workspace="seller" requests={summary?.requests} activity={currentOrders?.activity} />
      <SellerProfileOverviewCard
        own={profile}
        published={summary?.published}
        drafts={summary?.drafts}
        productError={editorError}
        productAction={
          <button
            type="button"
            className="workspace-overview-add-product"
            aria-haspopup="dialog"
            aria-disabled={preparing || !!filters || !profile || locked}
            onClick={() => void openProductEditor()}
          >
            <OverviewIcon name="plus" size={15} />
            {preparing ? t.checking : catalog.add}
          </button>
        }
      />
      <SellerBuyerRecommendations
        data={currentCustomers?.data}
        failed={!!currentCustomers?.failed}
        onRetry={retryCustomers}
      />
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
