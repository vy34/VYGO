import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import type { BuyerSourcingPage } from '../../trade/api/sourcingApi'
import { unitLabel } from '../../trade/model/salesDraft'
import { tradeWorkspaceLabels } from '../i18n/workspaceMessages'
import type { BuyerPerformance } from '../api/workspaceApi'
import { formatDate } from '../model/customerInsights'
import { ledgerMoney, responseTime } from '../model/ledgerFormat'
import LedgerSection, { LedgerPeriodSelect } from './LedgerSection'
import '../styles/seller-ledger.css'

/**
 * The lower half of the buyer overview: spending, how quote requests turn into orders,
 * sourcing posts and what is bought most for the selected period.
 */
export default function BuyerLedger({
  months,
  onMonthsChange,
  data,
  failed,
  sourcing,
  sourcingFailed,
  categories,
  onRetry,
}: {
  months: number
  onMonthsChange: (months: number) => void
  data?: BuyerPerformance
  failed: boolean
  sourcing?: BuyerSourcingPage
  sourcingFailed: boolean
  categories: Map<string, string>
  onRetry: () => void
}) {
  const { locale, t } = useLocale()
  const vi = locale === 'vi'
  const number = new Intl.NumberFormat(locale)
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })

  const pending = failed ? (
    <p role="alert" className="seller-ledger-note">
      {vi ? 'Chưa tải được số liệu.' : 'Could not load these figures.'}{' '}
      <button type="button" className="text-link" onClick={onRetry}>
        {t.retry}
      </button>
    </p>
  ) : (
    <p role="status" className="seller-ledger-note">
      {vi ? 'Đang tổng hợp…' : 'Gathering figures…'}
    </p>
  )

  const [main, ...others] = data?.money ?? []
  const flow = data?.sourcing
  const posts = sourcing?.items.slice(0, 3) ?? []

  return (
    <section className="seller-ledger" aria-label={vi ? 'Sổ mua hàng' : 'Purchasing ledger'}>
      <LedgerPeriodSelect months={months} onChange={onMonthsChange} />

      <LedgerSection title={vi ? 'Chi tiêu' : 'Spending'}>
        {!data ? (
          pending
        ) : !main ? (
          <p className="seller-ledger-empty">
            {vi ? 'Chưa có đơn mua đã xác nhận để tính chi tiêu.' : 'No confirmed purchases to count yet.'}
          </p>
        ) : (
          <>
            <p className="seller-ledger-figure">
              <strong>{ledgerMoney(main.paid, main.currency, locale)}</strong>
              <span>
                {vi ? 'đã thanh toán, trên ' : 'paid of '}
                {ledgerMoney(main.ordered, main.currency, locale)} {vi ? 'giá trị đơn' : 'ordered'}
              </span>
            </p>
            <div
              className="seller-ledger-progress"
              role="img"
              aria-label={
                vi
                  ? `Đã thanh toán ${percent.format(main.ordered ? main.paid / main.ordered : 0)}`
                  : `${percent.format(main.ordered ? main.paid / main.ordered : 0)} paid`
              }
            >
              <span style={{ width: `${main.ordered ? Math.min(100, (main.paid / main.ordered) * 100) : 0}%` }} />
            </div>
            <dl className="seller-ledger-rows">
              <div>
                <dt>{vi ? 'Còn phải trả' : 'Still to pay'}</dt>
                <dd>{ledgerMoney(main.outstanding, main.currency, locale)}</dd>
              </div>
              <div data-tone={main.overdue > 0 ? 'alert' : undefined}>
                <dt>{vi ? 'Đã quá hạn' : 'Overdue'}</dt>
                <dd>{ledgerMoney(main.overdue, main.currency, locale)}</dd>
              </div>
              <div>
                <dt>{vi ? 'Đến hạn trong 30 ngày' : 'Due in the next 30 days'}</dt>
                <dd>{ledgerMoney(main.dueSoon, main.currency, locale)}</dd>
              </div>
            </dl>
            {others.length > 0 && (
              <ul className="seller-ledger-currencies">
                {others.map((row) => (
                  <li key={row.currency}>
                    {row.currency}: {ledgerMoney(row.paid, row.currency, locale)} {vi ? 'đã thanh toán / ' : 'paid / '}
                    {ledgerMoney(row.ordered, row.currency, locale)}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <Link className="seller-ledger-link" to="/buyer/sales">
          {vi ? 'Mở sổ đơn mua' : 'Open purchase orders'}
          <OverviewIcon name="arrow" size={14} />
        </Link>
      </LedgerSection>

      <LedgerSection title={vi ? 'Hiệu quả tìm nguồn' : 'Sourcing performance'}>
        {!data || !flow ? (
          pending
        ) : (
          <>
            <dl className="seller-ledger-conversion-stages">
              <div>
                <dt>{vi ? 'Yêu cầu đã gửi' : 'Requests sent'}</dt>
                <dd>
                  {number.format(flow.requests)}
                  <OverviewIcon name="arrow" size={17} />
                </dd>
              </div>
              <div>
                <dt>{vi ? 'Nhận báo giá' : 'Quoted'}</dt>
                <dd>
                  {number.format(flow.quoted)}
                  <OverviewIcon name="arrow" size={17} />
                </dd>
              </div>
              <div>
                <dt>{vi ? 'Thành đơn' : 'Ordered'}</dt>
                <dd>{number.format(flow.ordered)}</dd>
              </div>
            </dl>
            <dl className="seller-ledger-rows seller-ledger-rows--compact">
              <div>
                <dt>{vi ? 'Thời gian nhận báo giá (trung vị)' : 'Median time to first quote'}</dt>
                <dd>{flow.medianResponseHours === null ? '—' : responseTime(flow.medianResponseHours, vi)}</dd>
              </div>
              <div>
                <dt>{vi ? 'Nhà cung cấp mua lại' : 'Repeat suppliers'}</dt>
                <dd>
                  {number.format(data.repeatSuppliers)} / {number.format(data.suppliers)}
                </dd>
              </div>
            </dl>
          </>
        )}
        <Link className="seller-ledger-link" to="/buyer/quote-comparison">
          {vi ? 'So sánh báo giá' : 'Compare quotations'}
          <OverviewIcon name="arrow" size={14} />
        </Link>
      </LedgerSection>

      <LedgerSection title={tradeWorkspaceLabels.buyerSourcingPosts[locale]}>
        {sourcingFailed ? (
          <p role="alert" className="seller-ledger-note">
            {vi ? 'Chưa tải được bài đăng tìm nguồn.' : 'Could not load sourcing posts.'}
          </p>
        ) : !sourcing ? (
          <p role="status" className="seller-ledger-note">
            {vi ? 'Đang tải bài đăng…' : 'Loading posts…'}
          </p>
        ) : posts.length === 0 ? (
          <p className="seller-ledger-empty">
            {vi ? 'Chưa có bài đăng tìm nguồn.' : 'No sourcing posts.'}
          </p>
        ) : (
          <ul className="seller-ledger-demands">
            {posts.map((post) => (
              <li key={post.id}>
                <Link to={`/buyer/sourcing-requests?request=${encodeURIComponent(post.id)}`}>
                  <strong>{post.productName}</strong>
                  <span>
                    {categories.get(post.categoryCode) ?? post.categoryCode} · {number.format(post.quantity)}{' '}
                    {unitLabel(post.unit, vi)}
                    {post.destination && ` · ${post.destination}`}
                  </span>
                  <span>
                    {post.neededOn
                      ? `${vi ? 'Cần trước' : 'Needed by'} ${formatDate(post.neededOn, locale)}`
                      : `${vi ? 'Đăng ngày' : 'Posted'} ${formatDate(post.createdAt, locale)}`}
                  </span>
                  <em data-state={post.closedAt ? undefined : post.proposalCount ? 'fit' : 'sent'}>
                    {post.closedAt
                      ? vi
                        ? 'Đã đóng'
                        : 'Closed'
                      : post.proposalCount
                        ? `${number.format(post.proposalCount)} ${vi ? 'đề xuất' : post.proposalCount === 1 ? 'proposal' : 'proposals'}`
                        : vi
                          ? 'Chờ đề xuất'
                          : 'Awaiting proposals'}
                  </em>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link
          className="seller-ledger-link"
          to={sourcing && !sourcing.openRequestId ? '/buyer/sourcing-requests?new=1' : '/buyer/sourcing-requests'}
        >
          {sourcing && !sourcing.openRequestId
            ? vi
              ? 'Đăng nhu cầu tìm nguồn'
              : 'Post a sourcing request'
            : vi
              ? 'Xem bài đăng tìm nguồn'
              : 'See sourcing posts'}
          <OverviewIcon name="arrow" size={14} />
        </Link>
      </LedgerSection>

      <LedgerSection title={vi ? 'Mặt hàng mua nhiều' : 'Most purchased'}>
        {!data ? (
          pending
        ) : data.topPurchases.length === 0 ? (
          <p className="seller-ledger-empty">{vi ? 'Chưa có mặt hàng nào được mua.' : 'Nothing purchased yet.'}</p>
        ) : (
          <ul className="seller-ledger-product-sales">
            {data.topPurchases.map((item) => (
              <li key={`${item.name}-${item.unit}-${item.currency}`}>
                <div>
                  <Link
                    to={`/buyer/sales?${new URLSearchParams({
                      purchaseItem: item.name,
                      purchaseUnit: item.unit,
                      purchaseCurrency: item.currency,
                      purchaseMonths: String(months),
                    })}`}
                  >
                    {item.name}
                  </Link>
                  <small>
                    {number.format(item.quantity)} {unitLabel(item.unit, vi)}
                  </small>
                </div>
                <div className="seller-ledger-product-result">
                  <strong>
                    {number.format(item.orders)} {vi ? 'đơn' : item.orders === 1 ? 'order' : 'orders'}
                  </strong>
                  <small>{ledgerMoney(item.value, item.currency, locale)}</small>
                </div>
              </li>
            ))}
          </ul>
        )}
        {data && data.topSuppliers.length > 0 && (
          <details className="seller-ledger-destinations buyer-ledger-suppliers">
            <summary>
              <span>{vi ? 'Nhà cung cấp chính' : 'Main suppliers'}</span>
              <small>
                {number.format(data.suppliers)} {vi ? 'nhà cung cấp' : data.suppliers === 1 ? 'supplier' : 'suppliers'}
              </small>
              <OverviewIcon name="down" size={15} />
            </summary>
            <dl className="seller-ledger-rows seller-ledger-rows--compact">
              {data.topSuppliers.map((row) => (
                <div key={row.sellerProfileId}>
                  <dt>
                    <Link to={`/suppliers/${row.sellerProfileId}`}>{row.name}</Link>
                  </dt>
                  <dd>
                    {number.format(row.orders)} {vi ? 'đơn' : row.orders === 1 ? 'order' : 'orders'}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </LedgerSection>
    </section>
  )
}
