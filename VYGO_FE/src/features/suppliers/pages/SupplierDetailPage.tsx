import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { supplierMessages } from '../../../shared/i18n/supplierMessages'
import { ApiError } from '../../../shared/api/client'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { SupplierAvatar } from '../components/SupplierCard'
import SupplierTrustReportPanel from '../components/SupplierTrustReportPanel'
import SupplierAssessmentSummary from '../components/SupplierAssessmentSummary'
import { suppliersApi, tagName } from '../api/suppliersApi'
import type { Supplier, SupplierTrustReport } from '../api/suppliersApi'
import SupplierProducts from '../../catalog/components/SupplierProducts'
import { useAuth } from '../../auth/providers/AuthProvider'
import { useSupplierChat } from '../../trade/providers/SupplierChatProvider'
import PublicStorefrontSections from '../components/PublicStorefrontSections'
import SupplierActivity from '../components/SupplierActivity'
import useSupplierTranslation from '../hooks/useSupplierTranslation'
import SupplierTrustContent from '../components/SupplierTrustContent'
import { companyBrandAvatar } from '../model/companyBrandAssets'
import '../styles/suppliers.css'
import '../styles/storefront.css'
import '../styles/supplier-detail.css'

const profileTabs = [
  'supplier-story',
  'supplier-products',
  'supplier-capacity',
  'supplier-experience',
  'verification',
  'supplier-buying',
  'supplier-contact',
] as const
type ProfileTab = (typeof profileTabs)[number]

