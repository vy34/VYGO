import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { tradeWorkspaceLabels } from '../../workspace/i18n/workspaceMessages'
import { tradeApi, tradeError, rfqStatus, quotationProgress } from '../api/tradeApi'
import { printRfq } from '../printing/printRfq'
import type { Rfq, RfqPage } from '../api/tradeApi'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ListCount from '../../../shared/components/tables/ListCount'
import RfqFormDialog from '../components/RfqFormDialog'
import RfqResponseDeadline from '../components/RfqResponseDeadline'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { parseCalendarDate } from '../../../shared/i18n/calendarDate'
import RfqCreateForm from '../components/RfqCreateForm'
import RfqDocument from '../components/RfqDocument'
import { buyerSalesPaths } from '../model/buyerSalesPaths'
import '../styles/sales.css'
import '../styles/rfq-document.css'
import '../styles/rfq-form.css'

const number = (d: Rfq) => d.number || `RFQ-${d.id}`
const paths = (seller: boolean, samples = false) =>
  `/${seller ? 'seller' : 'buyer'}/${samples && !seller ? 'samples' : 'requests'}`

export default function RfqsPage({
  workspace = false,
  samples = false,
  creating = false,
}: {
  workspace?: boolean | 'buyer'
  samples?: boolean
  creating?: boolean
}) {
  const { id } = useParams()
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const navigate = useNavigate()
  const seller = workspace === true || (!workspace && !!user?.roles.includes('Seller'))
  const base = paths(seller, samples)
  const quoteRequestsLabel = seller ? tradeWorkspaceLabels.sellerQuoteRequests : tradeWorkspaceLabels.buyerQuoteRequests
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [columns, setColumns] = useState({ number: '', partner: '', subject: '', item: '', currency: '' })
  const [dates, setDates] = useState({ from: '', to: '' })
  const [status, setStatus] = useState('')
  const [searchDraft, setSearchDraft] = useState(() => ({ ...dates, status: '' }))
  const [searchFormKey, setSearchFormKey] = useState(0)
  const searchDialog = useRef<HTMLDialogElement>(null)
  const [detailError, setDetailError] = useState('')
  const [printError, setPrintError] = useState('')
  const [loading, setLoading] = useState(false)
  const [list, setList] = useState<RfqPage | null>(null)
  const [detail, setDetail] = useState<Rfq | null>(null)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState('')
  useEffect(() => {
    const c = new AbortController()
    setError('')
    setSelected('')
    setLoading(true)
    const timer = window.setTimeout(() => {
      const from = dates.from ? new Date(`${dates.from}T00:00:00`) : null
      const before = dates.to ? new Date(`${dates.to}T00:00:00`) : null
      if (before) before.setDate(before.getDate() + 1)
      const task = tradeApi
        .list(page, c.signal, {
          kind: samples ? 'Sample' : 'Quotation',
          ...columns,
          status,
          createdFrom: from?.toISOString(),
          createdBefore: before?.toISOString(),
        })
        .then((r) => {
          if (!c.signal.aborted) setList(r)
        })
      void task
        .catch((e) => {
          if (!c.signal.aborted) setError(tradeError(e, vi))
        })
        .finally(() => {
          if (!c.signal.aborted) setLoading(false)
        })
    }, 300)
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [page, columns, dates, status, samples, attempt, vi, user?.id])
  useEffect(() => {
    setDetail(null)
    setDetailError('')
    if (!id) return
    const controller = new AbortController()
    void tradeApi
      .detail(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setDetail(value)
      })
      .catch((error) => {
        if (!controller.signal.aborted) setDetailError(tradeError(error, vi))
      })
    return () => controller.abort()
  }, [id, vi, user?.id, attempt])
  const chosen = !loading && !error ? list?.items.find((r) => r.id === selected) : undefined
  const canCreateQuotation =
    !!chosen && !chosen.isBuyer && chosen.kind !== 'Sample' && !!chosen.allowedActions?.includes('CreateQuotation')
  function printSelected() {
    if (!chosen) return
    setPrintError(
      printRfq(chosen, vi) ? '' : vi ? 'Cho phép mở cửa sổ để in phiếu.' : 'Allow the print window to open.',
    )
  }
  const hasFilters = !!status || !!dates.from || !!dates.to || Object.values(columns).some((value) => value.trim())
  function columnInput(key: keyof typeof columns, label: string) {
    return (
      <input
        type="search"
        aria-label={label}
        maxLength={200}
        value={columns[key]}
        onChange={(event) => {
          setColumns((previous) => ({ ...previous, [key]: event.target.value }))
          setPage(1)
          setSelected('')
        }}
      />
    )
  }
  return (
    <div className="sales-page rfq-document-page list-page">
      <header className="sales-heading">
        <h1>
          <OverviewIcon name="request" size={22} />
          {samples ? (vi ? 'Yêu cầu mẫu' : 'Sample requests') : quoteRequestsLabel[locale]}
        </h1>
      </header>
      <dialog ref={searchDialog} className="list-search-dialog" aria-labelledby="rfq-search-title">
        <form
          noValidate
          onInput={(event) => {
            if (event.target instanceof HTMLInputElement) event.target.setCustomValidity('')
          }}
          onSubmit={(event) => {
            event.preventDefault()
            event.currentTarget.querySelectorAll('input').forEach((input) => input.setCustomValidity(''))
            for (const field of ['from', 'to']) {
              const input = event.currentTarget.querySelector<HTMLInputElement>(`#rfq-search-${field}`)!
              if (input.value.trim() && !parseCalendarDate(input.value, 'vi')) {
                input.setCustomValidity(
                  vi ? 'Nhập ngày hợp lệ theo định dạng dd/mm/yyyy.' : 'Enter a valid date as dd/mm/yyyy.',
                )
                input.reportValidity()
                return
              }
            }
            if (searchDraft.from && searchDraft.to && searchDraft.from > searchDraft.to) {
              const input = event.currentTarget.querySelector<HTMLInputElement>('#rfq-search-to')!
              input.setCustomValidity(
                vi ? 'Đến ngày phải bằng hoặc sau từ ngày.' : 'To date must be on or after from date.',
              )
              input.reportValidity()
              return
            }
            setStatus(searchDraft.status)
            setDates({ from: searchDraft.from, to: searchDraft.to })
            setPage(1)
            setSelected('')
            searchDialog.current?.close()
          }}
        >
          <header>
            <OverviewIcon name="document" size={22} />
            <h2 id="rfq-search-title">{vi ? 'Điều kiện tìm yêu cầu báo giá' : 'Search quotation requests'}</h2>
          </header>
          <div className="list-search-fields" key={searchFormKey}>
            <label htmlFor="rfq-search-from">
              <span>{vi ? 'Từ ngày' : 'From date'}</span>
              <LocalizedDateInput
                id="rfq-search-from"
                dayFirst
                value={searchDraft.from}
                max={searchDraft.to || undefined}
                onChange={(from) => setSearchDraft((previous) => ({ ...previous, from }))}
              />
            </label>
            <label htmlFor="rfq-search-to">
              <span>{vi ? 'Đến ngày' : 'To date'}</span>
              <LocalizedDateInput
                id="rfq-search-to"
                dayFirst
                value={searchDraft.to}
                min={searchDraft.from || undefined}
                onChange={(to) => setSearchDraft((previous) => ({ ...previous, to }))}
              />
            </label>
            <label>
              <span>{vi ? 'Trạng thái' : 'Status'}</span>
              <select
                value={searchDraft.status}
                onChange={(event) => setSearchDraft((previous) => ({ ...previous, status: event.target.value }))}
              >
                <option value="">{vi ? 'Tất cả trạng thái' : 'All statuses'}</option>
                {['Draft', 'Open', 'Submitted', 'Responded', 'Closed', 'Declined', 'Cancelled', 'Completed'].map(
                  (value) => (
                    <option key={value} value={value}>
                      {rfqStatus(value, vi)}
                    </option>
                  ),
                )}
              </select>
            </label>
          </div>
          <footer>
            <button
              type="button"
              onClick={() => {
                setSearchDraft({ from: '', to: '', status: '' })
                setSearchFormKey((value) => value + 1)
                searchDialog.current?.querySelectorAll('input').forEach((input) => input.setCustomValidity(''))
              }}
            >
              {vi ? 'Xóa điều kiện' : 'Clear conditions'}
            </button>
            <button type="submit" data-tone="primary">
              <OverviewIcon name="search" size={16} />
              {vi ? 'Tìm' : 'Search'}
            </button>
            <button type="button" onClick={() => searchDialog.current?.close()}>
              {vi ? 'Hủy' : 'Cancel'}
            </button>
          </footer>
        </form>
      </dialog>
      {error && (
        <ToastNotice variant="error">
          {error}
          <button type="button" onClick={() => setAttempt((a) => a + 1)}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </ToastNotice>
      )}
      {printError && <ToastNotice variant="error">{printError}</ToastNotice>}
      <section className="sales-register">
        <div className="sales-toolbar">
          {!seller && !samples && (
            <Link to="/buyer/rfqs/new">
              <OverviewIcon name="plus" size={16} />
              {vi ? 'Thêm' : 'New'}
            </Link>
          )}
          <button
            type="button"
            disabled={!chosen}
            onClick={() => {
              if (chosen) void navigate(`${base}/${chosen.id}`)
            }}
          >
            <OverviewIcon name="eye" size={16} />
            {vi ? 'Xem' : 'View'}
          </button>
          {seller && !samples && (
            <button
              type="button"
              disabled={!canCreateQuotation}
              onClick={() => {
                if (chosen && canCreateQuotation) void navigate(`/seller/sales?rfq=${encodeURIComponent(chosen.id)}`)
              }}
            >
              <OverviewIcon name="document" size={16} />
              {vi ? 'Lập báo giá' : 'Create quotation'}
            </button>
          )}
          {!seller && !samples && (
            <>
              <button
                type="button"
                disabled={!chosen || chosen.status !== 'Draft'}
                onClick={() => {
                  if (chosen) void navigate(`${base}/${chosen.id}?edit=1`)
                }}
              >
                <OverviewIcon name="edit" size={16} />
                {vi ? 'Sửa' : 'Edit'}
              </button>
              <button
                type="button"
                disabled={!chosen}
                onClick={() => {
                  if (chosen) void navigate(`/buyer/rfqs/new?copy=${chosen.id}`)
                }}
              >
                <OverviewIcon name="document" size={16} />
                {vi ? 'Chép dữ liệu' : 'Copy'}
              </button>
            </>
          )}
          <button type="button" disabled={!chosen} onClick={printSelected}>
            <OverviewIcon name="print" size={16} />
            {vi ? 'In' : 'Print'}
          </button>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => {
              setSearchDraft({ ...dates, status })
              setSearchFormKey((value) => value + 1)
              searchDialog.current?.showModal()
            }}
          >
            <OverviewIcon name="search" size={16} />
            {vi ? 'Tìm' : 'Search'}
          </button>
          <ListCount total={list?.totalCount} shown={list?.items.length} />
          <button type="button" onClick={() => setAttempt((a) => a + 1)}>
            <OverviewIcon name="refresh" size={16} />
            {vi ? 'Tải lại' : 'Reload'}
          </button>
        </div>
        {list && (
          <>
            <div
              className="sales-grid"
              role="region"
              tabIndex={0}
              aria-label={vi ? 'Bảng yêu cầu' : 'Requests table'}
              aria-busy={loading}
            >
              <table className="rfq-register-table">
                <colgroup>
                  <col className="rfq-col-select" />
                  <col className="rfq-col-date" />
                  <col className="rfq-col-number" />
                  <col />
                  <col />
                  <col className="rfq-col-currency" />
                  <col className="rfq-col-status" />
                  {!samples && <col className="rfq-col-quotation" />}
                  <col className="rfq-col-deadline" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col" aria-label={vi ? 'Chọn phiếu' : 'Select request'} />
                    <th data-card="hide" scope="col">
                      {vi ? 'Ngày' : 'Date'}
                    </th>
                    <th scope="col">{vi ? 'Số phiếu' : 'Number'}</th>
                    <th scope="col">{vi ? 'Đối tác' : 'Counterparty'}</th>
                    <th data-card="hide" scope="col">
                      {vi ? 'Tiêu đề / Diễn giải' : 'Subject / Description'}
                    </th>
                    <th data-card="hide" scope="col">
                      {vi ? 'Ngoại tệ' : 'Currency'}
                    </th>
                    <th scope="col">{vi ? 'Trạng thái' : 'Status'}</th>
                    {!samples && <th scope="col">{vi ? 'Báo giá' : 'Quotation'}</th>}
                    <th scope="col">{vi ? 'Hạn phản hồi' : 'Response deadline'}</th>
                  </tr>
                  <tr className="list-column-filters">
                    <td>
                      {hasFilters ? (
                        <button
                          type="button"
                          className="list-clear-filters"
                          aria-label={vi ? 'Xóa bộ lọc' : 'Clear filters'}
                          onClick={() => {
                            setColumns({ number: '', partner: '', subject: '', item: '', currency: '' })
                            setDates({ from: '', to: '' })
                            setStatus('')
                            setPage(1)
                            setSelected('')
                          }}
                        >
                          <OverviewIcon name="close" size={15} />
                        </button>
                      ) : (
                        <span aria-hidden="true">*</span>
                      )}
                    </td>
                    <td />
                    <td className="rfq-number-filter">
                      {columnInput('number', vi ? 'Tìm số phiếu' : 'Search number')}
                    </td>
                    <td>{columnInput('partner', vi ? 'Tìm đối tác' : 'Search counterparty')}</td>
                    <td>{columnInput('subject', vi ? 'Tìm tiêu đề / diễn giải' : 'Search subject / description')}</td>
                    <td>
                      <select
                        aria-label={vi ? 'Lọc ngoại tệ' : 'Filter currency'}
                        value={columns.currency}
                        onChange={(event) => {
                          setColumns((current) => ({ ...current, currency: event.target.value }))
                          setPage(1)
                          setSelected('')
                        }}
                      >
                        <option value="">{vi ? 'Tất cả' : 'All'}</option>
                        {['VND', 'USD', 'EUR'].map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        aria-label={vi ? 'Lọc trạng thái' : 'Filter status'}
                        value={status}
                        onChange={(event) => {
                          setStatus(event.target.value)
                          setPage(1)
                          setSelected('')
                        }}
                      >
                        <option value="">{vi ? 'Tất cả' : 'All'}</option>
                        {[
                          'Draft',
                          'Open',
                          'Submitted',
                          'Responded',
                          'Closed',
                          'Declined',
                          'Cancelled',
                          'Completed',
                        ].map((value) => (
                          <option key={value} value={value}>
                            {rfqStatus(value, vi)}
                          </option>
                        ))}
                      </select>
                    </td>
                    {!samples && <td />}
                    <td />
                  </tr>
                </thead>
                <tbody>
                  {list.items.map((r) => (
                    <tr
                      key={r.id}
                      className={selected === r.id ? 'is-selected' : undefined}
                      onDoubleClick={() => {
                        void navigate(`${base}/${r.id}`)
                      }}
                    >
                      <td>
                        <input
                          type="radio"
                          name="rfq-document"
                          checked={selected === r.id}
                          onChange={() => setSelected(r.id)}
                          aria-label={`${vi ? 'Chọn' : 'Select'} ${number(r)}`}
                        />
                      </td>
                      <td>{r.createdAt ? new Date(r.createdAt).toLocaleDateString(locale) : ''}</td>
                      <td>
                        <Link to={`${base}/${r.id}`}>{r.number || ''}</Link>
                      </td>
                      <td>{r.isBuyer ? r.sellerName : r.buyerName}</td>
                      <td>{r.subject}</td>
                      <td>{r.terms?.currency || ''}</td>
                      <td>
                        <span className="sales-state" data-state={r.status}>
                          {rfqStatus(r.status, vi)}
                        </span>
                      </td>
                      {!samples && (
                        <td>
                          {r.quotationId ? (
                            <Link to={`${r.isBuyer ? buyerSalesPaths.Quotation : '/seller/sales'}/${r.quotationId}`}>
                              {quotationProgress(r, vi)}
                            </Link>
                          ) : (
                            quotationProgress(r, vi)
                          )}
                        </td>
                      )}
                      <td>
                        <RfqResponseDeadline value={r.terms?.responseDeadline} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {list.items.length === 0 && (
              <p>{vi ? 'Không có chứng từ phù hợp với điều kiện lọc.' : 'No documents match the filters.'}</p>
            )}
            <div className="sales-pagination">
              <span>
                {list.totalCount} {vi ? 'chứng từ' : 'documents'} · {page} / {Math.max(1, list.totalPages)}
              </span>
              <button disabled={loading || page <= 1} onClick={() => setPage((p) => p - 1)}>
                {vi ? 'Trước' : 'Previous'}
              </button>
              <button disabled={loading || page >= list.totalPages} onClick={() => setPage((p) => p + 1)}>
                {vi ? 'Sau' : 'Next'}
              </button>
            </div>
          </>
        )}
      </section>
      {(creating || id) && (
        <RfqFormDialog
          title={
            creating
              ? vi
                ? 'Thêm yêu cầu báo giá'
                : 'New quotation request'
              : vi
                ? 'Yêu cầu báo giá'
                : 'Quotation request'
          }
          onClose={() => {
            void navigate(base)
          }}
        >
          {creating ? (
            <RfqCreateForm
              onSaved={(value) => {
                setDetail(value)
                setAttempt((current) => current + 1)
                void navigate(`${base}/${value.id}`, { replace: true })
              }}
              onCancel={() => {
                void navigate(base)
              }}
            />
          ) : detail && detail.id === id ? (
            <RfqDocument
              key={`${detail.id}-${detail.version}`}
              value={detail}
              onChanged={(value) => {
                setDetail(value)
                setAttempt((current) => current + 1)
              }}
              base={paths(seller, detail.kind === 'Sample')}
            />
          ) : detailError ? (
            <ToastNotice variant="error">
              {detailError}
              <button type="button" onClick={() => setAttempt((current) => current + 1)}>
                {vi ? 'Thử lại' : 'Retry'}
              </button>
            </ToastNotice>
          ) : (
            <p className="rfq-loading" role="status">
              {vi ? 'Đang tải phiếu…' : 'Loading request…'}
            </p>
          )}
        </RfqFormDialog>
      )}
      {!error && !list && (
        <p className="rfq-loading" role="status">
          {vi ? 'Đang tải chứng từ…' : 'Loading documents…'}
        </p>
      )}
    </div>
  )
}
