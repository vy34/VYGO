import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../../shared/api/client'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import {
  memberToolsApi,
  memberRequired,
  type MemberQuotationCandidate,
  type MemberQuotationComparison,
  type MemberQuotationPage,
} from '../api/memberToolsApi'
import { salesError, stateLabel } from '../model/salesLabels'
import { unitLabel } from '../model/salesDraft'
import { buyerSalesPaths } from '../model/buyerSalesPaths'
import { paymentScheduleDescription } from '../model/paymentSchedule'
import { quotationDeliveryDescription, shipmentResponseDeadlineLabel } from '../model/shipmentDeadline'
import MemberToolsAccess from '../components/MemberToolsAccess'
import SourcingPagination from '../components/SourcingPagination'
import '../styles/sales.css'
import '../styles/member-tools.css'

const maximumQuotes = 4

function money(amount: number, currency: string, vi: boolean) {
  return `${new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { maximumFractionDigits: 4 }).format(amount)} ${currency}`.trim()
}

function QuotationStatus({ state, vi }: { state: string; vi: boolean }) {
  return (
    <span className="sales-state" data-state={state}>
      {stateLabel(state, vi)}
    </span>
  )
}

function QuotationComparison({ data, vi }: { data: MemberQuotationComparison[]; vi: boolean }) {
  const empty = vi ? 'Chưa có thông tin' : 'No information provided'
  const rows: { label: string; render: (entry: MemberQuotationComparison) => ReactNode }[] = [
    {
      label: vi ? 'Tổng báo giá' : 'Quote total',
      render: ({ quotation: q }) => <strong>{money(q.total, q.currency, vi)}</strong>,
    },
    { label: vi ? 'Trạng thái' : 'Status', render: ({ quotation: q }) => <QuotationStatus state={q.state} vi={vi} /> },
    {
      label: vi ? 'Mặt hàng và đơn giá' : 'Items and unit prices',
      render: ({ quotation: q }) =>
        q.lines.length ? (
          <ul className="member-comparison-items">
            {q.lines.map((line) => (
              <li key={line.id}>
                <strong>{line.name}</strong>
                {line.specifications && <span>{line.specifications}</span>}
                <span>
                  {new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB').format(line.quantity)} {unitLabel(line.unit, vi)} ·{' '}
                  {money(line.unitPrice, q.currency, vi)} / {unitLabel(line.unit, vi)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          empty
        ),
    },
    {
      label: vi ? 'Thời gian giao' : 'Delivery timing',
      render: ({ quotation: q }) =>
        q.deliveryMode || q.quotedDeliveryOn
          ? quotationDeliveryDescription(q.deliveryMode ?? 'EstimatedDate', q.deliveryLeadDays, q.quotedDeliveryOn, vi)
          : empty,
    },
    {
      label: vi ? 'Điều kiện và nơi giao' : 'Delivery terms and destination',
      render: ({ quotation: q }) => [q.incoterm, q.incotermPlace, q.destination].filter(Boolean).join(' · ') || empty,
    },
    {
      label: vi ? 'Điều khoản thanh toán' : 'Payment terms',
      render: ({ quotation: q }) => {
        const schedule = q.paymentScheduleTerms?.lines.length
          ? paymentScheduleDescription(q.paymentScheduleTerms, vi)
          : ''
        const details = [...new Set([schedule, q.paymentTerms].filter(Boolean))]
        return details.length ? details.join('\n') : empty
      },
    },
    {
      label: vi ? 'Hiệu lực đến' : 'Valid until',
      render: ({ quotation: q }) =>
        q.validUntil ? <time dateTime={q.validUntil}>{shipmentResponseDeadlineLabel(q.validUntil, vi)}</time> : empty,
    },
    {
      label: vi ? 'Phạm vi xác minh' : 'Verification scope',
      render: ({ publicSupplierId }) =>
        publicSupplierId ? (
          <Link to={`/suppliers/${publicSupplierId}#verification`}>
            {vi ? 'Xem hồ sơ xác minh' : 'View verification record'}
          </Link>
        ) : (
          empty
        ),
    },
  ]

  return (
    <div
      className="sales-grid quote-comparison-grid"
      tabIndex={0}
      role="region"
      aria-label={vi ? 'Bảng so sánh báo giá' : 'Quotation comparison table'}
    >
      <table className="quote-comparison-table" style={{ '--quote-comparison-count': data.length } as CSSProperties}>
        <colgroup>
          <col className="quote-comparison-criteria" />
          <col span={data.length} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{vi ? 'Tiêu chí' : 'Criteria'}</th>
            {data.map(({ quotation }) => (
              <th scope="col" key={quotation.id}>
                <span>{quotation.sellerName}</span>
                <Link to={`${buyerSalesPaths.Quotation}/${quotation.id}`}>
                  {quotation.number || (vi ? 'Mở báo giá' : 'Open quotation')}
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, render }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {data.map((entry) => (
                <td key={entry.quotation.id}>{render(entry)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function BuyerQuotationComparisonPage() {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState({ search: '', page: 1, attempt: 0 })
  const [listing, setListing] = useState<{ query: typeof query; data?: MemberQuotationPage; error?: unknown }>()
  const [selected, setSelected] = useState<MemberQuotationCandidate[]>([])
  const [result, setResult] = useState<MemberQuotationComparison[]>([])
  const [locked, setLocked] = useState(false)
  const [comparisonError, setComparisonError] = useState('')
  const [comparing, setComparing] = useState(false)
  const comparisonRequest = useRef<AbortController | null>(null)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const currentListing = listing?.query === query ? listing : undefined
  const quotes = currentListing?.data
  const loading = !currentListing
  const listError = currentListing?.error ? salesError(currentListing.error, vi) : ''

  useEffect(() => {
    const controller = new AbortController()
    void memberToolsApi
      .quotations(query.search, query.page, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        if (query.page > Math.max(1, data.totalPages)) {
          setQuery((current) => ({ ...current, page: Math.max(1, data.totalPages) }))
          return
        }
        setListing({ query, data })
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return
        if (memberRequired(failure)) setLocked(true)
        else setListing({ query, error: failure })
      })
    return () => controller.abort()
  }, [query])

  useEffect(() => () => comparisonRequest.current?.abort(), [])
  useEffect(() => {
    const heading = resultHeading.current
    if (!result.length || !heading) return
    heading.focus({ preventScroll: true })
    heading.scrollIntoView({ block: 'start' })
  }, [result])

  function toggle(quote: MemberQuotationCandidate) {
    setSelected((current) =>
      current.some((item) => item.id === quote.id)
        ? current.filter((item) => item.id !== quote.id)
        : current.length < maximumQuotes
          ? [...current, quote]
          : current,
    )
    setResult([])
    setComparisonError('')
  }

  async function compare() {
    const controller = new AbortController()
    comparisonRequest.current = controller
    setComparing(true)
    setComparisonError('')
    setResult([])
    try {
      const data = await memberToolsApi.compare(
        selected.map((quote) => quote.id),
        controller.signal,
      )
      if (!controller.signal.aborted) setResult(data)
    } catch (failure) {
      if (controller.signal.aborted) return
      if (memberRequired(failure)) setLocked(true)
      else if (failure instanceof ApiError && failure.status === 404) {
        setSelected([])
        setQuery((current) => ({ ...current, attempt: current.attempt + 1 }))
        setComparisonError(
          vi
            ? 'Có báo giá đã thay đổi. Hãy chọn lại báo giá từ danh sách.'
            : 'A quotation has changed. Select the quotations again from the list.',
        )
      } else setComparisonError(salesError(failure, vi))
    } finally {
      if (!controller.signal.aborted) setComparing(false)
    }
  }

  const label = (quote: MemberQuotationCandidate) => [quote.number, quote.sellerName].filter(Boolean).join(' · ')

  return (
    <div className="sales-page list-page sales-register-page quote-comparison-page">
      <header className="sales-heading">
        <h1>
          <OverviewIcon name="document" size={22} />
          {vi ? 'So sánh báo giá' : 'Compare quotations'}
        </h1>
        {!locked && (
          <p id="quote-comparison-guide">
            {vi
              ? 'Chọn từ 2 đến 4 báo giá cho cùng nhu cầu mua hàng.'
              : 'Choose 2 to 4 quotations for the same purchasing need.'}
          </p>
        )}
      </header>
      {locked ? (
        <MemberToolsAccess seller={false} vi={vi} />
      ) : (
        <>
          <section className="sales-register" aria-label={vi ? 'Báo giá đã nhận' : 'Received quotations'}>
            <div className="sales-toolbar quote-register-toolbar">
              <button
                type="button"
                data-tone="primary"
                aria-describedby="quote-comparison-guide"
                disabled={selected.length < 2 || comparing}
                onClick={() => void compare()}
              >
                <OverviewIcon name="list" size={16} />
                {comparing ? (vi ? 'Đang so sánh…' : 'Comparing…') : vi ? 'So sánh' : 'Compare'}
              </button>
              <span className="list-record-count" aria-live="polite">
                {vi ? 'Đã chọn' : 'Selected'} {selected.length}/{maximumQuotes}
              </span>
              {!!selected.length && (
                <ul className="quote-selection" aria-label={vi ? 'Báo giá đã chọn' : 'Selected quotations'}>
                  {selected.map((quote) => (
                    <li key={quote.id}>
                      <button
                        type="button"
                        disabled={comparing}
                        onClick={() => toggle(quote)}
                        aria-label={`${vi ? 'Bỏ chọn' : 'Remove'} ${label(quote)}`}
                      >
                        {quote.number || quote.sellerName}
                        <OverviewIcon name="close" size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <form
                className="quote-register-search"
                role="search"
                aria-label={vi ? 'Tìm báo giá đã nhận' : 'Search received quotations'}
                onSubmit={(event) => {
                  event.preventDefault()
                  setQuery((current) => ({ search: draft.trim(), page: 1, attempt: current.attempt + 1 }))
                }}
              >
                <input
                  type="search"
                  maxLength={200}
                  aria-label={
                    vi ? 'Tìm theo báo giá, nhà cung cấp hoặc tên yêu cầu' : 'Search by quotation, supplier or request'
                  }
                  placeholder={vi ? 'Mã báo giá, nhà cung cấp…' : 'Quotation no., supplier…'}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                />
                <button type="submit">
                  <OverviewIcon name="search" size={16} />
                  {vi ? 'Tìm' : 'Search'}
                </button>
              </form>
            </div>
            {comparisonError && <p role="alert">{comparisonError}</p>}
            <div className="sales-grid quote-picker-grid" aria-busy={loading}>
              <table className="member-quote-picker">
                <thead>
                  <tr>
                    <th scope="col">{vi ? 'Chọn' : 'Select'}</th>
                    <th scope="col">{vi ? 'Báo giá' : 'Quotation'}</th>
                    <th scope="col" className="member-quote-wide">
                      {vi ? 'Nhà cung cấp' : 'Supplier'}
                    </th>
                    <th scope="col" className="member-quote-wide">
                      {vi ? 'Trạng thái' : 'Status'}
                    </th>
                    <th scope="col" className="sales-number">
                      {vi ? 'Giá trị' : 'Amount'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {quotes?.items.map((quote) => {
                    const checked = selected.some((item) => item.id === quote.id)
                    return (
                      <tr key={quote.id} className={checked ? 'is-selected' : undefined}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={label(quote)}
                            checked={checked}
                            disabled={comparing || (!checked && selected.length >= maximumQuotes)}
                            onChange={() => toggle(quote)}
                          />
                        </td>
                        <td>
                          <Link to={`${buyerSalesPaths.Quotation}/${quote.id}`}>
                            {quote.number || (vi ? 'Mở báo giá' : 'Open quotation')}
                          </Link>
                          {quote.requestSubject && <small>{quote.requestSubject}</small>}
                          <div className="member-quote-mobile">
                            <span>{quote.sellerName}</span>
                            <QuotationStatus state={quote.state} vi={vi} />
                          </div>
                        </td>
                        <td className="member-quote-wide">{quote.sellerName}</td>
                        <td className="member-quote-wide">
                          <QuotationStatus state={quote.state} vi={vi} />
                        </td>
                        <td className="sales-number">{money(quote.total, quote.currency, vi)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {loading && <p role="status">{vi ? 'Đang tải báo giá…' : 'Loading quotations…'}</p>}
            {listError && (
              <div className="member-tools-state quote-list-error">
                <p role="alert">{listError}</p>
                <button
                  type="button"
                  onClick={() => setQuery((current) => ({ ...current, attempt: current.attempt + 1 }))}
                >
                  {vi ? 'Thử lại' : 'Try again'}
                </button>
              </div>
            )}
            {quotes?.items.length === 0 && (
              <p>
                {query.search
                  ? vi
                    ? 'Không tìm thấy báo giá phù hợp.'
                    : 'No quotations match your search.'
                  : vi
                    ? 'Chưa có báo giá để so sánh.'
                    : 'There are no quotations to compare yet.'}
              </p>
            )}
            {quotes && quotes.totalPages > 1 && (
              <SourcingPagination
                page={query.page}
                total={quotes.totalPages}
                onPage={(page) => setQuery((current) => ({ ...current, page }))}
              />
            )}
          </section>
          {!!result.length && (
            <section className="sales-register quote-comparison-result" aria-labelledby="quote-comparison-result">
              <h2 id="quote-comparison-result" tabIndex={-1} ref={resultHeading}>
                {vi ? 'Kết quả so sánh' : 'Comparison results'}
              </h2>
              <QuotationComparison data={result} vi={vi} />
              <p className="quote-comparison-note">
                {vi
                  ? 'Đối chiếu số lượng, đơn vị và tiền tệ trước khi so giá.'
                  : 'Check quantities, units and currencies before comparing prices.'}
              </p>
            </section>
          )}
        </>
      )}
    </div>
  )
}
