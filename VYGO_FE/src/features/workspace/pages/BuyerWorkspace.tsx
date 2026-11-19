import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { ApiError, getJson } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon, { type OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import WorkspaceNavigation from '../components/WorkspaceNavigation'
import { buyerCategories, readBuyerOnboarding } from '../../onboarding/model/buyerOnboarding'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import { findCountry } from '../../../shared/data/countries'
import { tradeApi } from '../../trade/api/tradeApi'
import type { Matching, Membership, RfqPage } from '../../trade/api/tradeApi'
import '../styles/seller-workspace.css'
import '../styles/buyer-workspace.css'

export default function BuyerWorkspace() {
  const { user } = useAuth()
  const { locale, t } = useLocale()
  const location = useLocation()
  const [access, setAccess] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setAccess('loading')
    void getJson('/api/v1/workspaces/buyer', controller.signal)
      .then(() => { if (!controller.signal.aborted) setAccess('ready') })
      .catch(error => { if (!controller.signal.aborted) setAccess(error instanceof ApiError && error.status === 403 ? 'forbidden' : 'error') })
    return () => controller.abort()
  }, [attempt, user?.id])
  if (access === 'loading') return <div className="page-message" role="status">{t.checking}</div>
  if (access !== 'ready') return <div className="page-message" role="alert"><p>{access === 'forbidden' ? t.forbiddenText : t.connectionError}</p><button className="button" onClick={() => setAttempt(value => value + 1)}>{t.retry}</button></div>
  return <section className="seller-studio buyer-studio" aria-label={t.buyerWorkspace}>
    <WorkspaceNavigation role="Buyer" />
    <div className="ss-layout"><div className="ss-body">
      {location.state?.onboardingComplete === 'Buyer' && <ToastNotice variant="success"><OverviewIcon name="check" size={17} />{locale === 'vi' ? 'Đã lưu hồ sơ mua hàng của bạn.' : 'Your sourcing profile has been saved.'}</ToastNotice>}
      <Outlet />
    </div></div>
  </section>
}

type Summary = { requests?: RfqPage; matching?: Matching; membership?: Membership; failed: boolean }

