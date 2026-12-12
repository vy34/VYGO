import '../../../shared/styles/page-titles.css'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import WorkQueue from '../components/WorkQueue'
import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation, useMatch } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { ApiError } from '../../../shared/api/client'
import { workspaceApi } from '../api/workspaceApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon, { type OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import WorkspaceNavigation from '../components/WorkspaceNavigation'
import WorkspaceOverview, { WorkspaceOverviewCard, WorkspaceTransactionCard } from '../components/WorkspaceOverview'
import { tradeWorkspaceLabels } from '../i18n/workspaceMessages'
import { buyerCategories, readBuyerOnboarding } from '../../onboarding/model/buyerOnboarding'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import { findCountry } from '../../../shared/data/countries'
import { tradeApi } from '../../trade/api/tradeApi'
import type { Matching, RfqPage } from '../../trade/api/tradeApi'
import type { BuyerPerformance, OrderActivity } from '../api/workspaceApi'
import { sourcingApi, type BuyerSourcingPage } from '../../trade/api/sourcingApi'
import BuyerLedger from '../components/BuyerLedger'
import '../styles/seller-workspace.css'
import '../styles/buyer-workspace.css'
import '../styles/seller-customers.css'

export default function BuyerWorkspace() {
  const { user } = useAuth()
  const { locale, t } = useLocale()
  const location = useLocation()
  const isOverview = useMatch('/buyer')
  const [access, setAccess] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setAccess('loading')
    void workspaceApi
      .checkAccess('buyer', controller.signal)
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
        <button className="button" onClick={() => setAttempt((value) => value + 1)}>
          {t.retry}
        </button>
      </div>
    )
  return (
    <section
      className={`seller-studio buyer-studio${isOverview ? ' workspace-studio--overview' : ''}`}
      aria-label={t.buyerWorkspace}
    >
      <WorkspaceNavigation role="Buyer" />
      <div className="ss-layout">
        <div className="ss-body">
          {location.state?.onboardingComplete === 'Buyer' && (
            <ToastNotice variant="success">
              <OverviewIcon name="check" size={17} />
              {locale === 'vi' ? 'Đã lưu hồ sơ mua hàng của bạn.' : 'Your sourcing profile has been saved.'}
            </ToastNotice>
          )}
          <Outlet />
        </div>
      </div>
    </section>
  )
}

type Summary = {
  userId?: string
  requests?: RfqPage
  matching?: Matching
  activity?: OrderActivity
  failed: boolean
}

type Ledger = {
  userId?: string
  months: number
  performance?: BuyerPerformance
  sourcing?: BuyerSourcingPage
  performanceFailed: boolean
  sourcingFailed: boolean
}

