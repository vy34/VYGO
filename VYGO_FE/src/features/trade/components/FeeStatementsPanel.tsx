import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import FilterableTable from '../../../shared/components/tables/FilterableTable'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { request } from '../../../shared/api/client'
import { salesError } from '../model/salesLabels'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import SalesActionDialog from './SalesActionDialog'
import ListCount from '../../../shared/components/tables/ListCount'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { normalizeTableSearch } from '../../../shared/components/tables/tableSearch'

type Statement = {
  id: string
  currency: string
  periodFrom: string
  periodTo: string
  dueOn: string
  createdAt: string
  remindedAt: string | null
  outstandingSnapshot: number
  outstandingNow: number
  lines: {
    orderId: string
    number: string
    openingCharge: number
    periodCharge: number
    totalCharge: number
    paidToDate: number
    due: number
    credit: number
  }[]
}
export default function FeeStatementsPanel({
  seller,
  admin,
  vi,
  refreshKey = 0,
}: {
  seller: string
  admin: boolean
  vi: boolean
  refreshKey?: number
}) {
  const [rows, setRows] = useState<Statement[]>([])
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState('')
  const [selectedRow, setSelectedRow] = useState('')
  const [filters, setFilters] = useState({ period: '', currency: '', due: '', state: '' })
  const [page, setPage] = useState(1)
  const searchInput = useRef<HTMLInputElement>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [createError, setCreateError] = useState('')
  const selectedStatement = rows.find((row) => row.id === selectedId)
  const money = (amount: number, currency: string) =>
    new Intl.NumberFormat(vi ? 'vi' : 'en', { style: 'currency', currency }).format(amount)
  const today = new Date().toISOString().slice(0, 10)
  const [from, setFrom] = useState(today.slice(0, 8) + '01')
  const [to, setTo] = useState(today)
  const [due, setDue] = useState(today)
  const [currency, setCurrency] = useState('VND')
  const command = useRef({ value: '', key: randomUuid() })
  const path = '/api/v1/marketplace/operations/statements'
  useEffect(() => {
    const c = new AbortController()
    setLoading(true)
    void request<Statement[]>(`${path}/${seller}`, { signal: c.signal })
      .then((value) => {
        if (!c.signal.aborted) {
          setRows(value)
          setError('')
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(salesError(e, vi))
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false)
      })
    return () => c.abort()
  }, [seller, retry, vi, refreshKey])
  const validPeriod = !!from && !!to && !!due && from <= to && to <= today && due >= to
  async function create() {
    if (busy || !validPeriod) return
    setCreateError('')
    const body = { sellerId: seller, currency, periodFrom: from, periodTo: to, dueOn: due }
    const value = JSON.stringify(body)
    if (command.current.value !== value) command.current = { value, key: randomUuid() }
    setBusy(true)
    try {
      await request(path, { method: 'POST', body: { ...body, requestKey: command.current.key } })
      setCreateOpen(false)
      setRetry((x) => x + 1)
    } catch (e) {
      setCreateError(salesError(e, vi))
    } finally {
      setBusy(false)
    }
  }
  const displayDate = (value: string) => (vi ? value.split('-').reverse().join('/') : value)
  const statementState = (statement: Statement) =>
    statement.outstandingNow <= 0 ? 'Settled' : statement.dueOn < today ? 'Overdue' : 'NotDue'
  const stateLabel = (value: string) =>
    value === 'Settled'
      ? vi
        ? 'Đã tất toán'
        : 'Settled'
      : value === 'Overdue'
        ? vi
          ? 'Quá hạn'
          : 'Overdue'
        : vi
          ? 'Chưa đến hạn'
          : 'Not due'
  const filtered = rows.filter(
    (row) =>
      normalizeTableSearch(`${displayDate(row.periodFrom)} ${displayDate(row.periodTo)}`).includes(
        normalizeTableSearch(filters.period),
      ) &&
      (!filters.currency || row.currency === filters.currency) &&
      normalizeTableSearch(displayDate(row.dueOn)).includes(normalizeTableSearch(filters.due)) &&
      (!filters.state || statementState(row) === filters.state),
  )
  const totalPages = Math.max(1, Math.ceil(filtered.length / 20))
  const currentPage = Math.min(page, totalPages)
  const pageRows = filtered.slice((currentPage - 1) * 20, currentPage * 20)
  const chosen = pageRows.find((row) => row.id === selectedRow)
  const hasFilters = Object.values(filters).some(Boolean)
  function changeFilter(key: keyof typeof filters, value: string) {
    setFilters((current) => ({ ...current, [key]: value }))
    setPage(1)
    setSelectedRow('')
  }

  function download(s: Statement) {
    const escape = (v: unknown) => {
      let text = String(v ?? '')
      if (typeof v === 'string' && /^[=+\-@]/.test(text)) text = "'" + text
      return '"' + text.replaceAll('"', '""') + '"'
    }
    const lines = [
      [
        'Order',
        'Currency',
        'Opening fee',
        'Period change',
        'Total fee',
        'Paid at cutoff',
        'Due at cutoff',
        'Credit at cutoff',
      ],
      ...s.lines.map((l) => [
        l.number,
        s.currency,
        l.openingCharge,
        l.periodCharge,
        l.totalCharge,
        l.paidToDate,
        l.due,
        l.credit,
      ]),
    ]
    const url = URL.createObjectURL(
      new Blob(['\uFEFF' + lines.map((r) => r.map(escape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = `VYGO-fee-${s.periodTo}-${s.id}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section
      className="sales-tab-content commission-card commission-statements"
      aria-label={vi ? 'Đối soát theo kỳ' : 'Commission statements'}
      aria-busy={loading}
    >
      {error && (
        <ToastNotice variant="error">
          {error}
          <button onClick={() => setRetry((x) => x + 1)}>{vi ? 'Tải lại' : 'Retry'}</button>
        </ToastNotice>
      )}

      {admin && createOpen && (
        <SalesActionDialog
          modal
          label={vi ? 'Tạo đối soát' : 'Create statement'}
          busy={busy}
          onClose={() => setCreateOpen(false)}
        >
          <form
            className="statement-create-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!busy) void create()
            }}
          >
            {createError && <ToastNotice variant="error">{createError}</ToastNotice>}
            <fieldset className="sales-fieldset" disabled={busy}>
              <label data-field-size="short">
                <span>{vi ? 'Từ ngày' : 'From'}</span>
                <LocalizedDateInput
                  id="statement-from"
                  required
                  dayFirst
                  max={to || today}
                  value={from}
                  onChange={setFrom}
                />
              </label>
              <label data-field-size="short">
                <span>{vi ? 'Đến ngày' : 'Through'}</span>
                <LocalizedDateInput
                  id="statement-to"
                  required
                  dayFirst
                  min={from}
                  max={today}
                  value={to}
                  onChange={setTo}
                />
              </label>
              <label data-field-size="short">
                <span>{vi ? 'Hạn trả phí' : 'Due'}</span>
                <LocalizedDateInput id="statement-due" required dayFirst min={to} value={due} onChange={setDue} />
              </label>
              <label data-field-size="standard">
                <span>{vi ? 'Tiền tệ' : 'Currency'}</span>
                <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  {['VND', 'USD', 'EUR'].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </fieldset>
            <footer className="sales-action-footer">
              <button type="submit" data-tone="primary" disabled={busy || !validPeriod}>
                <OverviewIcon name="check" size={17} />
                {busy ? (vi ? 'Đang lập…' : 'Creating…') : vi ? 'Lập bảng đối soát' : 'Create statement'}
              </button>
              <button type="button" disabled={busy} onClick={() => setCreateOpen(false)}>
                {vi ? 'Hủy' : 'Cancel'}
              </button>
            </footer>
          </form>
        </SalesActionDialog>
      )}

      <section className="sales-register commission-statement-register">
        <div className="sales-toolbar">
          {admin && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setCreateError('')
                setCreateOpen(true)
              }}
            >
              <OverviewIcon name="plus" size={16} />
              {vi ? 'Tạo' : 'Create'}
            </button>
          )}
          <button
            type="button"
            disabled={!chosen || loading || busy}
            onClick={() => {
              if (chosen) setSelectedId(chosen.id)
            }}
          >
            <OverviewIcon name="eye" size={16} />
            {vi ? 'Xem' : 'View'}
          </button>
          <button
            type="button"
            disabled={!chosen || loading || busy}
            onClick={() => {
              if (chosen) download(chosen)
            }}
          >
            <OverviewIcon name="down" size={16} />
            {vi ? 'Xuất CSV' : 'Export CSV'}
          </button>
          <button type="button" onClick={() => searchInput.current?.focus()}>
            <OverviewIcon name="search" size={16} />
            {vi ? 'Tìm' : 'Search'}
          </button>
          <ListCount total={rows.length} shown={filtered.length} />
          <button type="button" disabled={loading || busy} onClick={() => setRetry((value) => value + 1)}>
            <OverviewIcon name="refresh" size={16} />
            {vi ? 'Tải lại' : 'Reload'}
          </button>
        </div>
        <div
          className="sales-grid commission-statements-grid"
          role="region"
          aria-label={vi ? 'Danh sách đối soát' : 'Statements'}
          tabIndex={0}
          aria-busy={loading}
        >
          <table>
            <colgroup>
              <col style={{ width: 44 }} />
              <col style={{ width: 260 }} />
              <col style={{ width: 100 }} />
              <col style={{ width: 140 }} />
              <col style={{ width: 170 }} />
              <col style={{ width: 170 }} />
              <col style={{ width: 180 }} />
            </colgroup>
            <thead>
              <tr>
                <th>
                  <span className="sr-only">{vi ? 'Chọn dòng' : 'Select row'}</span>
                </th>
                <th>{vi ? 'Kỳ đối soát' : 'Statement period'}</th>
                <th>{vi ? 'Ngoại tệ' : 'Currency'}</th>
                <th>{vi ? 'Hạn trả' : 'Due date'}</th>
                <th className="sales-number">{vi ? 'Dư chốt kỳ' : 'Due at cutoff'}</th>
                <th className="sales-number">{vi ? 'Dư hiện tại' : 'Current balance'}</th>
                <th>{vi ? 'Trạng thái' : 'Status'}</th>
              </tr>
              <tr className="list-column-filters">
                <td>
                  <button
                    type="button"
                    className="list-clear-filters"
                    disabled={!hasFilters}
                    aria-label={vi ? 'Xóa bộ lọc' : 'Clear filters'}
                    onClick={() => {
                      setFilters({ period: '', currency: '', due: '', state: '' })
                      setPage(1)
                      setSelectedRow('')
                    }}
                  >
                    <OverviewIcon name="close" size={15} />
                  </button>
                </td>
                <td>
                  <input
                    ref={searchInput}
                    type="search"
                    maxLength={200}
                    aria-label={vi ? 'Lọc kỳ đối soát' : 'Filter period'}
                    value={filters.period}
                    onChange={(event) => changeFilter('period', event.target.value)}
                  />
                </td>
                <td>
                  <select
                    aria-label={vi ? 'Lọc ngoại tệ' : 'Filter currency'}
                    value={filters.currency}
                    onChange={(event) => changeFilter('currency', event.target.value)}
                  >
                    <option value="">{vi ? 'Tất cả' : 'All'}</option>
                    {[...new Set(rows.map((row) => row.currency))].sort().map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    type="search"
                    maxLength={30}
                    aria-label={vi ? 'Lọc hạn trả' : 'Filter due date'}
                    value={filters.due}
                    onChange={(event) => changeFilter('due', event.target.value)}
                  />
                </td>
                <td />
                <td />
                <td>
                  <select
                    aria-label={vi ? 'Lọc trạng thái' : 'Filter status'}
                    value={filters.state}
                    onChange={(event) => changeFilter('state', event.target.value)}
                  >
                    <option value="">{vi ? 'Tất cả' : 'All'}</option>
                    {['Settled', 'Overdue', 'NotDue'].map((value) => (
                      <option key={value} value={value}>
                        {stateLabel(value)}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} role="status">
                    {vi ? 'Đang tải đối soát…' : 'Loading statements…'}
                  </td>
                </tr>
              ) : (
                pageRows.map((s) => (
                  <tr
                    key={s.id}
                    className={s.id === selectedRow ? 'is-selected' : undefined}
                    onDoubleClick={() => {
                      if (!busy) setSelectedId(s.id)
                    }}
                  >
                    <td>
                      <input
                        type="radio"
                        name="commission-statement-row"
                        checked={selectedRow === s.id}
                        onChange={() => setSelectedRow(s.id)}
                        aria-label={`${vi ? 'Chọn kỳ' : 'Select period'} ${displayDate(s.periodFrom)} - ${displayDate(s.periodTo)} ${s.currency} ${s.id.slice(0, 8)}`}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="statement-open"
                        disabled={busy}
                        onClick={() => setSelectedId(s.id)}
                      >
                        {displayDate(s.periodFrom)} – {displayDate(s.periodTo)}
                      </button>
                    </td>
                    <td>{s.currency}</td>
                    <td>{displayDate(s.dueOn)}</td>
                    <td className="sales-number">{money(s.outstandingSnapshot, s.currency)}</td>
                    <td className="sales-number">{money(s.outstandingNow, s.currency)}</td>
                    <td>
                      {statementState(s) === 'Overdue' ? (
                        <span className="statement-overdue">{stateLabel('Overdue')}</span>
                      ) : (
                        stateLabel(statementState(s))
                      )}
                    </td>
                  </tr>
                ))
              )}
              {!loading && !pageRows.length && (
                <tr>
                  <td colSpan={7}>
                    {hasFilters
                      ? vi
                        ? 'Không có đối soát phù hợp.'
                        : 'No matching statements.'
                      : vi
                        ? 'Chưa có bảng đối soát.'
                        : 'No statements yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <footer className="sales-pagination">
          <span>
            {filtered.length} {vi ? 'bảng' : 'statements'} · {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={loading || currentPage <= 1}
            onClick={() => {
              setPage(currentPage - 1)
              setSelectedRow('')
            }}
          >
            {vi ? 'Trước' : 'Previous'}
          </button>
          <button
            type="button"
            disabled={loading || currentPage >= totalPages}
            onClick={() => {
              setPage(currentPage + 1)
              setSelectedRow('')
            }}
          >
            {vi ? 'Sau' : 'Next'}
          </button>
        </footer>
      </section>
      {selectedStatement && (
        <SalesActionDialog
          modal
          label={vi ? 'Chi tiết đối soát' : 'Statement details'}
          busy={busy}
          onClose={() => setSelectedId('')}
        >
          <div className="sales-page list-page statement-detail">
            <div className="statement-detail-overview">
              <h3>
                {displayDate(selectedStatement.periodFrom)} – {displayDate(selectedStatement.periodTo)} ·{' '}
                {selectedStatement.currency}
              </h3>
              <dl className="statement-detail-balances">
                <div>
                  <dt>{vi ? 'Dư chốt kỳ' : 'Due at cutoff'}</dt>
                  <dd>{money(selectedStatement.outstandingSnapshot, selectedStatement.currency)}</dd>
                </div>
                <div>
                  <dt>{vi ? 'Dư hiện tại' : 'Current balance'}</dt>
                  <dd>{money(selectedStatement.outstandingNow, selectedStatement.currency)}</dd>
                </div>
                <div>
                  <dt>{vi ? 'Hạn trả' : 'Due date'}</dt>
                  <dd>{displayDate(selectedStatement.dueOn)}</dd>
                </div>
              </dl>
            </div>
            {error && <ToastNotice variant="error">{error}</ToastNotice>}
            <section className="sales-register">
              <div className="sales-toolbar">
                <button type="button" onClick={() => download(selectedStatement)}>
                  <OverviewIcon name="down" size={16} />
                  {vi ? 'Xuất CSV' : 'Export CSV'}
                </button>
                {admin && selectedStatement.outstandingNow > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true)
                      void request(`${path}/${selectedStatement.id}/remind`, { method: 'POST', body: {} })
                        .then(() => setRetry((x) => x + 1))
                        .catch((e) => setError(salesError(e, vi)))
                        .finally(() => setBusy(false))
                    }}
                  >
                    <OverviewIcon name="bell" size={16} />
                    {vi ? 'Nhắc phí trên sàn' : 'Send in-app reminder'}
                  </button>
                )}
                <span className="list-record-count">
                  {selectedStatement.lines.length} {vi ? 'đơn hàng' : 'orders'}
                </span>
              </div>
              <div
                className="sales-grid statement-detail-grid"
                role="region"
                aria-label={vi ? 'Đơn hàng trong kỳ' : 'Statement orders'}
                tabIndex={0}
              >
                <FilterableTable vi={vi} searchableColumns={[0]}>
                  <thead>
                    <tr>
                      {[
                        vi ? 'Đơn' : 'Order',
                        vi ? 'Phí đầu kỳ' : 'Opening',
                        vi ? 'Phát sinh kỳ' : 'Period change',
                        vi ? 'Tổng phí' : 'Total fee',
                        vi ? 'Đã trả đến chốt kỳ' : 'Paid at cutoff',
                        vi ? 'Còn phải trả' : 'Due',
                      ].map((h, index) => (
                        <th className={index > 0 ? 'sales-number' : undefined} key={h}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {selectedStatement.lines.map((l) => (
                      <tr key={l.orderId}>
                        <td>
                          <Link to={admin ? `/admin/orders/${l.orderId}` : `/seller/sales/${l.orderId}?tab=commission`}>
                            {l.number}
                          </Link>
                        </td>
                        {[l.openingCharge, l.periodCharge, l.totalCharge, l.paidToDate, l.due].map((amount, index) => (
                          <td key={index} className="sales-number">
                            {money(amount, selectedStatement.currency)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </FilterableTable>
              </div>
            </section>
            {selectedStatement.remindedAt && (
              <p className="statement-reminder-note">
                {vi ? 'Đã nhắc gần nhất:' : 'Last reminder:'}{' '}
                {new Date(selectedStatement.remindedAt).toLocaleString(vi ? 'vi' : 'en')} ·{' '}
                {vi ? 'Tối đa một lần / 24 giờ / bảng.' : 'At most once per statement per 24 hours.'}
              </p>
            )}
          </div>
        </SalesActionDialog>
      )}
    </section>
  )
}