export function BuyerOverview() {
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [summary, setSummary] = useState<Summary | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setSummary(null)
    void Promise.allSettled([tradeApi.list(1, controller.signal, { kind: 'Quotation' }), tradeApi.matching(controller.signal), tradeApi.membership(controller.signal)]).then(([requests, matching, membership]) => {
      if (controller.signal.aborted) return
      setSummary({
        requests: requests.status === 'fulfilled' ? requests.value : undefined,
        matching: matching.status === 'fulfilled' ? matching.value : undefined,
        membership: membership.status === 'fulfilled' ? membership.value : undefined,
        failed: requests.status === 'rejected' || matching.status === 'rejected' || membership.status === 'rejected',
      })
    })
    return () => controller.abort()
  }, [attempt, user?.id])
  const profile = user ? readBuyerOnboarding(user).profile : null
  const copy = onboardingMessages[locale]
  const category = (profile ? buyerCategories(profile).map(value => copy.choices.category.find(([code]) => code === value)?.[1] ?? value).join(', ') : '') || copy.empty
  const stats = [
    { to: '/buyer/matching', icon: 'search' as const, count: summary?.matching?.totalCount, label: vi ? 'Nhà cung cấp phù hợp' : 'Matching suppliers', note: vi ? 'Theo nhu cầu đã lưu' : 'Based on your saved needs' },
    { to: '/buyer/requests', icon: 'handshake' as const, count: summary?.requests?.totalCount, label: vi ? 'Mua hàng (RFQ)' : 'Purchasing (RFQ)', note: vi ? 'Báo giá & đặt hàng' : 'Quotations & orders' },
  ]
  const hasNeeds = !!profile && buyerCategories(profile).length > 0
  const noMatches = summary?.matching?.totalCount === 0
  const recent = summary?.requests?.items ?? []
  const responded = recent.filter(request => request.isBuyer && (request.status === 'Responded' || request.events?.some(e => e.actorRole === 'Seller')))
  const membership = summary?.membership
  const remaining = membership ? Math.max(0, membership.rfqLimit - membership.rfqUsed) : undefined
  const unavailable = !summary ? (vi ? 'Đang tải…' : 'Loading…') : (vi ? 'Chưa tải được thông tin' : 'Information unavailable')
  const format = (value: number) => new Intl.NumberFormat(locale).format(value)
  const frequency = copy.choices.frequency.find(([code]) => code === profile?.frequency)?.[1]
  return <>
    <h1 className="sr-only">{vi ? 'Tổng quan người mua' : 'Buyer overview'}</h1>
    <div className="ss-overview buyer-overview">
      <div className="ss-metrics" aria-busy={!summary}>{stats.map(stat => <Link key={stat.to} to={stat.to} className="ss-metric">
        <span className="ss-metric-icon"><OverviewIcon name={stat.icon} size={20} /></span>
        <strong>{stat.count === undefined ? '—' : new Intl.NumberFormat(locale).format(stat.count)}</strong>
        <span className="ss-metric-label">{stat.label}</span><small>{stat.note}</small>
        <span className="ss-metric-open" aria-hidden="true"><OverviewIcon name="arrow" size={16} /></span>
      </Link>)}</div>
      {!summary && <p className="ss-loading" role="status">{vi ? 'Đang tải thông tin mua hàng…' : 'Loading your sourcing activity…'}</p>}
      {summary?.failed && <ToastNotice variant="error"><span>{vi ? 'Một số thông tin chưa tải được.' : 'Some information could not be loaded.'}</span><button onClick={() => setAttempt(value => value + 1)}>{vi ? 'Thử lại' : 'Retry'}</button></ToastNotice>}
      <div className="ss-overview-bottom">
        <section className="ss-next" aria-labelledby="buyer-next-title"><div className="ss-next-top"><span className="ss-kicker">{vi ? 'MỘT BƯỚC NHỎ HÔM NAY' : 'YOUR NEXT SMALL STEP'}</span></div>
          <h2 id="buyer-next-title">{noMatches ? (vi ? 'Mở rộng lựa chọn nguồn cung' : 'Explore more sourcing options') : hasNeeds ? (vi ? 'Tìm nguồn cung cho kế hoạch của bạn' : 'Find suppliers for your next step') : (vi ? 'Bắt đầu từ nhu cầu của bạn' : 'Start with your sourcing needs')}</h2>
          <p>{noMatches ? (vi ? 'Chưa có nguồn cung đáp ứng tiêu chí. Điều chỉnh nhu cầu hoặc khám phá thêm nhà cung cấp.' : 'No suppliers meet your criteria yet. Adjust your needs or explore more suppliers.') : hasNeeds ? (vi ? 'Khám phá nguồn cung theo nhu cầu đã lưu và kết nối để nhận báo giá.' : 'Explore suppliers for your saved needs and connect for a quotation.') : (vi ? 'Lưu ngành hàng và khối lượng bạn cần để tìm nguồn cung phù hợp.' : 'Save your category and volume to find suitable suppliers.')}</p>
          <div className="buyer-next-actions"><Link className="buyer-next-primary" to={noMatches || !hasNeeds ? '/buyer/onboarding?edit=1&next=%2Fbuyer' : '/buyer/matching'}>{noMatches ? (vi ? 'Điều chỉnh nhu cầu' : 'Adjust sourcing needs') : hasNeeds ? (vi ? 'Xem nguồn cung phù hợp' : 'View supplier matches') : (vi ? 'Hoàn thiện nhu cầu' : 'Complete sourcing needs')}<OverviewIcon name="arrow" size={17} /></Link>{noMatches && <Link to="/suppliers">{vi ? 'Xem tất cả nhà cung cấp' : 'Browse all suppliers'}<OverviewIcon name="arrow" size={15} /></Link>}</div>
        </section>
        <section className="ss-shortcuts" aria-label={vi ? 'Công cụ mua hàng' : 'Sourcing tools'}>
          <Link to="/buyer/needs"><span className="ss-shortcut-icon"><OverviewIcon name="request" size={20} /></span><span><span className="ss-attention-label">{vi ? 'Nhu cầu của bạn' : 'Your sourcing needs'}</span><strong>{category}</strong><small>{[profile?.quantity ? `${profile.quantity} ${copy.choices.unit.find(([code]) => code === profile.unit)?.[1] ?? profile.unit}` : '', profile?.frequency ? frequency || profile.frequency : '', profile?.verificationLevel && profile.verificationLevel !== '0' ? `L${profile.verificationLevel}+` : ''].filter(Boolean).join(' · ') || copy.empty}</small><span className="ss-attention-action">{vi ? 'Xem nhu cầu' : 'View needs'}<OverviewIcon name="arrow" size={14} /></span></span></Link>
          <Link className="buyer-response-link" to={responded.length ? `/buyer/requests/${responded[0].id}` : '/buyer/requests'}><span className="ss-shortcut-icon"><OverviewIcon name="handshake" size={20} /></span><span><span className="ss-attention-label">{vi ? 'Phản hồi từ nhà cung cấp' : 'Supplier responses'}</span><strong>{summary?.requests ? (vi ? `${format(responded.length)} phản hồi` : `${format(responded.length)} responses`) : '—'}</strong><small>{summary?.requests ? (vi ? `Trong ${format(recent.length)} yêu cầu gần đây` : `Across ${format(recent.length)} recent requests`) : unavailable}</small><span className="ss-attention-action">{vi ? 'Xem yêu cầu' : 'View requests'}<OverviewIcon name="arrow" size={14} /></span></span></Link>
          <Link className="buyer-quota-link" to="/buyer/account"><span className="ss-shortcut-icon"><OverviewIcon name="award" size={20} /></span><span><span className="ss-attention-label">{vi ? 'Lượt RFQ còn lại' : 'RFQs remaining'}</span><strong>{membership ? `${format(remaining!)} / ${format(membership.rfqLimit)}` : '—'}</strong><small>{membership ? remaining === 0 ? (vi ? 'Đã hết lượt trong kỳ này' : 'Allowance used for this period') : membership.demo ? 'Member · DEMO' : (vi ? 'Gói Free' : 'Free plan') : unavailable}</small><span className="ss-attention-action">{vi ? 'Xem gói sử dụng' : 'View your plan'}<OverviewIcon name="arrow" size={14} /></span></span></Link>
          <Link to="/products"><span className="ss-shortcut-icon"><OverviewIcon name="sprout" size={20} /></span><span><span className="ss-attention-label">{vi ? 'Khám phá nguồn hàng' : 'Explore products'}</span><strong>{vi ? 'Sản phẩm Việt Nam' : 'Vietnamese products'}</strong><small>{vi ? 'Tìm sản phẩm cho kế hoạch mua hàng' : 'Find products for your sourcing plans'}</small><span className="ss-attention-action">{vi ? 'Khám phá sản phẩm' : 'Browse products'}<OverviewIcon name="arrow" size={14} /></span></span></Link>
        </section>
      </div>
    </div>
  </>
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
  const choice = (options: string[][], value: string) => value ? options.find(([code]) => code === value)?.[1] ?? value : copy.empty
  const sections: { id: string; title: string; description: string; icon: OverviewIconName; fields: [string, string, 'text' | 'standard' | 'short'][] }[] = [
    { id: 'products', title: vi ? 'Sản phẩm cần tìm' : 'Products to source', description: vi ? 'Ngành hàng, thông số và quy mô mua hàng.' : 'Categories, specifications and purchasing volume.', icon: 'box', fields: [
      [copy.category, buyerCategories(p).map(value => choice(copy.choices.category, value)).join(', ') || copy.empty, 'standard'],
      [copy.specifications, p.specifications, 'text'],
      [copy.quantity, p.quantity ? `${p.quantity} ${choice(copy.choices.unit, p.unit)}` : '', 'short'],
      [copy.frequency, choice(copy.choices.frequency, p.frequency), 'standard'],
    ] },
    { id: 'purchasing', title: vi ? 'Kế hoạch mua hàng' : 'Purchasing plan', description: vi ? 'Giao nhận, ngân sách và các điều kiện thương mại.' : 'Delivery, budget and commercial terms.', icon: 'globe', fields: [
      [copy.destination, p.destination, 'text'],
      [copy.incoterm, choice(copy.choices.incoterm, p.incoterm), 'standard'],
      [copy.budget, p.budget, 'short'],
      [copy.currency, p.currency, 'standard'],
      [copy.paymentTerms, p.paymentTerms, 'text'],
      [copy.packaging, p.packaging, 'text'],
      [copy.sampleRequirements, p.sampleRequirements, 'text'],
    ] },
    { id: 'criteria', title: copy.steps[2], description: vi ? 'Những yêu cầu bạn đặt ra cho nhà cung cấp.' : 'The standards you require from suppliers.', icon: 'shield', fields: [
      [copy.verificationLevel, p.verificationLevel === '0' ? (vi ? 'Không giới hạn' : 'No minimum') : `L${p.verificationLevel}+`, 'short'],
      [copy.certificates, p.certificates.join(', ') || copy.noCertificates, 'text'],
      [copy.factoryAudit, p.factoryAudit ? copy.yes : copy.no, 'short'],
      [copy.traceability, p.traceability ? copy.yes : copy.no, 'short'],
      [copy.otherCriteria, p.otherCriteria, 'text'],
    ] },
  ]
  function turnPage(next: number) {
    if (turning || next === page || next < 0 || next >= sections.length) return
    setTurning({ from: page, direction: next > page ? 'next' : 'previous' })
    setPage(next)
  }
  function pageContent(index: number, ghost = false) {
    const section = sections[index]
    return <>
      <header className="buyer-sourcing-record-heading"><span className="buyer-sourcing-record-number" aria-hidden="true">0{index + 1}<OverviewIcon name={section.icon} size={21} /></span><h2 id={ghost ? undefined : 'buyer-sourcing-current-title'}>{section.title}</h2><p>{section.description}</p></header>
      <div className="buyer-sourcing-record-content"><dl>{section.fields.map(([label, value, size]) => <div key={label} data-field-size={size}><dt>{label}</dt><dd className={!value || value === copy.empty || value === copy.noCertificates ? 'buyer-sourcing-empty' : undefined}>{value || copy.empty}</dd></div>)}</dl>
      {section.id === 'criteria' && <p className="buyer-criteria-notice"><OverviewIcon name="shield" size={16} /><span>{copy.criteriaNotice}</span></p>}</div>
      <div className="buyer-sourcing-page-number" aria-hidden="true"><span>VYGO · {vi ? 'HỒ SƠ MUA HÀNG' : 'SOURCING DOSSIER'}</span><span>0{index + 1}</span></div>
    </>
  }
  return <div className="buyer-needs buyer-sourcing-page">
    <header className="ss-page-heading"><div><h1>{vi ? 'Nhu cầu tìm nguồn hàng' : 'Your sourcing needs'}</h1><p>{vi ? 'Kế hoạch mua hàng và tiêu chí giúp bạn tìm đúng nhà cung cấp.' : 'Your purchasing plans and criteria for finding suitable suppliers.'}</p></div><Link className="buyer-edit-action" to="/buyer/onboarding?edit=1&next=%2Fbuyer%2Fneeds"><OverviewIcon name="edit" size={16} />{vi ? 'Chỉnh sửa nhu cầu' : 'Edit sourcing needs'}</Link></header>
    <div className="buyer-sourcing-notebook">
    <aside className="buyer-sourcing-book-cover" aria-label={vi ? 'Mục lục hồ sơ' : 'Dossier contents'}>
    <nav className="buyer-sourcing-index" aria-label={vi ? 'Các phần nhu cầu mua hàng' : 'Sourcing sections'}>{sections.map((section, index) => <button type="button" key={section.id} aria-pressed={page === index} aria-controls="buyer-sourcing-current-page" disabled={!!turning} onClick={() => turnPage(index)}><span aria-hidden="true">0{index + 1}</span>{section.title}<OverviewIcon name="arrow" size={15} /></button>)}</nav>
    <div className="buyer-sourcing-colophon" aria-hidden="true"><span>VYGO</span><span>{vi ? 'Gieo kết nối · Gặt giá trị' : 'Rooted in connection · Grown in trust'}</span><OverviewIcon name="sprout" size={15} /></div>
    </aside>
    <div className="buyer-sourcing-page-stack" data-direction={turning?.direction}>
      {sections.map((section, index) => <section key={section.id} className="buyer-sourcing-record" id={page === index ? 'buyer-sourcing-current-page' : undefined} aria-labelledby={page === index ? 'buyer-sourcing-current-title' : undefined} hidden={page !== index} inert={page !== index} tabIndex={page === index ? 0 : -1} onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        turnPage(page + (event.key === 'ArrowRight' ? 1 : -1))
      }}>{pageContent(index, page !== index)}</section>)}
      {turning && <div className="buyer-sourcing-turning-sheet" aria-hidden="true" inert onAnimationEnd={event => { if (event.target === event.currentTarget) setTurning(null) }}>{pageContent(turning.from, true)}</div>}
    </div>
    </div>
    <footer className="buyer-sourcing-footer"><nav className="buyer-sourcing-pagination" aria-label={vi ? 'Lật trang hồ sơ' : 'Turn dossier pages'}><button type="button" disabled={page === 0 || !!turning} onClick={() => turnPage(page - 1)}><OverviewIcon name="arrow" size={17} /><span>{vi ? 'Trang trước' : 'Previous'}</span></button><span role="status" aria-live="polite">{vi ? 'Trang' : 'Page'} {page + 1} / {sections.length}<small>{sections[page].title}</small></span><button type="button" disabled={page === sections.length - 1 || !!turning} onClick={() => turnPage(page + 1)}><span>{vi ? 'Trang sau' : 'Next'}</span><OverviewIcon name="arrow" size={17} /></button></nav><Link className="buyer-edit-action" to="/buyer/matching">{vi ? 'Xem nhà cung cấp phù hợp' : 'View matching suppliers'}<OverviewIcon name="arrow" size={16} /></Link></footer>
  </div>
}

