import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { unitLabel } from '../../trade/model/salesDraft'
import {
  workspaceApi,
  type SellerCustomerInsights,
  type SellerPerformance,
  type SellerProductPerformance,
} from '../api/workspaceApi'
import { DemandItem } from '../pages/SellerCustomersPage'
import { ledgerMoney, responseTime } from '../model/ledgerFormat'
import LedgerSection, { LedgerPeriodSelect } from './LedgerSection'
import '../styles/seller-ledger.css'

function ProductSalesList({
  products,
  unassignedOrders,
}: {
  products: SellerProductPerformance[]
  unassignedOrders: number
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const number = new Intl.NumberFormat(locale)
  const visibilityLabels = vi
    ? { Draft: 'Bản nháp', Published: 'Hồ sơ không công khai' }
    : { Draft: 'Draft', Published: 'Profile hidden' }

  return (
    <>
      {products.length === 0 ? (
        <p className="seller-ledger-empty">{vi ? 'Bạn chưa có sản phẩm nào.' : 'You have no products yet.'}</p>
      ) : (
        <ul className="seller-ledger-product-sales">
          {products.map((product) => {
            const name = vi ? product.nameVi : product.nameEn || product.nameVi
            const amounts = [
              ...product.quantities.map((row) => `${number.format(row.quantity)} ${unitLabel(row.unit, vi)}`),
              ...product.orderValues.map((row) => ledgerMoney(row.value, row.currency, locale)),
            ].join(' · ')
            return (
              <li key={product.productId}>
                <div>
                  <Link to={`/seller/products?${new URLSearchParams({ name: product.nameVi })}`}>{name}</Link>
                  <small>
                    {!product.isPublic && `${visibilityLabels[product.status]} · `}
                    {number.format(product.quoteRequests)}{' '}
                    {vi ? 'yêu cầu báo giá' : product.quoteRequests === 1 ? 'quote request' : 'quote requests'}
                  </small>
                </div>
                <div className="seller-ledger-product-result">
                  <strong>
                    {number.format(product.orders)} {vi ? 'đơn' : product.orders === 1 ? 'order' : 'orders'}
                  </strong>
                  {amounts && <small>{amounts}</small>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {unassignedOrders > 0 && (
        <p className="seller-ledger-note">
          {vi
            ? `${number.format(unassignedOrders)} đơn có mặt hàng chưa đối chiếu được với danh mục.`
            : `${number.format(unassignedOrders)} ${unassignedOrders === 1 ? 'order has' : 'orders have'} items that could not be matched to the catalog.`}
        </p>
      )}
    </>
  )
}

/**
 * The lower half of the seller overview: cash, conversion, open buyer demand and what sells.
 * The overview supplies customer insights for the selected period.
 */
export default function SellerLedger({
  months,
  onMonthsChange,
  customers,
  customersFailed,
  refreshVersion,
}: {
  months: number
  onMonthsChange: (months: number) => void
  customers?: SellerCustomerInsights
  customersFailed: boolean
  refreshVersion: number
}) {
  const { locale, t } = useLocale()
  const vi = locale === 'vi'
  const number = new Intl.NumberFormat(locale)
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })
  const [result, setResult] = useState<{ months: number; data?: SellerPerformance }>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void workspaceApi.sellerPerformance(months, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setResult({ months, data: value })
      },
      () => {
        if (!controller.signal.aborted) setResult({ months })
      },
    )
    return () => controller.abort()
  }, [attempt, months, refreshVersion])

  const current = result?.months === months ? result : undefined
  const data = current?.data
  const failed = !!current && !data
  const pending = failed ? (
    <p role="alert" className="seller-ledger-note">
      {vi ? 'Chưa tải được số liệu.' : 'Could not load these figures.'}{' '}
      <button
        type="button"
        className="text-link"
        onClick={() => {
          setResult(undefined)
          setAttempt((value) => value + 1)
        }}
      >
        {t.retry}
      </button>
    </p>
  ) : (
    <p role="status" className="seller-ledger-note">
      {vi ? 'Đang tổng hợp…' : 'Gathering figures…'}
    </p>
  )

  const [main, ...others] = data?.money ?? []
  const conversion = data?.conversion
  const demands = customers?.demands.slice(0, 3) ?? []
  const openDemands = customers?.summary.openDemands ?? 0

  return (
    <section className="seller-ledger" aria-label={vi ? 'Sổ kinh doanh' : 'Business ledger'}>
      <LedgerPeriodSelect months={months} onChange={onMonthsChange} />

      <LedgerSection title={vi ? 'Dòng tiền' : 'Cash flow'}>
        {!data ? (
          pending
        ) : !main ? (
          <p className="seller-ledger-empty">
            {vi ? 'Chưa có đơn đã xác nhận để tính dòng tiền.' : 'No confirmed orders to count yet.'}
          </p>
        ) : (
          <>
            <p className="seller-ledger-figure">
              <strong>{ledgerMoney(main.collected, main.currency, locale)}</strong>
              <span>
                {vi ? 'đã thu, trên ' : 'collected of '}
                {ledgerMoney(main.ordered, main.currency, locale)} {vi ? 'giá trị đơn' : 'ordered'}
              </span>
            </p>
            <div
              className="seller-ledger-progress"
              role="img"
              aria-label={
                vi
                  ? `Đã thu ${percent.format(main.ordered ? main.collected / main.ordered : 0)}`
                  : `${percent.format(main.ordered ? main.collected / main.ordered : 0)} collected`
              }
            >
              <span style={{ width: `${main.ordered ? Math.min(100, (main.collected / main.ordered) * 100) : 0}%` }} />
            </div>
            <dl className="seller-ledger-rows">
              <div>
                <dt>{vi ? 'Còn phải thu' : 'Still to collect'}</dt>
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
                    {row.currency}: {ledgerMoney(row.collected, row.currency, locale)}{' '}
                    {vi ? 'đã thu / ' : 'collected / '}
                    {ledgerMoney(row.ordered, row.currency, locale)}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <Link className="seller-ledger-link" to="/seller/sales">
          {vi ? 'Mở sổ đơn hàng' : 'Open orders'}
          <OverviewIcon name="arrow" size={14} />
        </Link>
      </LedgerSection>

      <LedgerSection title={vi ? 'Hiệu quả bán hàng' : 'Sales performance'}>
        {!data || !conversion ? (
          pending
        ) : (
          <>
            <dl className="seller-ledger-conversion-stages">
              <div>
                <dt>{vi ? 'Yêu cầu báo giá' : 'Quote requests'}</dt>
                <dd>
                  {number.format(conversion.requests)}
                  <OverviewIcon name="arrow" size={17} />
                </dd>
              </div>
              <div>
                <dt>{vi ? 'Đã báo giá' : 'Quoted'}</dt>
                <dd>
                  {number.format(conversion.quoted)}
                  <OverviewIcon name="arrow" size={17} />
                </dd>
              </div>
              <div>
                <dt>{vi ? 'Thành đơn' : 'Converted'}</dt>
                <dd>{number.format(conversion.won)}</dd>
              </div>
            </dl>
            <dl className="seller-ledger-rows seller-ledger-rows--compact">
              <div>
                <dt>{vi ? 'Thời gian phản hồi (trung vị)' : 'Median response time'}</dt>
                <dd>
                  {conversion.medianResponseHours === null ? '—' : responseTime(conversion.medianResponseHours, vi)}
                </dd>
              </div>
              <div>
                <dt>{vi ? 'Khách mua lại' : 'Repeat buyers'}</dt>
                <dd>
                  {number.format(data.repeatBuyers)} / {number.format(data.buyers)}
                </dd>
              </div>
            </dl>
          </>
        )}
      </LedgerSection>

      <LedgerSection title={vi ? 'Nhu cầu mua đang mở' : 'Open buyer demand'}>
        {customersFailed ? (
          <p role="alert" className="seller-ledger-note">
            {vi ? 'Chưa tải được nhu cầu mua.' : 'Could not load buyer demand.'}
          </p>
        ) : !customers ? (
          <p role="status" className="seller-ledger-note">
            {vi ? 'Đang tìm nhu cầu phù hợp…' : 'Finding matching demand…'}
          </p>
        ) : openDemands === 0 ? (
          <p className="seller-ledger-empty">{vi ? 'Chưa có nhu cầu mua đang mở.' : 'No open buyer requests.'}</p>
        ) : customers.demandsLocked ? (
          <p className="seller-ledger-empty">
            {vi
              ? `Có ${number.format(openDemands)} nhu cầu phù hợp. Nâng cấp hội viên để xem chi tiết và gửi đề xuất. `
              : `${number.format(openDemands)} matching requests. Upgrade your membership to see them and propose. `}
            <Link to="/seller/account">{vi ? 'Xem gói hội viên' : 'View membership'}</Link>
          </p>
        ) : (
          <ul className="seller-ledger-demands">
            {demands.map((demand) => (
              <DemandItem key={demand.id} demand={demand} />
            ))}
          </ul>
        )}
        <Link className="seller-ledger-link" to="/seller/opportunities">
          {vi ? 'Xem nhu cầu mua' : 'See buyer demand'}
          <OverviewIcon name="arrow" size={14} />
        </Link>
      </LedgerSection>

      <LedgerSection title={vi ? 'Hiệu quả sản phẩm' : 'Product performance'}>
        {!data ? (
          pending
        ) : (
          <>
            {data.products ? (
              <ProductSalesList products={data.products} unassignedOrders={data.unassignedProductOrders ?? 0} />
            ) : (
              <p className="seller-ledger-note">
                {vi ? 'Chưa có dữ liệu cho toàn bộ sản phẩm.' : 'Full product performance data is unavailable.'}
              </p>
            )}
            {data.destinations.length > 0 && (
              <details className="seller-ledger-destinations">
                <summary>
                  <span>{vi ? 'Điểm giao nhiều nhất' : 'Top delivery destinations'}</span>
                  <small>
                    {number.format(data.destinations.length)}{' '}
                    {vi ? 'địa chỉ' : data.destinations.length === 1 ? 'address' : 'addresses'}
                  </small>
                  <OverviewIcon name="down" size={15} />
                </summary>
                <dl className="seller-ledger-rows seller-ledger-rows--compact">
                  {data.destinations.map((row) => (
                    <div key={row.destination}>
                      <dt>{row.destination}</dt>
                      <dd>
                        {number.format(row.orders)} {vi ? 'đơn' : row.orders === 1 ? 'order' : 'orders'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
          </>
        )}
      </LedgerSection>
    </section>
  )
}
