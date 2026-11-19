import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { ApiError, getJson } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import SellerNavigation from '../components/SellerNavigation'
import type { OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { suppliersApi } from '../../suppliers/api/suppliersApi'
import type { OwnProfile } from '../../suppliers/api/suppliersApi'
import { catalogApi } from '../../catalog/api/catalogApi'
import { tradeApi } from '../../trade/api/tradeApi'
import VerificationWorkspace from '../../onboarding/components/VerificationWorkspace'
import L3Workspace from '../../onboarding/components/L3Workspace'
import type { VerificationCase } from '../../onboarding/api/onboardingApi'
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
    void getJson('/api/v1/workspaces/seller', controller.signal)
      .then(() => { if (!controller.signal.aborted) setAccess('ready') })
      .catch(error => { if (!controller.signal.aborted) setAccess(error instanceof ApiError && error.status === 403 ? 'forbidden' : 'error') })
    return () => controller.abort()
  }, [attempt, user?.id])
  if (access === 'loading') return <div className="page-message" role="status">{t.checking}</div>
  if (access !== 'ready') return <div className="page-message" role="alert"><p>{access === 'forbidden' ? t.forbiddenText : t.connectionError}</p><button className="button" onClick={() => { setAccess('loading'); setAttempt(value => value + 1) }}>{t.retry}</button></div>
  const vi = locale === 'vi'
  return <section className="seller-studio" aria-label={t.sellerWorkspace}>
    <SellerNavigation />
    <div className="ss-layout">
      <div className="ss-body">
        {location.state?.onboardingComplete === 'Seller' && <ToastNotice variant="success"><OverviewIcon name="check" size={17} />{vi ? 'Đã lưu hồ sơ của bạn.' : 'Your profile has been saved.'}</ToastNotice>}
        <Outlet />
      </div>
    </div>
  </section>
}

type Summary = {
  profile: OwnProfile | null | undefined
  products: number | undefined
  requests: number | undefined
  drafts: number | undefined
  verification: VerificationCase[] | undefined
  failed: boolean
}

