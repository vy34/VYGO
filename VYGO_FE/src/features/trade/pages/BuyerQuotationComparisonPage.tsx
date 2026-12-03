import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../../shared/api/client'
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
import { paymentScheduleDescription } from '../model/paymentSchedule'
import { quotationDeliveryDescription, shipmentResponseDeadlineLabel } from '../model/shipmentDeadline'
import MemberToolsAccess from '../components/MemberToolsAccess'
import '../styles/member-tools.css'

const maximumQuotes = 4

function money(amount: number, currency: string, vi: boolean) {
  return `${new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { maximumFractionDigits: 4 }).format(amount)} ${currency}`.trim()
}

function QuotationComparison({ data, vi }: { data: MemberQuotationComparison[]; vi: boolean }) {
  const empty = vi ? 'Chưa có thông tin' : 'No information provided'
  const rows: { label: string; render: (entry: MemberQuotationComparison) => ReactNode }[] = [
    { label: vi ? 'Trạng thái' : 'Status', render: ({ quotation: q }) => stateLabel(q.state, vi) },
    { label: vi ? 'Tổng báo giá' : 'Quote total', render: ({ quotation: q }) => money(q.total, q.currency, vi) },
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
      className="member-tools-table-scroll"
      tabIndex={0}
      role="region"
      aria-label={vi ? 'Bảng so sánh báo giá' : 'Quotation comparison table'}
    >
      <table className="member-tools-table member-comparison-table">
        <thead>
          <tr>
            <th scope="col">{vi ? 'Tiêu chí' : 'Criteria'}</th>
            {data.map(({ quotation }) => (
              <th scope="col" key={quotation.id}>
                <span>{quotation.sellerName}</span>
                <Link to={`/buyer/sales/${quotation.id}`}>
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
    if (result.length) resultHeading.current?.focus()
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
    <div className="member-tools-page">
      <header className="member-tools-heading">
        <h1>{vi ? 'So sánh báo giá' : 'Compare quotations'}</h1>
      </header>
      {locked ? (
        <MemberToolsAccess seller={false} vi={vi} />
      ) : (
        <>
          <section className="member-tools-panel">
            <header className="member-tools-panel-heading">
              <div>
                <h2>{vi ? 'Báo giá đã nhận' : 'Received quotations'}</h2>
                <p>
                  {vi
                    ? 'Chọn từ 2 đến 4 báo giá cho cùng nhu cầu mua hàng.'
                    : 'Choose 2 to 4 quotations for the same purchasing need.'}
                </p>
              </div>
              <form
                className="member-tools-search"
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
                  placeholder={vi ? 'Báo giá, nhà cung cấp, yêu cầu' : 'Quotation, supplier, request'}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                />
                <button type="submit">{vi ? 'Tìm' : 'Search'}</button>
              </form>
            </header>
            {listError && (
              <div className="member-tools-state">
                <p role="alert">{listError}</p>
                <button
                  type="button"
                  onClick={() => setQuery((current) => ({ ...current, attempt: current.attempt + 1 }))}
                >
                  {vi ? 'Thử lại' : 'Try again'}
                </button>
              </div>
            )}
            {loading ? (
              <p role="status">{vi ? 'Đang tải báo giá…' : 'Loading quotations…'}</p>
            ) : (
              !listError &&
              quotes &&
              (quotes.items.length ? (
                <>
                  <div className="member-tools-table-scroll">
                    <table className="member-tools-table member-quote-picker">
                      <thead>
                        <tr>
                          <th scope="col">{vi ? 'Chọn' : 'Select'}</th>
                          <th scope="col">{vi ? 'Báo giá' : 'Quotation'}</th>
                          <th scope="col">{vi ? 'Nhà cung cấp' : 'Supplier'}</th>
                          <th scope="col">{vi ? 'Trạng thái' : 'Status'}</th>
                          <th scope="col">{vi ? 'Tổng báo giá' : 'Total'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {quotes.items.map((quote) => {
                          const checked = selected.some((item) => item.id === quote.id)
                          return (
                            <tr key={quote.id}>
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
                                <Link to={`/buyer/sales/${quote.id}`}>
                                  {quote.number || (vi ? 'Mở báo giá' : 'Open quotation')}
                                </Link>
                                {quote.requestSubject && <p>{quote.requestSubject}</p>}
                              </td>
                              <td>{quote.sellerName}</td>
                              <td>{stateLabel(quote.state, vi)}</td>
                              <td>{money(quote.total, quote.currency, vi)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  {quotes.totalPages > 1 && (
                    <nav
                      className="member-tools-pagination"
                      aria-label={vi ? 'Phân trang báo giá' : 'Quotation pagination'}
                    >
                      <button
                        type="button"
                        disabled={query.page <= 1}
                        onClick={() => setQuery((current) => ({ ...current, page: current.page - 1 }))}
                      >
                        {vi ? 'Trước' : 'Previous'}
                      </button>
                      <span>
                        {query.page} / {quotes.totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={query.page >= quotes.totalPages}
                        onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}
                      >
                        {vi ? 'Sau' : 'Next'}
                      </button>
                    </nav>
                  )}
                </>
              ) : (
                <p className="member-tools-empty">
                  {query.search
                    ? vi
                      ? 'Không tìm thấy báo giá phù hợp.'
                      : 'No quotations match your search.'
                    : vi
                      ? 'Chưa có báo giá để so sánh.'
                      : 'There are no quotations to compare yet.'}
                </p>
              ))
            )}
            {!!selected.length && (
              <div className="member-tools-selection">
                <ul>
                  {selected.map((quote) => (
                    <li key={quote.id}>
                      <button
                        type="button"
                        disabled={comparing}
                        onClick={() => toggle(quote)}
                        aria-label={`${vi ? 'Bỏ chọn' : 'Remove'} ${label(quote)}`}
                      >
                        {label(quote)} <span aria-hidden="true">×</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="member-tools-primary"
                  disabled={selected.length < 2 || comparing}
                  onClick={() => void compare()}
                >
                  {comparing
                    ? vi
                      ? 'Đang so sánh…'
                      : 'Comparing…'
                    : `${vi ? 'So sánh' : 'Compare'} (${selected.length})`}
                </button>
              </div>
            )}
            {comparisonError && <p role="alert">{comparisonError}</p>}
          </section>
          {!!result.length && (
            <section className="member-tools-panel">
              <h2 tabIndex={-1} ref={resultHeading}>
                {vi ? 'Kết quả so sánh' : 'Comparison results'}
              </h2>
              <p>
                {vi
                  ? 'Đối chiếu số lượng, đơn vị và tiền tệ trước khi so giá.'
                  : 'Check quantities, units and currencies before comparing prices.'}
              </p>
              <QuotationComparison data={result} vi={vi} />
            </section>
          )}
        </>
      )}
    </div>
  )
}
