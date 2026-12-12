import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { buyerCategoryLabel } from '../../../shared/i18n/onboardingMessages'
import { supplierChatError } from '../../trade/api/supplierChatApi'
import { unitLabel } from '../../trade/model/salesDraft'
import '../../trade/styles/sales.css'
import {
  workspaceApi,
  type CustomerStage,
  type SellerCustomerInsights,
  type SellerCustomerLead,
  type SellerDemand,
} from '../api/workspaceApi'
import { tradeWorkspaceLabels } from '../i18n/workspaceMessages'
import {
  countryName,
  customerStages,
  declaredDemandText,
  documentState,
  formatDate,
  formatMoney,
  leadReason,
  leadTarget,
  leadTargetLabel,
  stageLabel,
  urgentActions,
  useConnectBuyer,
} from '../model/customerInsights'
import '../styles/seller-customers.css'

type Filter = 'all' | 'action' | CustomerStage
const stageCounts = {
  Prospect: 'prospects',
  Requested: 'requested',
  Quoted: 'quoted',
  Customer: 'customers',
} as const

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()

export default function SellerCustomersPage() {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const number = new Intl.NumberFormat(locale)
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<SellerCustomerInsights>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const connection = useConnectBuyer()
  const stageParam = params.get('stage')
  const filter = stageParam === 'action' ? 'action' : (customerStages.find((stage) => stage === stageParam) ?? 'all')
  const focused = params.get('buyer')

  useEffect(() => {
    const controller = new AbortController()
    void workspaceApi.sellerCustomers(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setData(value)
      },
      () => {
        if (!controller.signal.aborted) setFailed(true)
      },
    )
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    if (!focused || !data) return
    setExpanded((current) => (current.has(focused) ? current : new Set(current).add(focused)))
    document.getElementById(`customer-${focused}`)?.scrollIntoView({ block: 'center' })
  }, [focused, data])

  const leads = useMemo(() => {
    const term = normalize(query.trim())
    return (data?.leads ?? []).filter(
      (lead) =>
        (filter === 'all' || (filter === 'action' ? urgentActions.includes(lead.nextAction) : lead.stage === filter)) &&
        (!term ||
          normalize(
            [
              lead.companyName,
              ...lead.categories.flatMap((c) => [c.nameVi, c.nameEn]),
              ...(lead.declaredDemand?.requestedCategoryCodes ?? []).flatMap((code) => [
                buyerCategoryLabel(code, 'vi'),
                buyerCategoryLabel(code, 'en'),
              ]),
              ...lead.matchingProducts,
            ].join(' '),
          ).includes(term)),
    )
  }, [data, filter, query])

  const summary = data?.summary
  const repeatCustomers = summary?.repeatCustomers ?? 0
  const repeatLabel = vi ? `${number.format(repeatCustomers)} mua lại` : `${number.format(repeatCustomers)} repeat`
  const setFilter = (key: Filter) => {
    const next = new URLSearchParams(params)
    if (key === 'all') next.delete('stage')
    else next.set('stage', key)
    next.delete('buyer')
    setParams(next, { replace: true })
  }

  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const loading = !data && !failed

  const filters: { key: Filter; label: string; count: number; hint?: string }[] = summary
    ? [
        { key: 'all', label: vi ? 'Tất cả' : 'All', count: summary.total },
        { key: 'action', label: vi ? 'Cần xử lý' : 'Needs action', count: summary.needAction },
        ...customerStages.map((stage) => ({
          key: stage,
          label: stageLabel(stage, vi),
          count: summary[stageCounts[stage]],
          hint: stage === 'Customer' && repeatCustomers > 0 ? repeatLabel : undefined,
        })),
      ]
    : []

  return (
    <div className="sales-page list-page sales-register-page seller-customers">
      <header className="sales-heading seller-customers-heading">
        <h1 id="seller-customers-title">
          <OverviewIcon name="handshake" size={22} />
          {tradeWorkspaceLabels.sellerCustomers[locale]}
        </h1>
      </header>

      {summary && (
        <nav className="customer-stage-strip" aria-label={vi ? 'Lọc theo giai đoạn' : 'Filter by stage'}>
          {filters.map((item) => (
            <button
              key={item.key}
              type="button"
              data-stage={item.key}
              aria-pressed={filter === item.key}
              onClick={() => setFilter(item.key)}
            >
              <span className="customer-stage-strip-label">{item.label}</span>
              <strong>{number.format(item.count)}</strong>
              {item.hint && <small>{item.hint}</small>}
            </button>
          ))}
        </nav>
      )}

      <section
        className="sales-register customer-register"
        aria-labelledby="seller-customers-title"
        aria-busy={loading}
      >
        <div className="customer-toolbar">
          <label className="seller-customers-search" data-field-size="standard">
            <OverviewIcon name="search" size={16} />
            <input
              type="search"
              value={query}
              disabled={!summary}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={vi ? 'Tìm theo tên, ngành hàng, sản phẩm…' : 'Search name, category, product…'}
              aria-label={vi ? 'Tìm khách hàng' : 'Search customers'}
            />
          </label>
          {data && (
            <span className="customer-toolbar-count" role="status">
              {vi ? `${number.format(leads.length)} khách hàng` : `${number.format(leads.length)} customers`}
            </span>
          )}
          <button
            type="button"
            className="customer-refresh"
            disabled={loading}
            onClick={() => {
              setData(undefined)
              setFailed(false)
              setAttempt((value) => value + 1)
            }}
          >
            <OverviewIcon name="refresh" size={15} />
            {vi ? 'Tải lại' : 'Refresh'}
          </button>
        </div>

        {failed ? (
          <p className="seller-customers-state" role="alert">
            {vi ? 'Chưa tải được dữ liệu khách hàng.' : 'Could not load customers.'}
          </p>
        ) : !data || !summary ? (
          <p className="seller-customers-state" role="status">
            {vi ? 'Đang tải khách hàng…' : 'Loading customers…'}
          </p>
        ) : (
          <>
            {!data.hasPublishedProfile && (
              <p className="seller-customers-notice">
                <OverviewIcon name="info" size={16} />
                {vi
                  ? 'Hồ sơ nhà cung cấp chưa công khai nên chưa nhận được gợi ý khách hàng mới. '
                  : 'Your supplier profile is not published, so new buyer suggestions are paused. '}
                <Link to="/seller/profile">{vi ? 'Mở hồ sơ' : 'Open profile'}</Link>
              </p>
            )}

            {connection.error != null && (
              <p role="alert" className="seller-customers-state">
                {supplierChatError(connection.error, vi)}
              </p>
            )}
            {leads.length === 0 ? (
              <p className="seller-customers-state seller-customers-empty" role="status">
                {data.leads.length === 0
                  ? vi
                    ? 'Chưa có khách hàng nào. Công khai thêm sản phẩm để gặp người mua cùng ngành.'
                    : 'No customers yet. Publish more products to reach buyers in your categories.'
                  : vi
                    ? 'Không có khách hàng khớp bộ lọc.'
                    : 'No customers match this filter.'}
              </p>
            ) : (
              <>
                <div className="customer-list-head" aria-hidden="true">
                  <span>{vi ? 'Khách hàng' : 'Customer'}</span>
                  <span>{vi ? 'Quy mô mua dự kiến' : 'Planned volume'}</span>
                  <span>{vi ? 'Giai đoạn' : 'Stage'}</span>
                  <span>{vi ? 'Cập nhật' : 'Updated'}</span>
                  <span />
                </div>
                <ul className="customer-list" aria-label={vi ? 'Danh sách khách hàng' : 'Customer list'}>
                  {leads.map((lead) => (
                    <CustomerRow
                      key={lead.buyerId}
                      lead={lead}
                      focused={lead.buyerId === focused}
                      open={expanded.has(lead.buyerId)}
                      onToggle={() => toggle(lead.buyerId)}
                      connecting={connection.connecting}
                      onConnect={(id) => void connection.connect(id)}
                    />
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </section>
    </div>
  )
}

/** Company-form words skipped when picking avatar initials. */
const legalWords = new Set([
  'công',
  'ty',
  'tnhh',
  'cổ',
  'phần',
  'cp',
  'tổng',
  'trách',
  'nhiệm',
  'hữu',
  'hạn',
  'tập',
  'đoàn',
  'mtv',
  'một',
  'thành',
  'viên',
  'company',
  'co.,',
  'ltd',
  'jsc',
  'corporation',
  'group',
])
/** Abbreviations kept upper-case when an all-caps legal name is shown in title case. */
const keepUpper = new Set(['TNHH', 'MTV', 'CP', 'JSC', 'LTD', 'XNK', 'TM', 'DV', 'SX', 'TMDV', 'VN', 'II', 'III'])

/** All-caps registered names are hard to scan in a list; show them in title case, keeping abbreviations. */
export function displayCompanyName(name: string) {
  const letters = name.replace(/[^\p{L}]/gu, '')
  if (!letters || letters !== letters.toLocaleUpperCase('vi')) return name
  return name
    .split(/(\s+)/)
    .map((word) => {
      if (!word.trim() || keepUpper.has(word.replace(/[.,]/g, '')) || /[.\d]/.test(word.replace(/[,.]$/, '')))
        return word
      const lower = word.toLocaleLowerCase('vi')
      return lower.charAt(0).toLocaleUpperCase('vi') + lower.slice(1)
    })
    .join('')
}

function initials(name: string) {
  const words = name.split(/[\s-]+/).filter((word) => /\p{L}/u.test(word))
  const meaningful = words.filter((word) => !legalWords.has(word.toLocaleLowerCase('vi')))
  const picked = (meaningful.length ? meaningful : words).slice(0, 2)
  return picked
    .map((word) => word.match(/\p{L}/u)?.[0] ?? '')
    .join('')
    .toLocaleUpperCase('vi')
}

const primaryActions = ['RespondRequest', 'FollowUpQuote']

function CustomerRow({
  lead,
  focused,
  open,
  onToggle,
  connecting,
  onConnect,
}: {
  lead: SellerCustomerLead
  focused: boolean
  open: boolean
  onToggle: () => void
  connecting?: string
  onConnect: (buyerId: string) => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const n = new Intl.NumberFormat(locale)
  const target = leadTarget(lead)
  const name = displayCompanyName(lead.companyName)
  const country = countryName(lead.country, vi)
  const lastActivity = formatDate(lead.lastActivityAt, locale)
  const demand = declaredDemandText(lead, locale, vi)
  const criteria = lead.declaredDemand?.categories ?? []
  const requestedCategories = lead.declaredDemand?.requestedCategoryCodes ?? []
  const categoryCodes = requestedCategories.length > 0 ? requestedCategories : criteria.map((c) => c.code)
  const rowCategories =
    categoryCodes.length > 0
      ? categoryCodes.map((code) => buyerCategoryLabel(code, locale))
      : lead.categories.map((category) => (vi ? category.nameVi : category.nameEn))
  const otherCategories = lead.categories.filter(
    (category) =>
      !criteria.some((match) => match.code === category.code) &&
      !rowCategories.includes(vi ? category.nameVi : category.nameEn),
  )
  const value = lead.completedValue[0]
  const detailId = `customer-detail-${lead.buyerId}`
  const hasQuotes = lead.pendingQuotes + lead.wonQuotes + lead.lostQuotes > 0 || lead.latestQuote != null
  const targetLabel = leadTargetLabel(lead, vi)
  const primary = primaryActions.includes(lead.nextAction)
  const reason = leadReason(lead, locale, vi, { compact: true })

  return (
    <li
      id={`customer-${lead.buyerId}`}
      className={`customer-item${focused ? ' is-selected' : ''}`}
      data-open={open || undefined}
      data-stage={lead.stage}
    >
      <div
        className="customer-row"
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest('a, button')) onToggle()
        }}
      >
        <div className="customer-identity">
          <span className="customer-avatar" aria-hidden="true">
            {initials(name)}
          </span>
          <div>
            <button
              type="button"
              className="customer-name"
              aria-expanded={open}
              aria-controls={detailId}
              title={lead.companyName}
              onClick={onToggle}
            >
              {name}
            </button>
            <p className="customer-meta" data-urgent={primary || undefined}>
              {country && <span>{country}</span>}
              <span>{reason}</span>
            </p>
          </div>
        </div>

        <div className="customer-volume">
          {demand ? <strong>{demand}</strong> : <span>{vi ? 'Chưa khai báo' : 'Not declared'}</span>}
          {lead.matchingProducts.length > 0 && (
            <small>
              {vi
                ? `${n.format(lead.matchingProducts.length)} sản phẩm của bạn phù hợp`
                : `${n.format(lead.matchingProducts.length)} of your products match`}
            </small>
          )}
        </div>

        <span className="customer-stage-badge" data-stage={lead.stage}>
          {stageLabel(lead.stage, vi)}
        </span>

        <span className="customer-updated">{lastActivity || '—'}</span>

        <div className="customer-actions">
          {target &&
            ('connect' in target ? (
              <button
                type="button"
                className="customer-cta"
                disabled={!!connecting}
                aria-label={vi ? `Kết nối với ${lead.companyName}` : `Connect with ${lead.companyName}`}
                onClick={() => onConnect(lead.buyerId)}
              >
                {connecting === lead.buyerId ? (vi ? 'Đang kết nối…' : 'Connecting…') : targetLabel}
              </button>
            ) : (
              <Link className="customer-cta" data-tone={primary ? 'primary' : undefined} to={target.to}>
                {targetLabel}
              </Link>
            ))}
          <button
            type="button"
            className="customer-chevron"
            aria-expanded={open}
            aria-controls={detailId}
            aria-label={vi ? `Chi tiết ${lead.companyName}` : `${lead.companyName} details`}
            onClick={onToggle}
          >
            <OverviewIcon name="down" size={16} />
          </button>
        </div>
      </div>

      {open && (
        <div id={detailId} className="customer-detail">
          <section className="customer-panel" aria-label={vi ? 'Giao dịch' : 'Dealings'}>
            <h3>{vi ? 'Giao dịch với bạn' : 'Dealings with you'}</h3>
            <dl className="customer-facts">
              <div>
                <dt>{vi ? 'Yêu cầu báo giá' : 'Quote requests'}</dt>
                <dd>
                  {lead.totalRequests > 0 ? (
                    <>
                      <span>
                        <b>{n.format(lead.openRequests)}</b> {vi ? 'đang mở' : 'open'} · {n.format(lead.totalRequests)}{' '}
                        {vi ? 'tổng' : 'total'}
                      </span>
                      {lead.latestRequest && (
                        <small>
                          <Link to={`/seller/requests/${lead.latestRequest.id}`}>
                            {lead.latestRequest.number || lead.latestRequest.title}
                          </Link>{' '}
                          · {documentState('request', lead.latestRequest.state, vi)}
                        </small>
                      )}
                    </>
                  ) : (
                    <span className="customer-facts-empty">{vi ? 'Chưa có' : 'None yet'}</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>{vi ? 'Báo giá của bạn' : 'Your quotations'}</dt>
                <dd>
                  {hasQuotes ? (
                    <>
                      <span>
                        <b>{n.format(lead.pendingQuotes)}</b> {vi ? 'chờ' : 'pending'} · {n.format(lead.wonQuotes)}{' '}
                        {vi ? 'chốt' : 'won'} · {n.format(lead.lostQuotes)} {vi ? 'trượt' : 'lost'}
                      </span>
                      {lead.latestQuote && (
                        <small>
                          <Link to={`/seller/sales/${lead.latestQuote.id}`}>{lead.latestQuote.number}</Link> ·{' '}
                          {documentState('quote', lead.latestQuote.state, vi)}
                          {lead.latestQuote.total != null &&
                            lead.latestQuote.currency &&
                            ` · ${formatMoney(lead.latestQuote.total, lead.latestQuote.currency, locale)}`}
                        </small>
                      )}
                    </>
                  ) : (
                    <span className="customer-facts-empty">{vi ? 'Chưa gửi báo giá' : 'No quotation sent'}</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>{vi ? 'Đơn hàng' : 'Orders'}</dt>
                <dd>
                  {lead.activeOrders + lead.completedOrders > 0 ? (
                    <>
                      <span>
                        <b>{n.format(lead.completedOrders)}</b> {vi ? 'hoàn tất' : 'completed'} ·{' '}
                        {n.format(lead.activeOrders)} {vi ? 'đang chạy' : 'active'}
                      </span>
                      <small>
                        {value
                          ? `${vi ? 'Doanh thu' : 'Revenue'} ${formatMoney(value.amount, value.currency, locale)}${
                              lead.completedValue.length > 1 ? ` +${lead.completedValue.length - 1}` : ''
                            }`
                          : ''}
                        {lead.lastOrderAt &&
                          `${value ? ' · ' : ''}${vi ? 'gần nhất' : 'latest'} ${formatDate(lead.lastOrderAt, locale)}`}
                      </small>
                    </>
                  ) : (
                    <span className="customer-facts-empty">{vi ? 'Chưa đặt hàng' : 'No orders yet'}</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>{vi ? 'Mua ở NCC khác' : 'Bought elsewhere'}</dt>
                <dd>
                  {lead.marketOrders > 0 ? (
                    <span>
                      <b>{n.format(lead.marketOrders)}</b> {vi ? 'đơn hoàn tất' : 'completed orders'}
                      {lead.lastMarketPurchaseAt && (
                        <small>
                          {' '}
                          · {vi ? 'gần nhất' : 'latest'} {formatDate(lead.lastMarketPurchaseAt, locale)}
                        </small>
                      )}
                    </span>
                  ) : (
                    <span className="customer-facts-empty">{vi ? 'Không có dữ liệu' : 'Not shared'}</span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <section className="customer-panel" aria-label={vi ? 'Mức độ phù hợp' : 'Fit'}>
            <h3>{vi ? 'Mức độ phù hợp' : 'How they fit'}</h3>
            <dl className="customer-facts">
              <div>
                <dt>{vi ? 'Sản phẩm phù hợp' : 'Matching products'}</dt>
                <dd>
                  {lead.matchingProducts.length > 0 ? (
                    <ul className="customer-tags" data-tone="product">
                      {lead.matchingProducts.map((product) => (
                        <li key={product}>{product}</li>
                      ))}
                    </ul>
                  ) : (
                    <span className="customer-facts-empty">{vi ? 'Chưa có' : 'None'}</span>
                  )}
                </dd>
              </div>
              {rowCategories.length > 0 && (
                <div>
                  <dt>{vi ? 'Ngành hàng' : 'Categories'}</dt>
                  <dd>
                    <ul className="customer-tags">
                      {rowCategories.map((label) => (
                        <li key={label}>{label}</li>
                      ))}
                    </ul>
                  </dd>
                </div>
              )}
              {otherCategories.length > 0 && (
                <div>
                  <dt>{vi ? 'Ngành từ giao dịch' : 'From transactions'}</dt>
                  <dd>
                    <ul className="customer-tags">
                      {otherCategories.map((category) => (
                        <li key={category.code}>{vi ? category.nameVi : category.nameEn}</li>
                      ))}
                    </ul>
                  </dd>
                </div>
              )}
            </dl>
            {lead.conversationId && (
              <Link className="customer-chat" to={`/seller/messages/${lead.conversationId}`}>
                <OverviewIcon name="chat" size={15} />
                {vi ? 'Mở hội thoại' : 'Open chat'}
              </Link>
            )}
          </section>
        </div>
      )}
    </li>
  )
}

export function DemandItem({ demand }: { demand: SellerDemand }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const quantity = `${new Intl.NumberFormat(locale).format(demand.quantity)} ${unitLabel(demand.unit, vi)}`
  return (
    <li>
      <Link to={`/seller/opportunities?request=${encodeURIComponent(demand.id)}`}>
        <strong>{demand.productName}</strong>
        <span>
          {vi ? demand.category.nameVi : demand.category.nameEn} · {quantity}
          {demand.destination && ` · ${demand.destination}`}
        </span>
        <span>
          {demand.neededOn
            ? `${vi ? 'Cần trước' : 'Needed by'} ${formatDate(demand.neededOn, locale)}`
            : `${vi ? 'Đăng ngày' : 'Posted'} ${formatDate(demand.createdAt, locale)}`}
        </span>
        <em data-state={demand.proposalSent ? 'sent' : demand.quantityFits ? 'fit' : 'check'}>
          {demand.proposalSent
            ? vi
              ? 'Đã gửi đề xuất'
              : 'Proposal sent'
            : demand.quantityFits
              ? vi
                ? 'Khớp năng lực'
                : 'Capacity fits'
              : vi
                ? 'Kiểm tra số lượng'
                : 'Check quantity'}
        </em>
      </Link>
    </li>
  )
}