export function SellerOverview() {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [summary, setSummary] = useState<Summary | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const profile = suppliersApi.own(controller.signal).catch(error => {
      if (error instanceof ApiError && error.status === 404) return null
      throw error
    })
    void Promise.allSettled([
      profile,
      catalogApi.own('pageSize=1', controller.signal),
      tradeApi.list(1, controller.signal),
      catalogApi.own('status=Draft', controller.signal),
      getJson<VerificationCase[]>('/api/v1/onboarding/verification', controller.signal),
    ]).then(([own, products, requests, drafts, verification]) => {
      if (controller.signal.aborted) return
      const profileMissing = own.status === 'fulfilled' && own.value === null
      setSummary({
        profile: own.status === 'fulfilled' ? own.value : undefined,
        products: products.status === 'fulfilled' ? products.value.totalCount : profileMissing ? 0 : undefined,
        requests: requests.status === 'fulfilled' ? requests.value.totalCount : undefined,
        drafts: drafts.status === 'fulfilled' ? drafts.value.totalCount : profileMissing ? 0 : undefined,
        verification: verification.status === 'fulfilled' ? verification.value : undefined,
        failed: own.status === 'rejected' || (!profileMissing && (products.status === 'rejected' || drafts.status === 'rejected')) || requests.status === 'rejected' || verification.status === 'rejected',
      })
    })
    return () => controller.abort()
  }, [attempt])
  const published = summary?.profile?.status === 'Published'
  const suspended = summary?.profile?.status === 'Suspended'
  const stats: { label: string; value: string; note: string; to: string; icon: OverviewIconName }[] = [
    { label: vi ? 'Sản phẩm của bạn' : 'Your products', value: summary?.products === undefined ? '—' : new Intl.NumberFormat(locale).format(summary.products), note: vi ? 'Bản nháp & đang công khai' : 'Drafts & published', to: '/seller/products', icon: 'box' },
    { label: vi ? 'Bán hàng (RFQ)' : 'Sales (RFQ)', value: summary?.requests === undefined ? '—' : new Intl.NumberFormat(locale).format(summary.requests), note: vi ? 'Tất cả yêu cầu kết nối' : 'All connection requests', to: '/seller/requests', icon: 'handshake' },
  ]
  const next = suspended
    ? { title: vi ? 'Kiểm tra trạng thái gian hàng' : 'Review your storefront status', text: vi ? 'Gian hàng đang tạm ngưng. Mở hồ sơ để xem trạng thái hiện tại.' : 'Your storefront is suspended. Open its profile to review the current status.', to: '/seller/profile' }
    : !published
      ? { title: vi ? 'Đưa gian hàng của bạn lên VYGO' : 'Bring your storefront to VYGO', text: vi ? 'Hoàn thiện thông tin và công khai gian hàng để người mua có thể tìm thấy bạn.' : 'Complete and publish your storefront so buyers can find you.', to: '/seller/profile' }
      : summary?.products === 0
        ? { title: vi ? 'Giới thiệu sản phẩm đầu tiên' : 'Introduce your first product', text: vi ? 'Thêm ảnh, quy cách và năng lực cung ứng để người mua hiểu rõ nguồn hàng.' : 'Add photos, specifications and capacity to introduce what you supply.', to: '/seller/products' }
        : { title: vi ? 'Tiếp nối những kết nối mới' : 'Keep the conversation growing', text: vi ? 'Mở danh sách yêu cầu báo giá để xem nhu cầu và phản hồi từ người mua.' : 'Open your quote requests to review buyer needs and conversations.', to: '/seller/requests' }
  const unavailable = !summary ? (vi ? 'Đang tải…' : 'Loading…') : (vi ? 'Chưa tải được thông tin' : 'Information unavailable')
  const changes = summary?.verification?.filter(item => item.status === 'ChangesRequested').length ?? 0
  const reviewing = summary?.verification?.filter(item => item.status === 'Submitted').length ?? 0
  const attention: { to: string; icon: OverviewIconName; label: string; value: string; detail: string; action: string }[] = [
    {
      to: '/seller/verification', icon: 'shield', label: vi ? 'Tiến độ xác minh' : 'Verification progress',
      value: summary?.verification === undefined ? unavailable : changes > 0 ? (vi ? `${changes} hồ sơ cần bổ sung` : `${changes} submissions need updates`) : reviewing > 0 ? (vi ? `${reviewing} hồ sơ đang thẩm định` : `${reviewing} submissions under review`) : summary?.profile === undefined ? unavailable : `L${summary.profile?.profile.trustLevel ?? 0}`,
      detail: changes > 0 ? (vi ? 'Xem yêu cầu bổ sung và cập nhật giấy tờ để tiếp tục xét duyệt.' : 'Review the requested changes and update your documents.') : reviewing > 0 ? (vi ? 'Hồ sơ đang chờ kết quả thẩm định.' : 'Your submissions are awaiting review.') : (vi ? 'Xem kết quả và lịch sử xử lý giấy tờ của bạn.' : 'View decisions and the review history for your documents.'),
      action: vi ? 'Xem hồ sơ' : 'View submissions',
    },
    {
      to: '/seller/products', icon: 'box', label: vi ? 'Sản phẩm chưa công khai' : 'Unpublished products',
      value: summary?.drafts === undefined ? unavailable : vi ? `${summary.drafts} bản nháp` : `${summary.drafts} drafts`,
      detail: summary?.drafts === 0 ? (vi ? 'Không có bản nháp. Bạn có thể thêm sản phẩm mới khi sẵn sàng.' : 'No drafts. Add a new product when you are ready.') : (vi ? 'Hoàn thiện ảnh, quy cách và giá trước khi công khai với người mua.' : 'Complete photos, specifications and pricing before publishing.'),
      action: vi ? 'Quản lý sản phẩm' : 'Manage products',
    },
  ]
  return <div className="ss-overview">
    <div className="ss-metrics" aria-busy={!summary}>
      {stats.map(stat => <Link key={stat.to} to={stat.to} className="ss-metric">
        <span className="ss-metric-icon"><OverviewIcon name={stat.icon} size={20} /></span>
        <strong>{stat.value}</strong>
        <span className="ss-metric-label">{stat.label}</span>
        <small>{stat.note}</small>
        <span className="ss-metric-open" aria-hidden="true"><OverviewIcon name="arrow" size={16} /></span>
      </Link>)}
    </div>
    {!summary && <p className="ss-loading" role="status">{vi ? 'Đang tải thông tin gian hàng…' : 'Loading your storefront…'}</p>}
    {summary?.failed && <ToastNotice variant="error"><span>{vi ? 'Một số thông tin chưa tải được.' : 'Some information could not be loaded.'}</span><button onClick={() => { setSummary(null); setAttempt(value => value + 1) }}>{vi ? 'Thử lại' : 'Retry'}</button></ToastNotice>}
    <div className="ss-overview-bottom"><section className="ss-next" aria-labelledby="ss-next-title"><div className="ss-next-top"><span className="ss-kicker">{vi ? 'MỘT BƯỚC NHỎ HÔM NAY' : 'YOUR NEXT SMALL STEP'}</span></div><h2 id="ss-next-title">{summary?.profile !== undefined ? next.title : (vi ? 'Chăm chút gian hàng của bạn' : 'Make your storefront shine')}</h2><p>{summary?.profile !== undefined ? next.text : (vi ? 'Thông tin rõ ràng giúp người mua hiểu hơn về nguồn cung của bạn.' : 'Clear information helps buyers understand your business.')}</p><Link to={summary?.profile !== undefined ? next.to : '/seller/profile'}>{vi ? 'Bắt đầu ngay' : 'Get started'}<OverviewIcon name="arrow" size={17} /></Link></section>
      <section className="ss-shortcuts" aria-label={vi ? 'Thông tin cần xử lý' : 'Actionable information'} aria-busy={!summary}>
        {attention.map(item => <Link key={item.to} to={item.to}>
          <span className="ss-shortcut-icon"><OverviewIcon name={item.icon} size={21} /></span>
          <span><span className="ss-attention-label">{item.label}</span><strong>{item.value}</strong><small>{item.detail}</small><span className="ss-attention-action">{item.action}<OverviewIcon name="arrow" size={14} /></span></span>
        </Link>)}
      </section></div>
  </div>
}