export default function SupplierDetailPage() {
  const { id = '' } = useParams()
  const { locale } = useLocale()
  const t = supplierMessages[locale]
  const vi = locale === 'vi'
  const { user } = useAuth()
  const { openChat } = useSupplierChat()
  const [originalProfile, setProfile] = useState<Supplier | null>(null)
  const refreshTrustReport = useCallback((report: SupplierTrustReport) => {
    setProfile((current) =>
      current?.id === report.supplierId
        ? {
            ...current,
            trustLevel: report.level,
            trustReport: report,
            activeL3ScopeCount: report.l3Scopes?.filter((s) => s.status === 'Approved').length,
          }
        : current,
    )
  }, [])
  const {
    profile,
    status: translationStatus,
    retry: retryTranslation,
  } = useSupplierTranslation(originalProfile, locale)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const location = useLocation()
  const navigate = useNavigate()
  const activeTab: ProfileTab = profileTabs.find((tab) => location.hash === `#${tab}`) ?? 'supplier-story'
  const setActiveTab = (tab: ProfileTab) => {
    void navigate(
      { pathname: location.pathname, search: location.search, hash: `#${tab}` },
      { replace: true, preventScrollReset: true },
    )
  }

  useEffect(() => {
    if (status !== 'ready' || !location.hash) return
    const frame = window.requestAnimationFrame(() =>
      document.getElementById(activeTab)?.scrollIntoView({ block: 'start' }),
    )
    return () => window.cancelAnimationFrame(frame)
  }, [status, activeTab, location.hash])

  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')
    void suppliersApi
      .detail(id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setProfile(data)
          setStatus('ready')
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setStatus(error instanceof ApiError && error.status === 404 ? 'missing' : 'error')
      })
    return () => controller.abort()
  }, [id, attempt])

  if (status === 'loading')
    return (
      <div className="page-message" role="status">
        {t.loading}
      </div>
    )
  if (status !== 'ready' || !profile)
    return (
      <div className="page-message">
        <p>{status === 'missing' ? t.detailMissing : t.errorText}</p>
        {status === 'error' && (
          <button type="button" className="button" onClick={() => setAttempt((value) => value + 1)}>
            {t.retry}
          </button>
        )}
        <Link className="text-link" to="/suppliers">
          {t.backDirectory}
        </Link>
      </div>
    )

  const canConnect = !user || user.roles.includes('Buyer')
  const rfqUrl = `/buyer/rfqs/new?seller=${encodeURIComponent(profile.id)}`
  const capacity =
    profile.monthlyCapacityTons === null
      ? t.notDeclared
      : new Intl.NumberFormat(locale).format(profile.monthlyCapacityTons)
  const storefront = profile.storefront
  const brandAvatar = companyBrandAvatar(profile.displayName)
  const connectionLabel = vi ? 'Yêu cầu báo giá' : 'Request a quote'

  return (
    <div className={`directory-page storefront-public supplier-showcase sp-theme-${storefront?.theme ?? 'forest'}`}>
      <div className="directory-breadcrumb">
        <div className="overview-container">
          <nav aria-label={vi ? 'Đường dẫn' : 'Breadcrumb'}>
            <Link to="/suppliers">{t.nav}</Link>
            <OverviewIcon name="chevron" size={12} />
            <strong>{vi ? 'Hồ sơ nhà cung cấp' : 'Supplier profile'}</strong>
          </nav>
          <Link className="sd-back" to="/suppliers">
            <OverviewIcon name="arrow" size={15} />
            {t.backDirectory}
          </Link>
        </div>
      </div>

      <div className="overview-container sd-container">
        <header className="sd-hero">
          <svg className="sd-contours" viewBox="0 0 1100 500" preserveAspectRatio="none" fill="none" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((line) => (
              <path
                key={line}
                d={`M-80 ${280 + line * 26} C180 ${110 + line * 24} 300 ${580 + line * 18} 670 ${330 + line * 30} S1050 ${80 + line * 28} 1190 ${210 + line * 30}`}
              />
            ))}
          </svg>
          <a
            className={`sd-trust-tag level-${profile.trustLevel}`}
            href="#verification"
            onClick={(event) => {
              event.preventDefault()
              setActiveTab('verification')
            }}
            title={vi ? 'Xem phạm vi xác minh' : 'View verification scope'}
          >
            <OverviewIcon name={profile.trustLevel > 0 ? 'verified' : 'document'} size={19} />
            <strong>L{profile.trustLevel}</strong>
            <span>{[t.L0, t.L1, t.L2, t.L3][profile.trustLevel] ?? t.L0}</span>
            {profile.trustLevel === 3 && profile.activeL3ScopeCount !== undefined && (
              <small>
                {profile.activeL3ScopeCount} {vi ? 'phạm vi còn hiệu lực' : 'active scopes'}
              </small>
            )}
          </a>
          <div className="sd-identity">
            <div className="sd-brand-row">
              <SupplierAvatar supplier={profile} />
              <div>
                <span className="supplier-type">{t[profile.sellerType]}</span>
                <p className="supplier-location">
                  <OverviewIcon name="pin" size={15} />
                  {profile.province}, {vi ? 'Việt Nam' : 'Vietnam'}
                </p>
              </div>
            </div>
            <h1>{profile.displayName}</h1>
            {storefront?.tagline && <p className="sd-tagline">{storefront.tagline}</p>}
            {canConnect && (
              <div className="sd-hero-actions">
                <Link className="sd-primary" to={rfqUrl}>
                  {connectionLabel}
                  <OverviewIcon name="arrow" size={18} />
                </Link>
                <button
                  type="button"
                  className="sd-secondary"
                  onClick={() => openChat({ sellerId: profile.id, label: profile.displayName })}
                >
                  <OverviewIcon name="chat" size={18} />
                  {vi ? 'Trao đổi' : 'Message supplier'}
                </button>
              </div>
            )}
          </div>
          <div className="sd-visual">
            <div
              className={`sd-cover${storefront?.coverDataUrl ? '' : brandAvatar ? ' sd-cover-brand' : ' sd-cover-fallback'}`}
            >
              {storefront?.coverDataUrl ? (
                <img
                  src={storefront.coverDataUrl}
                  alt={vi ? `Ảnh bìa của ${profile.displayName}` : `${profile.displayName} storefront cover`}
                  fetchPriority="high"
                />
              ) : brandAvatar ? (
                <img
                  src={brandAvatar}
                  alt={vi ? `Logo ${profile.displayName}` : `${profile.displayName} logo`}
                  fetchPriority="high"
                />
              ) : (
                <>
                  <OverviewIcon name="sprout" size={110} />
                  <p>{vi ? 'Từ đất lành,\nđến kết nối.' : 'Rooted in\ngood connections.'}</p>
                </>
              )}
            </div>
            <span className="sd-visual-caption">
              {vi ? 'NÔNG SẢN VIỆT · KẾT NỐI GIÁ TRỊ' : 'VIETNAMESE AGRICULTURE · SHARED VALUE'}
            </span>
          </div>
        </header>

        <div className="sd-facts" aria-label={vi ? 'Thông tin nhanh' : 'At a glance'}>
          <div>
            <OverviewIcon name="box" size={23} />
            <div>
              <span>{vi ? 'Tổng công suất khai báo' : 'Declared total capacity'}</span>
              <p>
                {capacity}
                {profile.monthlyCapacityTons !== null && <small>{t.tons}</small>}
              </p>
            </div>
          </div>
          <div>
            <OverviewIcon name="sprout" size={23} />
            <div>
              <span>{t.productGroups}</span>
              <p>{profile.categories.map((category) => tagName(category, locale)).join(' · ') || t.notDeclared}</p>
            </div>
          </div>
          <div>
            <OverviewIcon name="globe" size={23} />
            <div>
              <span>{vi ? 'Thị trường hướng đến' : 'Target markets'}</span>
              <p>{profile.markets.map((market) => tagName(market, locale)).join(' · ') || t.noMarket}</p>
            </div>
          </div>
        </div>

        <div className="sd-section-nav" role="tablist" aria-label={vi ? 'Nội dung hồ sơ' : 'Profile sections'}>
          {profileTabs.map((tab, index) => (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`tab-${tab}`}
              aria-controls={tab}
              aria-selected={activeTab === tab}
              tabIndex={activeTab === tab ? 0 : -1}
              onClick={() => setActiveTab(tab)}
              onKeyDown={(event) => {
                let next: number
                if (event.key === 'ArrowRight') next = (index + 1) % profileTabs.length
                else if (event.key === 'ArrowLeft') next = (index + profileTabs.length - 1) % profileTabs.length
                else if (event.key === 'Home') next = 0
                else if (event.key === 'End') next = profileTabs.length - 1
                else return
                event.preventDefault()
                setActiveTab(profileTabs[next])
                document.getElementById(`tab-${profileTabs[next]}`)?.focus()
              }}
            >
              <span>0{index + 1}</span>
              {
                (vi
                  ? ['Giới thiệu', 'Nông sản', 'Năng lực', 'Kinh nghiệm', 'Xác minh', 'Đặt hàng', 'Kết nối']
                  : ['About', 'Products', 'Capabilities', 'Experience', 'Verification', 'Ordering', 'Contact'])[index]
              }
            </button>
          ))}
        </div>

        {locale === 'en' && (
          <div className="sd-translation-notice" role="status" aria-live="polite">
            {translationStatus === 'loading' && <>Translating supplier content into English…</>}
            {translationStatus === 'translated' && (
              <>Automatically translated into English. Seller-provided English descriptions are preserved.</>
            )}
            {translationStatus === 'error' && (
              <>
                English translation is currently unavailable. Showing the original content.{' '}
                <button type="button" onClick={retryTranslation}>
                  Try again
                </button>
              </>
            )}
          </div>
        )}

        <div
          id="supplier-story"
          className="sd-tab-panel"
          role="tabpanel"
          aria-labelledby="tab-supplier-story"
          tabIndex={0}
          hidden={activeTab !== 'supplier-story'}
        >
          <div className="sd-about-layout">
            <div className="sd-about-content">
              <section className="supplier-detail-section sd-story">
                <div className="sd-section-kicker">
                  <span>01 /</span>
                  {vi ? 'CÂU CHUYỆN & GIÁ TRỊ' : 'STORY & VALUES'}
                </div>
                <h2>{t.overview}</h2>
                <SupplierTrustContent profile={profile} section="identity" />
                {locale === 'en' && !profile.descriptionEn?.trim() && (
                  <span className="original-content">{t.originalContent}</span>
                )}
                <p className="supplier-full-description">
                  {locale === 'en' && profile.descriptionEn ? profile.descriptionEn : profile.descriptionVi}
                </p>
                <div className="sd-offering">
                  <h3>{t.productGroups}</h3>
                  <div className="supplier-tags">
                    {profile.categories.map((category) => (
                      <Link key={category.code} to={`/suppliers?category=${encodeURIComponent(category.code)}`}>
                        {tagName(category, locale)}
                        <OverviewIcon name="arrow" size={13} />
                      </Link>
                    ))}
                  </div>
                </div>
                <div className="sd-offering">
                  <h3>{vi ? 'Thị trường hướng đến' : 'Target markets'}</h3>
                  <div className="supplier-tags">
                    {profile.markets.length ? (
                      profile.markets.map((market) => (
                        <Link key={market.code} to={`/suppliers?market=${encodeURIComponent(market.code)}`}>
                          {tagName(market, locale)}
                          <OverviewIcon name="arrow" size={13} />
                        </Link>
                      ))
                    ) : (
                      <p>{t.noMarket}</p>
                    )}
                  </div>
                </div>
                <p className="supplier-declaration">
                  <OverviewIcon name="document" size={15} />
                  {t.declaration}
                </p>
              </section>
              <PublicStorefrontSections profile={profile} section="about" />
            </div>
            <SupplierActivity activity={profile.activity} vi={vi} />
          </div>
        </div>

        <div
          id="supplier-capacity"
          className="sd-tab-panel"
          role="tabpanel"
          aria-labelledby="tab-supplier-capacity"
          tabIndex={0}
          hidden={activeTab !== 'supplier-capacity'}
        >
          <div className="sd-section-kicker">
            <span>03 /</span>
            {vi ? 'NĂNG LỰC CUNG ỨNG' : 'SUPPLY CAPABILITIES'}
          </div>
          <PublicStorefrontSections profile={profile} section="capacity" />
        </div>

        <div
          id="supplier-experience"
          className="sd-tab-panel"
          role="tabpanel"
          aria-labelledby="tab-supplier-experience"
          tabIndex={0}
          hidden={activeTab !== 'supplier-experience'}
        >
          <div className="sd-section-kicker">
            <span>04 /</span>
            {vi ? 'KINH NGHIỆM CUNG ỨNG' : 'SUPPLY EXPERIENCE'}
          </div>
          <PublicStorefrontSections profile={profile} section="experience" />
          {!storefront?.exportMarkets && !storefront?.customerSegments && !storefront?.experiences?.length && (
            <p className="supplier-declaration">
              {vi
                ? 'Doanh nghiệp chưa cung cấp thông tin kinh nghiệm cung ứng.'
                : 'The supplier has not provided supply experience details.'}
            </p>
          )}
        </div>

        <div
          id="supplier-buying"
          className="sd-tab-panel"
          role="tabpanel"
          aria-labelledby="tab-supplier-buying"
          tabIndex={0}
          hidden={activeTab !== 'supplier-buying'}
        >
          <div className="sd-section-kicker">
            <span>06 /</span>
            {vi ? 'ĐIỀU KIỆN ĐẶT HÀNG' : 'ORDERING TERMS'}
          </div>
          <SupplierTrustContent profile={profile} section="buying" />
          <PublicStorefrontSections profile={profile} section="contact" />
        </div>

        <div
          id="supplier-contact"
          className="sd-tab-panel"
          role="tabpanel"
          aria-labelledby="tab-supplier-contact"
          tabIndex={0}
          hidden={activeTab !== 'supplier-contact'}
        >
          <div className="sd-contact-panel">
            <div className="sd-section-kicker">
              <span>07 /</span>
              {vi ? 'BẮT ĐẦU MỘT KẾT NỐI' : 'START A CONVERSATION'}
            </div>
            <h2>{vi ? 'Cùng mở lối hợp tác.' : 'Let’s grow together.'}</h2>
            <p>
              {vi
                ? 'Trao đổi nhu cầu, tìm hiểu nông sản và thống nhất điều kiện cung ứng trực tiếp với nhà cung cấp.'
                : 'Discuss your needs, discover products and agree on supply terms directly with the supplier.'}
            </p>
            {canConnect && (
              <div className="sd-hero-actions">
                <Link className="sd-primary" to={rfqUrl}>
                  {connectionLabel}
                  <OverviewIcon name="arrow" size={18} />
                </Link>
                <button
                  type="button"
                  className="sd-secondary"
                  onClick={() => openChat({ sellerId: profile.id, label: profile.displayName })}
                >
                  <OverviewIcon name="chat" size={18} />
                  {vi ? 'Trao đổi' : 'Message supplier'}
                </button>
              </div>
            )}
            <PublicStorefrontSections profile={profile} contacts />
          </div>
        </div>
        <div
          id="verification"
          className="sd-tab-panel"
          role="tabpanel"
          aria-labelledby="tab-verification"
          tabIndex={0}
          hidden={activeTab !== 'verification'}
        >
          <SupplierAssessmentSummary
            key={`assessment-${profile.id}`}
            profile={originalProfile ?? profile}
            onRefresh={refreshTrustReport}
          />
          <SupplierTrustReportPanel
            key={profile.id}
            profile={originalProfile ?? profile}
            onRefresh={refreshTrustReport}
            embedded
          />
        </div>

        <div
          id="supplier-products"
          className="sd-tab-panel sd-products"
          role="tabpanel"
          aria-labelledby="tab-supplier-products"
          tabIndex={0}
          hidden={activeTab !== 'supplier-products'}
        >
          <div className="sd-section-kicker">
            <span>02 /</span>
            {vi ? 'TỪ NHÀ CUNG CẤP' : 'FROM THIS SUPPLIER'}
          </div>
          {activeTab === 'supplier-products' && <SupplierProducts key={profile.id} sellerId={profile.id} />}
        </div>
      </div>
    </div>
  )
}