export function BuyerCompanyProfile() {
  const { user } = useAuth()
  const { locale } = useLocale()
  const [activeTab, setActiveTab] = useState('company')
  if (!user) return null
  const vi = locale === 'vi'
  const p = readBuyerOnboarding(user).profile
  const copy = onboardingMessages[locale]
  const choice = (options: string[][], value: string) => value ? options.find(([code]) => code === value)?.[1] || value : copy.empty
  const sections: { id: string; title: string; icon: OverviewIconName; fields: [string, string, string][] }[] = [
    { id: 'company', title: vi ? 'Thông tin doanh nghiệp' : 'Company details', icon: 'briefcase', fields: [
      [copy.companyName, p.companyName, 'text'], [copy.country, findCountry(p.country)?.[locale] ?? p.country, 'standard'],
      [copy.businessType, choice(copy.choices.businessType, p.businessType), 'standard'],
      [copy.companySize, choice(copy.choices.companySize, p.companySize), 'standard'],
      [copy.taxId, p.taxId, 'code'], [copy.registrationNumber, p.registrationNumber, 'code'],
      [copy.businessAddress, p.businessAddress, 'text'], [copy.website, p.website, 'text'],
    ] },
    { id: 'contact', title: vi ? 'Người liên hệ' : 'Purchasing contact', icon: 'handshake', fields: [
      [copy.contactName, p.contactName, 'text'], [copy.contactEmail, p.contactEmail, 'standard'], [copy.phone, p.phone, 'standard'],
    ] },
    { id: 'delivery', title: vi ? 'Giao nhận hàng' : 'Delivery requirements', icon: 'box', fields: [
      [copy.recipientName, p.recipientName, 'text'], [copy.recipientPhone, p.recipientPhone, 'standard'],
      [copy.deliveryAddress, p.deliveryAddress, 'text'], [copy.postalCode, p.postalCode, 'code'],
      [copy.destination, p.destination, 'text'],
    ] },
  ]
  return <div className="buyer-needs buyer-company-profile">
    <header className="ss-page-heading"><div><h1>{vi ? 'Thông tin doanh nghiệp' : 'Company information'}</h1><p>{vi ? 'Thông tin doanh nghiệp, người liên hệ và địa chỉ dùng cho kế hoạch mua hàng.' : 'Your company, purchasing contact and delivery details.'}</p></div><Link className="buyer-edit-action" to="/buyer/onboarding?edit=1&next=%2Fbuyer%2Fprofile"><OverviewIcon name="edit" size={16} />{vi ? 'Chỉnh sửa thông tin' : 'Edit information'}</Link></header>
    <section className="buyer-profile-identity" aria-label={vi ? 'Hồ sơ doanh nghiệp' : 'Business profile'}>
      <svg className="buyer-profile-landscape" viewBox="0 0 1200 360" preserveAspectRatio="none" fill="none" aria-hidden="true"><path d="M-80 270C120 150 235 430 510 265S865 100 1300 185" /><path d="M-80 282C120 162 235 442 510 277S865 112 1300 197" /><path d="M-80 294C120 174 235 454 510 289S865 124 1300 209" /><ellipse cx="970" cy="82" rx="94" ry="64" /></svg>
      <div className="buyer-profile-identity-copy"><div className="buyer-profile-identity-label"><span className="buyer-profile-monogram" aria-hidden="true">{p.companyName.trim().charAt(0).toLocaleUpperCase(locale) || 'V'}</span><span className="buyer-profile-eyebrow">{vi ? 'DOANH NGHIỆP CỦA BẠN' : 'YOUR BUSINESS'}</span></div>
        <h2>{p.companyName || copy.empty}</h2>
        <p className="buyer-profile-meta">{[p.businessType ? choice(copy.choices.businessType, p.businessType) : '', findCountry(p.country)?.[locale] ?? p.country].filter(Boolean).map((value, index) => <span key={index}>{index > 0 && <OverviewIcon name="pin" size={13} />}{value}</span>)}</p>
        <p className="buyer-profile-motto">{vi ? 'Khởi đầu từ sự thấu hiểu. Kết nối những giá trị bền lâu.' : 'Rooted in understanding. Growing lasting connections.'}</p>
      </div>
      <img className="buyer-profile-botanical" src="/images/connection/rice-watercolor.png" alt="" />
    </section>
    <div className="buyer-profile-tabs">
      <div className="buyer-profile-tablist" role="tablist" aria-orientation="vertical" aria-label={vi ? 'Thông tin hồ sơ' : 'Profile information'}>{sections.map((section, index) => <button
        key={section.id} type="button" role="tab" id={`buyer-profile-tab-${section.id}`} aria-controls={`buyer-profile-panel-${section.id}`}
        aria-selected={activeTab === section.id} tabIndex={activeTab === section.id ? 0 : -1} onClick={() => setActiveTab(section.id)}
        onKeyDown={event => {
          const nextIndex = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? (index + 1) % sections.length : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? (index + sections.length - 1) % sections.length : event.key === 'Home' ? 0 : event.key === 'End' ? sections.length - 1 : -1
          if (nextIndex < 0) return
          event.preventDefault()
          setActiveTab(sections[nextIndex].id)
          const tabs = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
          tabs?.[nextIndex]?.focus()
        }}><OverviewIcon name={section.icon} size={17} />{section.title}</button>)}</div>
      <div className="buyer-profile-panels">{sections.map(section => <section className="buyer-profile-card" key={section.id} role="tabpanel" id={`buyer-profile-panel-${section.id}`} aria-labelledby={`buyer-profile-tab-${section.id}`} hidden={activeTab !== section.id} tabIndex={0}>
      <dl>{section.fields.map(([label, value, size]) => <div key={label} data-field-size={size}><dt>{label}</dt><dd className={!value || value === copy.empty ? 'buyer-profile-empty' : undefined}>{value || copy.empty}</dd></div>)}</dl>
    </section>)}</div></div>
    <p className="buyer-criteria-notice">{copy.purchasingHint}</p>
  </div>
}