export function BuyerOverview() {
  const { user } = useAuth()
  const { locale, t } = useLocale()
  const vi = locale === 'vi'
  const userId = user?.id
  const [summary, setSummary] = useState<Summary | null>(null)
  const [ledger, setLedger] = useState<Ledger | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [ledgerAttempt, setLedgerAttempt] = useState(0)
  const [ledgerMonths, setLedgerMonths] = useState(12)
  useEffect(() => {
    const controller = new AbortController()
    void Promise.allSettled([
      tradeApi.list(1, controller.signal, { kind: 'Quotation' }),
      tradeApi.overviewMatching(controller.signal),
      workspaceApi.orderActivity('buyer', 12, controller.signal),
    ]).then(([requests, matching, activity]) => {
      if (controller.signal.aborted) return
      setSummary({
        userId,
        requests: requests.status === 'fulfilled' ? requests.value : undefined,
        matching: matching.status === 'fulfilled' ? matching.value : undefined,
        activity: activity.status === 'fulfilled' ? activity.value : undefined,
        failed: [requests, matching, activity].some((result) => result.status === 'rejected'),
      })
    })
    return () => controller.abort()
  }, [attempt, userId])
  useEffect(() => {
    const controller = new AbortController()
    void Promise.allSettled([
      workspaceApi.buyerPerformance(ledgerMonths, controller.signal),
      sourcingApi.requests(1, controller.signal, ledgerMonths),
    ]).then(([performance, sourcing]) => {
      if (controller.signal.aborted) return
      setLedger({
        userId,
        months: ledgerMonths,
        performance: performance.status === 'fulfilled' ? performance.value : undefined,
        sourcing: sourcing.status === 'fulfilled' ? sourcing.value : undefined,
        performanceFailed: performance.status === 'rejected',
        sourcingFailed: sourcing.status === 'rejected',
      })
    })
    return () => controller.abort()
  }, [attempt, ledgerAttempt, ledgerMonths, userId])
  const current = summary?.userId === userId ? summary : null
  const currentLedger = ledger?.userId === userId && ledger?.months === ledgerMonths ? ledger : null

  const profile = user ? readBuyerOnboarding(user).profile : undefined
  const copy = onboardingMessages[locale]
  const companyName = profile?.companyName.trim() || user?.companyName || user?.displayName
  const categories = new Map(copy.choices.category.map(([code, label]) => [code, label]))
  const choice = (options: string[][], value?: string) =>
    value ? (options.find(([code]) => code === value)?.[1] ?? value) : undefined
  const country = findCountry(profile?.country ?? '')?.[locale] ?? profile?.country
  const categoryNames = profile
    ? buyerCategories(profile)
        .map((code) => categories.get(code) ?? code)
        .join(', ')
    : ''
  const address = [profile?.businessAddress?.trim(), country].filter(Boolean).join(' · ')
  const matching = current?.matching
  const matches = matching?.items.slice(0, 3)
  const number = new Intl.NumberFormat(locale)
  const performance = currentLedger?.performance
  const facts = [
    [copy.businessType, choice(copy.choices.businessType, profile?.businessType)],
    [copy.companySize, choice(copy.choices.companySize, profile?.companySize)],
    [copy.taxId, profile?.taxId?.trim()],
    [copy.contactName, profile?.contactName?.trim()],
    [copy.phone, profile?.phone?.trim()],
    ['Email', profile?.contactEmail?.trim()],
    ['Website', profile?.website?.trim()],
  ].filter(([, value]) => value)
  const demand = [
    profile?.quantity ? `${profile.quantity} ${choice(copy.choices.unit, profile.unit) ?? ''}`.trim() : '',
    choice(copy.choices.frequency, profile?.frequency),
    choice(copy.choices.incoterm, profile?.incoterm),
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <WorkspaceOverview
      workspace="buyer"
      name={companyName}
      nameLoading={!user}
      mark={
        <span className="workspace-overview-monogram" aria-hidden="true">
          {companyName?.trim().charAt(0).toLocaleUpperCase(locale) || <OverviewIcon name="sprout" size={20} />}
        </span>
      }
      address={address}
      attention={<WorkQueue workspace="buyer" />}
      insights={
        <BuyerLedger
          months={ledgerMonths}
          onMonthsChange={(months) => {
            setLedger(null)
            setLedgerMonths(months)
          }}
          data={performance}
          failed={!!currentLedger?.performanceFailed}
          sourcing={currentLedger?.sourcing}
          sourcingFailed={!!currentLedger?.sourcingFailed}
          categories={categories}
          onRetry={() => {
            setLedger(null)
            setLedgerAttempt((value) => value + 1)
          }}
        />
      }
      status={
        !current ? (
          <p role="status">{t.checking}</p>
        ) : current.failed ? (
          <p role="alert" className="workspace-overview-feedback">
            {vi ? 'Một số thông tin chưa tải được.' : 'Some information could not be loaded.'}{' '}
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setSummary(null)
                setAttempt((value) => value + 1)
              }}
            >
              {t.retry}
            </button>
          </p>
        ) : null
      }
    >
      <WorkspaceTransactionCard workspace="buyer" requests={current?.requests} activity={current?.activity} />
      <WorkspaceOverviewCard title={vi ? 'Hồ sơ' : 'Profile'} icon="document" variant="profile">
        {facts.length > 0 && (
          <dl className="workspace-overview-facts workspace-overview-profile-facts">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {categoryNames && (
          <div className="workspace-overview-profile-categories">
            <h3>{vi ? 'Ngành hàng cần mua' : 'Sourcing categories'}</h3>
            <p>{categoryNames}</p>
          </div>
        )}
        <div className="workspace-overview-profile-products">
          <div className="workspace-overview-profile-products-heading">
            <h3>{tradeWorkspaceLabels.buyerNeeds[locale]}</h3>
            <Link className="workspace-overview-add-product" to="/buyer/onboarding?edit=1&next=%2Fbuyer">
              <OverviewIcon name="edit" size={15} />
              {vi ? 'Cập nhật' : 'Update'}
            </Link>
          </div>
          {demand && <p className="workspace-overview-note">{demand}</p>}
        </div>
      </WorkspaceOverviewCard>
      <WorkspaceOverviewCard title={vi ? 'Nhà cung cấp' : 'Suppliers'} icon="handshake" variant="buyers">
        <ul className="customer-funnel" aria-label={vi ? 'Nhà cung cấp theo mức độ' : 'Suppliers by stage'}>
          <li>
            <Link to="/buyer/matching">
              <span>{vi ? 'Phù hợp' : 'Matching'}</span>
              <strong>{number.format(matching?.savedCriteriaTotalCount ?? matching?.totalCount ?? 0)}</strong>
            </Link>
          </li>
          <li>
            <Link to="/buyer/requests">
              <span>{vi ? 'Đã gửi yêu cầu' : 'Requested'}</span>
              <strong>{number.format(performance?.sourcing.requests ?? 0)}</strong>
            </Link>
          </li>
          <li>
            <Link to="/buyer/sales">
              <span>{vi ? 'Đã mua' : 'Bought from'}</span>
              <strong>{number.format(performance?.suppliers ?? 0)}</strong>
            </Link>
          </li>
          <li>
            <Link to="/buyer/sales">
              <span>{vi ? 'Mua lại' : 'Repeat'}</span>
              <strong>{number.format(performance?.repeatSuppliers ?? 0)}</strong>
            </Link>
          </li>
        </ul>
        <div className="customer-overview-follow-ups">
          <h3>{vi ? 'Nên kết nối' : 'Connect next'}</h3>
          {!current ? (
            <p role="status">{vi ? 'Đang tìm nhà cung cấp…' : 'Finding suppliers…'}</p>
          ) : !matches?.length ? (
            <p className="workspace-overview-note">
              {current.matching
                ? vi
                  ? 'Chưa có nhà cung cấp phù hợp.'
                  : 'No matching suppliers yet.'
                : vi
                  ? 'Chưa tải được nhà cung cấp phù hợp.'
                  : 'Could not load matching suppliers.'}
            </p>
          ) : (
            <ul className="customer-mini-list">
              {matches.map((item) => {
                const reason = item.reasons
                  .filter((row) => row.code === 'Category')
                  .map((row) => categories.get(row.value) ?? row.value)
                  .join(', ')
                return (
                  <li key={item.sellerId}>
                    <Link className="customer-overview-company" to={`/suppliers/${item.sellerId}`}>
                      {item.name}
                    </Link>
                    <small className="customer-overview-context">
                      {[`L${item.trustLevel}`, reason, item.province].filter(Boolean).join(' · ')}
                    </small>
                    <Link
                      className="customer-overview-action"
                      to={`/buyer/messages?seller=${encodeURIComponent(item.sellerId)}`}
                      aria-label={vi ? `Kết nối với ${item.name}` : `Connect with ${item.name}`}
                    >
                      {vi ? 'Kết nối' : 'Connect'}
                      <OverviewIcon name="arrow" size={13} />
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </WorkspaceOverviewCard>
    </WorkspaceOverview>
  )
}

export function BuyerNeeds() {
  const { user } = useAuth()
  const { locale } = useLocale()
  const [page, setPage] = useState(0)
  const [turning, setTurning] = useState<{ from: number; direction: 'next' | 'previous' } | null>(null)
  if (!user) return null
  const vi = locale === 'vi'
  const copy = onboardingMessages[locale]
  const p = readBuyerOnboarding(user).profile
  const choice = (options: string[][], value: string) =>
    value ? (options.find(([code]) => code === value)?.[1] ?? value) : copy.empty
  const sections: {
    id: string
    title: string
    description: string
    icon: OverviewIconName
    fields: [string, string, 'text' | 'standard' | 'short'][]
  }[] = [
    {
      id: 'products',
      title: vi ? 'Sản phẩm cần tìm' : 'Products to source',
      description: vi
        ? 'Ngành hàng, thông số và quy mô mua hàng.'
        : 'Categories, specifications and purchasing volume.',
      icon: 'box',
      fields: [
        [
          copy.category,
          buyerCategories(p)
            .map((value) => choice(copy.choices.category, value))
            .join(', ') || copy.empty,
          'standard',
        ],
        [copy.specifications, p.specifications, 'text'],
        [copy.quantity, p.quantity ? `${p.quantity} ${choice(copy.choices.unit, p.unit)}` : '', 'short'],
        [copy.frequency, choice(copy.choices.frequency, p.frequency), 'standard'],
      ],
    },
    {
      id: 'purchasing',
      title: vi ? 'Kế hoạch mua hàng' : 'Purchasing plan',
      description: vi ? 'Giao nhận, ngân sách và các điều kiện thương mại.' : 'Delivery, budget and commercial terms.',
      icon: 'globe',
      fields: [
        [copy.destination, p.destination, 'text'],
        [copy.incoterm, choice(copy.choices.incoterm, p.incoterm), 'standard'],
        [copy.budget, p.budget, 'short'],
        [copy.currency, p.currency, 'standard'],
        [copy.paymentTerms, p.paymentTerms, 'text'],
        [copy.packaging, p.packaging, 'text'],
        [copy.sampleRequirements, p.sampleRequirements, 'text'],
      ],
    },
    {
      id: 'criteria',
      title: copy.steps[2],
      description: vi ? 'Những yêu cầu bạn đặt ra cho nhà cung cấp.' : 'The standards you require from suppliers.',
      icon: 'shield',
      fields: [
        [
          copy.verificationLevel,
          p.verificationLevel === '0' ? (vi ? 'Không giới hạn' : 'No minimum') : `L${p.verificationLevel}+`,
          'short',
        ],
        [copy.certificates, p.certificates.join(', ') || copy.noCertificates, 'text'],
        [copy.requireVerifiedL3Scope, p.requireVerifiedL3Scope ? copy.yes : copy.no, 'short'],
        [copy.factoryAudit, p.factoryAudit ? copy.yes : copy.no, 'short'],
        [copy.traceability, p.traceability ? copy.yes : copy.no, 'short'],
        [copy.otherCriteria, p.otherCriteria, 'text'],
      ],
    },
  ]
  function turnPage(next: number) {
    if (turning || next === page || next < 0 || next >= sections.length) return
    setTurning({ from: page, direction: next > page ? 'next' : 'previous' })
    setPage(next)
  }
  function pageContent(index: number, ghost = false) {
    const section = sections[index]
    return (
      <>
        <header className="buyer-sourcing-record-heading">
          <span className="buyer-sourcing-record-number" aria-hidden="true">
            0{index + 1}
            <OverviewIcon name={section.icon} size={21} />
          </span>
          <h2 id={ghost ? undefined : 'buyer-sourcing-current-title'}>{section.title}</h2>
          <p>{section.description}</p>
        </header>
        <div className="buyer-sourcing-record-content">
          <dl>
            {section.fields.map(([label, value, size]) => (
              <div key={label} data-field-size={size}>
                <dt>{label}</dt>
                <dd
                  className={
                    !value || value === copy.empty || value === copy.noCertificates ? 'buyer-sourcing-empty' : undefined
                  }
                >
                  {value || copy.empty}
                </dd>
              </div>
            ))}
          </dl>
          {section.id === 'criteria' && (
            <p className="buyer-criteria-notice">
              <OverviewIcon name="shield" size={16} />
              <span>{copy.criteriaNotice}</span>
            </p>
          )}
        </div>
        <div className="buyer-sourcing-page-number" aria-hidden="true">
          <span>VYGO · {vi ? 'HỒ SƠ MUA HÀNG' : 'SOURCING DOSSIER'}</span>
          <span>0{index + 1}</span>
        </div>
      </>
    )
  }
  return (
    <div className="buyer-needs buyer-sourcing-page">
      <header className="ss-page-heading">
        <div>
          <h1 className="workspace-page-title">
            <OverviewIcon name="request" size={22} />
            {tradeWorkspaceLabels.buyerNeeds[locale]}
          </h1>
        </div>
        <div className="buyer-needs-actions">
          <Link className="buyer-edit-action" to="/buyer/onboarding?edit=1&next=%2Fbuyer%2Fneeds">
            <OverviewIcon name="edit" size={16} />
            {vi ? 'Chỉnh sửa nhu cầu' : 'Edit sourcing needs'}
          </Link>
          <Link className="buyer-edit-action" to="/buyer/sourcing-requests">
            <OverviewIcon name="handshake" size={16} />
            {tradeWorkspaceLabels.buyerSourcingPosts[locale]}
          </Link>
        </div>
      </header>
      <div className="buyer-sourcing-notebook">
        <aside className="buyer-sourcing-book-cover" aria-label={vi ? 'Mục lục hồ sơ' : 'Dossier contents'}>
          <nav className="buyer-sourcing-index" aria-label={vi ? 'Các phần nhu cầu mua hàng' : 'Sourcing sections'}>
            {sections.map((section, index) => (
              <button
                type="button"
                key={section.id}
                aria-pressed={page === index}
                aria-controls="buyer-sourcing-current-page"
                disabled={!!turning}
                onClick={() => turnPage(index)}
              >
                <span aria-hidden="true">0{index + 1}</span>
                {section.title}
                <OverviewIcon name="arrow" size={15} />
              </button>
            ))}
          </nav>
          <div className="buyer-sourcing-colophon" aria-hidden="true">
            <span>VYGO</span>
            <span>{vi ? 'Gieo kết nối · Gặt giá trị' : 'Rooted in connection · Grown in trust'}</span>
            <OverviewIcon name="sprout" size={15} />
          </div>
        </aside>
        <div className="buyer-sourcing-page-stack" data-direction={turning?.direction}>
          {sections.map((section, index) => (
            <section
              key={section.id}
              className="buyer-sourcing-record"
              id={page === index ? 'buyer-sourcing-current-page' : undefined}
              aria-labelledby={page === index ? 'buyer-sourcing-current-title' : undefined}
              hidden={page !== index}
              inert={page !== index}
              tabIndex={page === index ? 0 : -1}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                event.preventDefault()
                turnPage(page + (event.key === 'ArrowRight' ? 1 : -1))
              }}
            >
              {pageContent(index, page !== index)}
            </section>
          ))}
          {turning && (
            <div
              className="buyer-sourcing-turning-sheet"
              aria-hidden="true"
              inert
              onAnimationEnd={(event) => {
                if (event.target === event.currentTarget) setTurning(null)
              }}
            >
              {pageContent(turning.from, true)}
            </div>
          )}
        </div>
      </div>
      <footer className="buyer-sourcing-footer">
        <nav className="buyer-sourcing-pagination" aria-label={vi ? 'Lật trang hồ sơ' : 'Turn dossier pages'}>
          <button type="button" disabled={page === 0 || !!turning} onClick={() => turnPage(page - 1)}>
            <OverviewIcon name="arrow" size={17} />
            <span>{vi ? 'Trang trước' : 'Previous'}</span>
          </button>
          <span role="status" aria-live="polite">
            {vi ? 'Trang' : 'Page'} {page + 1} / {sections.length}
            <small>{sections[page].title}</small>
          </span>
          <button type="button" disabled={page === sections.length - 1 || !!turning} onClick={() => turnPage(page + 1)}>
            <span>{vi ? 'Trang sau' : 'Next'}</span>
            <OverviewIcon name="arrow" size={17} />
          </button>
        </nav>
        <Link className="buyer-edit-action" to="/buyer/matching">
          {vi ? 'Xem nhà cung cấp phù hợp' : 'View matching suppliers'}
          <OverviewIcon name="arrow" size={16} />
        </Link>
      </footer>
    </div>
  )
}

export function BuyerCompanyProfile() {
  const { user } = useAuth()
  const { locale } = useLocale()
  const [activeTab, setActiveTab] = useState('company')
  if (!user) return null
  const vi = locale === 'vi'
  const p = readBuyerOnboarding(user).profile
  const copy = onboardingMessages[locale]
  const choice = (options: string[][], value: string) =>
    value ? options.find(([code]) => code === value)?.[1] || value : copy.empty
  const sections: { id: string; title: string; icon: OverviewIconName; fields: [string, string, string][] }[] = [
    {
      id: 'company',
      title: vi ? 'Thông tin doanh nghiệp' : 'Company details',
      icon: 'briefcase',
      fields: [
        [copy.companyName, p.companyName, 'text'],
        [copy.country, findCountry(p.country)?.[locale] ?? p.country, 'standard'],
        [copy.businessType, choice(copy.choices.businessType, p.businessType), 'standard'],
        [copy.companySize, choice(copy.choices.companySize, p.companySize), 'standard'],
        [copy.taxId, p.taxId, 'code'],
        [copy.registrationNumber, p.registrationNumber, 'code'],
        [copy.businessAddress, p.businessAddress, 'text'],
        [copy.website, p.website, 'text'],
      ],
    },
    {
      id: 'contact',
      title: vi ? 'Người liên hệ' : 'Purchasing contact',
      icon: 'handshake',
      fields: [
        [copy.contactName, p.contactName, 'text'],
        [copy.contactEmail, p.contactEmail, 'standard'],
        [copy.phone, p.phone, 'standard'],
      ],
    },
    {
      id: 'delivery',
      title: vi ? 'Giao nhận hàng' : 'Delivery requirements',
      icon: 'box',
      fields: [
        [copy.recipientName, p.recipientName, 'text'],
        [copy.recipientPhone, p.recipientPhone, 'standard'],
        [copy.deliveryAddress, p.deliveryAddress, 'text'],
        [copy.postalCode, p.postalCode, 'code'],
        [copy.destination, p.destination, 'text'],
      ],
    },
  ]
  return (
    <div className="buyer-needs buyer-company-profile">
      <header className="ss-page-heading">
        <div>
          <h1 className="workspace-page-title">
            <OverviewIcon name="briefcase" size={22} />
            {vi ? 'Thông tin doanh nghiệp' : 'Company information'}
          </h1>
          <p>
            {vi
              ? 'Thông tin doanh nghiệp, người liên hệ và địa chỉ dùng cho kế hoạch mua hàng.'
              : 'Your company, purchasing contact and delivery details.'}
          </p>
        </div>
        <Link className="buyer-edit-action" to="/buyer/onboarding?edit=1&next=%2Fbuyer%2Fprofile">
          <OverviewIcon name="edit" size={16} />
          {vi ? 'Chỉnh sửa thông tin' : 'Edit information'}
        </Link>
      </header>
      <section className="buyer-profile-identity" aria-label={vi ? 'Hồ sơ doanh nghiệp' : 'Business profile'}>
        <svg
          className="buyer-profile-landscape"
          viewBox="0 0 1200 360"
          preserveAspectRatio="none"
          fill="none"
          aria-hidden="true"
        >
          <path d="M-80 270C120 150 235 430 510 265S865 100 1300 185" />
          <path d="M-80 282C120 162 235 442 510 277S865 112 1300 197" />
          <path d="M-80 294C120 174 235 454 510 289S865 124 1300 209" />
          <ellipse cx="970" cy="82" rx="94" ry="64" />
        </svg>
        <div className="buyer-profile-identity-copy">
          <div className="buyer-profile-identity-label">
            <span className="buyer-profile-monogram" aria-hidden="true">
              {p.companyName.trim().charAt(0).toLocaleUpperCase(locale) || 'V'}
            </span>
            <span className="buyer-profile-eyebrow">{vi ? 'DOANH NGHIỆP CỦA BẠN' : 'YOUR BUSINESS'}</span>
          </div>
          <h2>{p.companyName || copy.empty}</h2>
          <p className="buyer-profile-meta">
            {[
              p.businessType ? choice(copy.choices.businessType, p.businessType) : '',
              findCountry(p.country)?.[locale] ?? p.country,
            ]
              .filter(Boolean)
              .map((value, index) => (
                <span key={index}>
                  {index > 0 && <OverviewIcon name="pin" size={13} />}
                  {value}
                </span>
              ))}
          </p>
          <p className="buyer-profile-motto">
            {vi
              ? 'Khởi đầu từ sự thấu hiểu. Kết nối những giá trị bền lâu.'
              : 'Rooted in understanding. Growing lasting connections.'}
          </p>
        </div>
        <img className="buyer-profile-botanical" src="/images/connection/rice-watercolor.png" alt="" />
      </section>
      <div className="buyer-profile-tabs">
        <div
          className="buyer-profile-tablist"
          role="tablist"
          aria-orientation="vertical"
          aria-label={vi ? 'Thông tin hồ sơ' : 'Profile information'}
        >
          {sections.map((section, index) => (
            <button
              key={section.id}
              type="button"
              role="tab"
              id={`buyer-profile-tab-${section.id}`}
              aria-controls={`buyer-profile-panel-${section.id}`}
              aria-selected={activeTab === section.id}
              tabIndex={activeTab === section.id ? 0 : -1}
              onClick={() => setActiveTab(section.id)}
              onKeyDown={(event) => {
                const nextIndex =
                  event.key === 'ArrowDown' || event.key === 'ArrowRight'
                    ? (index + 1) % sections.length
                    : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
                      ? (index + sections.length - 1) % sections.length
                      : event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? sections.length - 1
                          : -1
                if (nextIndex < 0) return
                event.preventDefault()
                setActiveTab(sections[nextIndex].id)
                const tabs = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
                tabs?.[nextIndex]?.focus()
              }}
            >
              <OverviewIcon name={section.icon} size={17} />
              {section.title}
            </button>
          ))}
        </div>
        <div className="buyer-profile-panels">
          {sections.map((section) => (
            <section
              className="buyer-profile-card"
              key={section.id}
              role="tabpanel"
              id={`buyer-profile-panel-${section.id}`}
              aria-labelledby={`buyer-profile-tab-${section.id}`}
              hidden={activeTab !== section.id}
              tabIndex={0}
            >
              <dl>
                {section.fields.map(([label, value, size]) => (
                  <div key={label} data-field-size={size}>
                    <dt>{label}</dt>
                    <dd className={!value || value === copy.empty ? 'buyer-profile-empty' : undefined}>
                      {value || copy.empty}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
      <p className="buyer-criteria-notice">{copy.purchasingHint}</p>
    </div>
  )
}