export function SellerVerification() {
  const { locale } = useLocale()
  const { user } = useAuth()
  const [level, setLevel] = useState<'base' | 'l3'>('base')
  const [documentsOpen, setDocumentsOpen] = useState(false)
  return <div className="ss-verification"><header className="ss-page-heading" data-l3-navigation><div><h1>{locale === 'vi' ? 'Hồ sơ xác minh' : 'Verification'}</h1><p>{locale === 'vi' ? 'Theo dõi tiến độ thẩm định và bổ sung giấy tờ tại một nơi.' : 'Track review progress and manage supporting documents in one place.'}</p></div><button type="button" className="verification-update-action" aria-expanded={documentsOpen} aria-controls="verification-document-editor" onClick={() => { setLevel('base'); setDocumentsOpen(true) }}><OverviewIcon name="edit" size={16} />{locale === 'vi' ? 'Cập nhật giấy tờ' : 'Update documents'}</button></header><nav className="verification-tabs" data-l3-navigation aria-label={locale === 'vi' ? 'Cấp xác minh' : 'Verification level'}><button type="button" aria-pressed={level === 'base'} onClick={() => setLevel('base')}>L1 / L2</button><button type="button" aria-pressed={level === 'l3'} onClick={() => setLevel('l3')}>L3 · VN–EU</button></nav>{level === 'l3' ? <L3Workspace key={user?.id} /> : <VerificationWorkspace showUpdateAction={false} documentsOpen={documentsOpen} onDocumentsClose={() => setDocumentsOpen(false)} />}</div>
}

export { default as SellerAccount } from '../components/WorkspaceAccount'
