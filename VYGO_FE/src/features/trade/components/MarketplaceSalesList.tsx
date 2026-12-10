import '../styles/payment-schedule.css'
import '../styles/order-guidance.css'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import ListCount from '../../../shared/components/tables/ListCount'
import { openSalesPrintWindow, printSales } from '../printing/printSales'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import OrderSourceDialog from './OrderSourceDialog'
import OrderListDeliveryDeadline from './OrderListDeliveryDeadline'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { salesError, stateLabel } from '../model/salesLabels'
import { quotationExpired } from '../model/quotationValidity'
import { contractExpired } from '../model/contractValidity'
import { orderStatusLabel } from '../model/orderStatus'
import {
  salesApi,
  type SalesColumnFilters,
  type SalesDoc,
  type SalesKind,
  type SalesRegisterRow,
} from '../api/salesApi'
import '../styles/marketplace-sales-list.css'

type Dates = { from: string; to: string }
type Page = { items: SalesRegisterRow[]; totalCount: number; totalPages: number }
type DueState = 'overdue' | 'today' | 'soon'

const DUE_SOON_DAYS = 3

// Days from today (local time) until the next payment is due; negative when past.
function daysUntil(dueOn: string) {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.round((new Date(`${dueOn}T00:00:00`).getTime() - today) / 86_400_000)
}

function dueReminder(doc: SalesRegisterRow): { state: DueState; days: number } | null {
  const schedule = doc.kind === 'Order' ? doc.paymentSchedule : undefined
  if (!schedule) return null
  if (schedule.overdue > 0) return { state: 'overdue', days: schedule.nextDueOn ? daysUntil(schedule.nextDueOn) : 0 }
  if (!schedule.nextDueOn) return null
  const days = daysUntil(schedule.nextDueOn)
  if (days < 0) return { state: 'overdue', days }
  if (days === 0) return { state: 'today', days }
  return days <= DUE_SOON_DAYS ? { state: 'soon', days } : null
}

export default function MarketplaceSalesList({
  work,
  onWork,
  columns,
  onColumns,
  data,
  kind,
  seller,
  vi,
  base,
  query,
  state,
  page,
  dates,
  error,
  onQuery,
  onState,
  onPage,
  onDates,
  onRefresh,
}: {
  work: string
  onWork: (work: string) => void
  columns: SalesColumnFilters
  onColumns: (value: SalesColumnFilters) => void
  data: Page | null
  kind: SalesKind
  seller: boolean
  vi: boolean
  base: string
  query: string
  state: string
  page: number
  dates: Dates
  error: boolean
  onQuery: (value: string) => void
  onState: (value: string) => void
  onPage: (value: number) => void
  onDates: (value: Dates) => void
  onRefresh: () => void
}) {
  const navigate = useNavigate()
  const searchDialog = useRef<HTMLDialogElement>(null)
  const [selected, setSelected] = useState('')
  const [draft, setDraft] = useState({ query, state, work, ...dates })
  const [printError, setPrintError] = useState('')
  const [printing, setPrinting] = useState(false)
  const [addingKind, setAddingKind] = useState<'Order' | 'Contract' | null>(null)
  const chosen = data?.items.find((doc) => doc.id === selected)
  const quote = kind === 'Quotation'
  const contract = kind === 'Contract'
  const filtered = !!(
    work ||
    query ||
    state ||
    dates.from ||
    dates.to ||
    Object.values(columns).some((value) => value.trim())
  )
  const locale = vi ? 'vi-VN' : 'en-GB'
  const money = (value: number, currency: string) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value)
  const states = quote
    ? ['Draft', 'Published', 'Accepted', 'Declined', 'Closed', 'Superseded', 'Cancelled']
    : contract
      ? ['Draft', 'ChangesRequested', 'Approved', 'Accepted', 'Closed', 'Cancelled', 'Declined']
      : ['Draft', 'AwaitingSeller', 'ChangesRequested', 'Approved', 'Accepted', 'Closed', 'Cancelled', 'Declined']
  const status = (
    doc: Pick<SalesDoc, 'state' | 'completedAt'> &
      Partial<
        Pick<
          SalesDoc,
          'kind' | 'workflowStatus' | 'validUntil' | 'effectiveUntil' | 'currency' | 'commissionOutstanding' | 'isBuyer'
        >
      >,
  ) => {
    if (quotationExpired(doc) || contractExpired(doc)) return vi ? 'Hết hiệu lực' : 'Expired'
    const progress = doc.kind && orderStatusLabel({ ...doc, kind: doc.kind }, vi)
    if (progress) return progress
    if (doc.completedAt) return vi ? 'Đã hoàn thành giao dịch' : 'Trade completed'
    if (doc.state === 'Draft') return vi ? 'Bản nháp' : 'Draft'
    if (doc.state === 'Approved') return vi ? 'Chờ đối tác xác nhận' : 'Awaiting counterparty'
    if (doc.state === 'AwaitingSeller') return vi ? 'Chờ người bán xác nhận' : 'Awaiting seller'
    if (doc.state === 'Accepted')
      return vi ? (quote ? 'Đã chấp nhận báo giá' : 'Đang thực hiện') : quote ? 'Quote accepted' : 'In progress'
    return stateLabel(doc.state, vi)
  }
  function clear() {
    onWork('')
    onColumns({ number: '', partner: '', destination: '' })
    onQuery('')
    setSelected('')
    onState('')
    onDates({ from: '', to: '' })
    onPage(1)
  }
  async function printSelected() {
    if (!chosen || printing) return
    setPrintError('')
    const win = openSalesPrintWindow()
    if (!win) {
      setPrintError(vi ? 'Cho phép mở cửa sổ để in.' : 'Allow popups to print.')
      return
    }
    setPrinting(true)
    try {
      const doc = await salesApi.get(chosen.id)
      if (!win.closed) printSales(doc, vi, win)
    } catch (error) {
      win.close()
      setPrintError(salesError(error, vi))
    } finally {
      setPrinting(false)
    }
  }
  function columnInput(key: keyof SalesColumnFilters, label: string) {
    return (
      <input
        type="search"
        maxLength={200}
        aria-label={label}
        value={columns[key]}
        onChange={(event) => {
          onColumns({ ...columns, [key]: event.target.value })
          setSelected('')
        }}
      />
    )
  }
  return (
    <section
      className="sales-register marketplace-sales-list"
      aria-label={
        quote
          ? vi
            ? 'Báo giá của tôi'
            : 'My quotations'
          : contract
            ? vi
              ? 'Hợp đồng của tôi'
              : 'My contracts'
            : vi
              ? 'Đơn hàng của tôi'
              : 'My orders'
      }
    >
      <div className="sales-toolbar">
        {(kind === 'Order' || (contract && seller)) && (
          <button type="button" onClick={() => setAddingKind(contract ? 'Contract' : 'Order')} aria-haspopup="dialog">
            <OverviewIcon name="plus" size={16} />
            {vi ? 'Thêm' : 'New'}
          </button>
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
        <button
          type="button"
          disabled={!chosen?.canEdit}
          onClick={() => {
            if (chosen) void navigate(`${base}/${chosen.id}?edit=1`)
          }}
        >
          <OverviewIcon name="edit" size={16} />
          {vi ? 'Sửa' : 'Edit'}
        </button>
        <button
          type="button"
          disabled={!chosen || printing}
          onClick={() => {
            void printSelected()
          }}
        >
          <OverviewIcon name="print" size={16} />
          {vi ? 'In' : 'Print'}
        </button>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            setDraft({ query, state, work, ...dates })
            searchDialog.current?.showModal()
          }}
        >
          <OverviewIcon name="search" size={16} />
          {vi ? 'Tìm' : 'Search'}
        </button>
        <ListCount total={data?.totalCount} shown={data?.items.length} />
        <button type="button" onClick={onRefresh}>
          <OverviewIcon name="refresh" size={16} />
          {vi ? 'Tải lại' : 'Reload'}
        </button>
        {chosen?.kind === 'Order' && chosen.state !== 'Cancelled' && (
          <div
            className="marketplace-selected-actions"
            role="group"
            aria-label={`${vi ? 'Thao tác đơn' : 'Actions for'} ${chosen.number}`}
          >
            <button
              type="button"
              data-tone="primary"
              onClick={() => {
                void navigate(`${base}/${chosen.id}`)
              }}
            >
              {vi ? 'Xử lý đơn hàng' : 'Process order'}
            </button>
          </div>
        )}
      </div>
      {printError && <ToastNotice variant="error">{printError}</ToastNotice>}
      {addingKind && (
        <OrderSourceDialog
          key={addingKind}
          vi={vi}
          seller={seller}
          targetKind={addingKind}
          onClose={() => setAddingKind(null)}
          onSelect={(sourceId) => {
            setAddingKind(null)
            void navigate(`${base}?source=${encodeURIComponent(sourceId)}&kind=${addingKind}`)
          }}
        />
      )}
      <dialog
        ref={searchDialog}
        className="list-search-dialog"
        aria-labelledby="marketplace-search-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) searchDialog.current?.close()
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            onQuery(draft.query)
            onState(draft.state)
            onWork(kind === 'Order' ? draft.work : '')
            onDates({ from: draft.from, to: draft.to })
            onPage(1)
            searchDialog.current?.close()
          }}
        >
          <header>
            <OverviewIcon name="search" size={22} />
            <h2 id="marketplace-search-title">{vi ? 'Tìm giao dịch' : 'Search transactions'}</h2>
          </header>
          <div className="list-search-fields">
            {!contract && (
              <>
                <label data-field-size="short">
                  <span>{vi ? 'Hiệu lực từ ngày' : 'Expiry from'}</span>
                  <LocalizedDateInput
                    id="marketplace-expiry-from"
                    dayFirst
                    value={draft.from}
                    max={draft.to || undefined}
                    onChange={(from) => setDraft((value) => ({ ...value, from }))}
                  />
                </label>
                <label data-field-size="short">
                  <span>{vi ? 'Hiệu lực đến ngày' : 'Expiry through'}</span>
                  <LocalizedDateInput
                    id="marketplace-expiry-to"
                    dayFirst
                    value={draft.to}
                    min={draft.from || undefined}
                    onChange={(to) => setDraft((value) => ({ ...value, to }))}
                  />
                </label>
              </>
            )}
            {kind === 'Order' && (
              <label data-field-size="standard">
                <span>{vi ? 'Công việc cần xử lý' : 'Work to handle'}</span>
                <select
                  value={draft.work}
                  onChange={(event) => setDraft((value) => ({ ...value, work: event.target.value }))}
                >
                  {[
                    ['', vi ? 'Tất cả' : 'All'],
                    ['Mine', vi ? 'Cần tôi xử lý' : 'My work'],
                    ['Waiting', vi ? 'Chờ đối tác' : 'Waiting'],
                    ['DueSoon', vi ? 'Sắp / Đến hạn' : 'Due soon'],
                    ['Overdue', vi ? 'Quá hạn' : 'Overdue'],
                    ['Issues', vi ? 'Có vấn đề' : 'Issues'],
                    ...(seller
                      ? [
                          [
                            'Commission',
                            vi ? 'Đã hoàn thành · Chờ tất toán hoa hồng' : 'Trade completed · Commission unsettled',
                          ],
                        ]
                      : []),
                  ].map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label data-field-size="text">
              <span>{vi ? 'Mã giao dịch / Đối tác' : 'Reference / Partner'}</span>
              <input
                type="search"
                maxLength={200}
                value={draft.query}
                onChange={(event) => setDraft((value) => ({ ...value, query: event.target.value }))}
              />
            </label>
            <label data-field-size="standard">
              <span>{vi ? 'Trạng thái' : 'Status'}</span>
              <select
                value={draft.state}
                onChange={(event) => setDraft((value) => ({ ...value, state: event.target.value }))}
              >
                <option value="">{vi ? 'Tất cả' : 'All'}</option>
                {states.map((value) => (
                  <option key={value} value={value}>
                    {status({ state: value })}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <footer>
            <button type="button" onClick={() => setDraft({ query: '', state: '', work: '', from: '', to: '' })}>
              {vi ? 'Xóa điều kiện' : 'Clear conditions'}
            </button>
            <button type="submit" data-tone="primary">
              {vi ? 'Tìm' : 'Search'}
            </button>
            <button type="button" onClick={() => searchDialog.current?.close()}>
              {vi ? 'Hủy' : 'Cancel'}
            </button>
          </footer>
        </form>
      </dialog>
      <div
        className="sales-grid marketplace-sales-table-scroll"
        role="region"
        tabIndex={0}
        aria-label={vi ? 'Bảng giao dịch' : 'Transactions table'}
      >
        <table className="marketplace-sales-table" data-kind={kind}>
          <colgroup>
            <col className="marketplace-col-select" />
            <col className="marketplace-col-date" />
            <col className="marketplace-col-reference" />
            <col className="marketplace-col-partner" />
            <col className="marketplace-col-destination" />
            <col className="marketplace-col-amount" />
            {contract && <col className="marketplace-col-effective-until" />}
            <col className="marketplace-col-status" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" aria-label={vi ? 'Chọn giao dịch' : 'Select transaction'} />
              <th data-card="hide" scope="col">
                {vi ? 'Ngày' : 'Date'}
              </th>
              <th scope="col">
                {quote
                  ? vi
                    ? 'Mã báo giá'
                    : 'Quote reference'
                  : contract
                    ? vi
                      ? 'Số hợp đồng'
                      : 'Contract number'
                    : vi
                      ? 'Mã đơn hàng'
                      : 'Order reference'}
              </th>
              <th scope="col">{seller ? (vi ? 'Người mua' : 'Buyer') : vi ? 'Nhà cung cấp' : 'Supplier'}</th>
              <th data-card="hide" scope="col">
                {vi ? 'Nơi giao hàng' : 'Delivery destination'}
              </th>
              <th scope="col" className="marketplace-table-number">
                {vi ? 'Giá trị' : 'Amount'}
              </th>
              {contract && (
                <th data-card="hide" scope="col">
                  {vi ? 'Hiệu lực đến ngày' : 'Effective until'}
                </th>
              )}
              <th scope="col">{vi ? 'Trạng thái' : 'Status'}</th>
            </tr>
            <tr className="list-column-filters">
              <td>
                {seller && !filtered ? (
                  <span aria-hidden="true">*</span>
                ) : (
                  <button
                    type="button"
                    className="list-clear-filters"
                    disabled={!filtered}
                    aria-label={vi ? 'Xóa bộ lọc' : 'Clear filters'}
                    onClick={clear}
                  >
                    <OverviewIcon name="close" size={15} />
                  </button>
                )}
              </td>
              <td />
              <td>{columnInput('number', vi ? 'Tìm mã chứng từ' : 'Search document number')}</td>
              <td>
                {columnInput(
                  'partner',
                  vi ? (seller ? 'Tìm người mua' : 'Tìm nhà cung cấp') : seller ? 'Search buyer' : 'Search supplier',
                )}
              </td>
              <td>{columnInput('destination', vi ? 'Tìm nơi giao hàng' : 'Search delivery destination')}</td>
              <td />
              {contract && <td />}
              <td>
                <select
                  aria-label={vi ? 'Lọc trạng thái' : 'Filter by status'}
                  value={state}
                  onChange={(event) => onState(event.target.value)}
                >
                  <option value="">{vi ? 'Tất cả' : 'All'}</option>
                  {states.map((value) => (
                    <option key={value} value={value}>
                      {status({ state: value })}
                    </option>
                  ))}
                </select>
              </td>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((doc) => {
              const reminder = dueReminder(doc)
              return (
                <tr
                  key={doc.id}
                  data-due={reminder?.state}
                  className={selected === doc.id ? 'is-selected' : undefined}
                  onDoubleClick={() => {
                    void navigate(`${base}/${doc.id}`)
                  }}
                >
                  <td>
                    <input
                      type="radio"
                      name="marketplace-transaction"
                      checked={selected === doc.id}
                      onChange={() => setSelected(doc.id)}
                      aria-label={`${vi ? 'Chọn' : 'Select'} ${doc.number}`}
                    />
                  </td>
                  <td>
                    <time dateTime={doc.createdAt}>{new Date(doc.createdAt).toLocaleDateString(locale)}</time>
                  </td>
                  <td>
                    <Link className="marketplace-table-reference" to={`${base}/${doc.id}`}>
                      {doc.number}
                    </Link>
                    {quote && doc.validUntil && (
                      <small>
                        {vi ? 'Hiệu lực đến' : 'Valid until'} {new Date(doc.validUntil).toLocaleDateString(locale)}
                      </small>
                    )}
                    {contract && doc.effectiveFrom && (
                      <small>
                        {vi ? 'Hiệu lực từ' : 'Effective from'}{' '}
                        {new Date(`${doc.effectiveFrom}T00:00:00`).toLocaleDateString(locale)}
                      </small>
                    )}
                  </td>
                  <td className="marketplace-table-partner">{doc.isBuyer ? doc.sellerName : doc.buyerName}</td>
                  <td>{doc.destination}</td>
                  <td className="marketplace-table-number">
                    <strong>{money(doc.total, doc.currency)}</strong>
                    {reminder && (
                      <span className="payment-due-badge" data-tone={reminder.state}>
                        <OverviewIcon name="bell" size={13} />
                        {reminder.state === 'today'
                          ? vi
                            ? 'Đến hạn hôm nay'
                            : 'Due today'
                          : reminder.state === 'overdue'
                            ? `${vi ? 'Quá hạn' : 'Overdue'}${
                                doc.paymentSchedule?.overdue
                                  ? `: ${money(doc.paymentSchedule.overdue, doc.currency)}`
                                  : ''
                              }`
                            : vi
                              ? `Còn ${reminder.days} ngày`
                              : `${reminder.days} day(s) left`}
                      </span>
                    )}
                    {doc.kind === 'Order' && doc.paymentSchedule && !reminder && (
                      <small className="marketplace-payment-deadline" data-overdue={doc.paymentSchedule.overdue > 0}>
                        {doc.paymentSchedule.overdue > 0
                          ? `${vi ? 'Quá hạn' : 'Overdue'}: ${money(doc.paymentSchedule.overdue, doc.currency)}`
                          : doc.paymentSchedule.nextDueOn
                            ? `${vi ? 'Hạn tiếp' : 'Next due'}: ${new Date(`${doc.paymentSchedule.nextDueOn}T00:00:00`).toLocaleDateString(locale)}`
                            : !doc.paymentSchedule.hasTerms
                              ? vi
                                ? 'Chưa xác định hạn'
                                : 'Due date not agreed'
                              : ''}
                      </small>
                    )}
                  </td>
                  {contract && (
                    <td>
                      {doc.effectiveUntil ? (
                        <time dateTime={doc.effectiveUntil}>
                          {new Date(`${doc.effectiveUntil}T00:00:00`).toLocaleDateString(locale)}
                        </time>
                      ) : (
                        '—'
                      )}
                    </td>
                  )}
                  <td>
                    <span
                      className="marketplace-sales-status"
                      data-state={
                        quotationExpired(doc) || contractExpired(doc)
                          ? 'Expired'
                          : doc.isBuyer && doc.completedAt
                            ? 'TransactionCompleted'
                            : doc.workflowStatus || doc.state
                      }
                    >
                      {status(doc)}
                      {doc.workflowStatus !== 'OnHold' && doc.onHold && ` · ${vi ? 'Đang tạm dừng' : 'On hold'}`}
                    </span>
                    {doc.kind === 'Order' && doc.deliveryTiming && (
                      <OrderListDeliveryDeadline
                        timing={doc.deliveryTiming}
                        workflowStatus={doc.workflowStatus}
                        awaitingAgreement={['AwaitingSeller', 'Approved', 'ChangesRequested'].includes(doc.state)}
                        amendmentPath={
                          !doc.onHold && doc.workflowStatus !== 'OnHold'
                            ? `${base}/${doc.id}?tab=${doc.state === 'Accepted' ? 'process' : 'flow'}`
                            : undefined
                        }
                        vi={vi}
                      />
                    )}
                  </td>
                </tr>
              )
            })}
            {!data && !error && (
              <tr>
                <td colSpan={contract ? 8 : 7} role="status">
                  {vi ? 'Đang tải giao dịch…' : 'Loading transactions…'}
                </td>
              </tr>
            )}
            {data && !data.items.length && (
              <tr>
                <td colSpan={contract ? 8 : 7}>
                  {filtered
                    ? vi
                      ? 'Không có giao dịch phù hợp.'
                      : 'No matching transactions.'
                    : vi
                      ? 'Chưa có giao dịch.'
                      : 'No transactions yet'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <footer className="sales-pagination">
        <span>
          {data?.totalCount ?? 0}{' '}
          {quote
            ? vi
              ? 'báo giá'
              : 'quotations'
            : contract
              ? vi
                ? 'hợp đồng'
                : 'contracts'
              : vi
                ? 'đơn hàng'
                : 'orders'}{' '}
          · {page} / {Math.max(1, data?.totalPages ?? 0)}
        </span>
        <button type="button" disabled={!data || page <= 1} onClick={() => onPage(page - 1)}>
          {vi ? 'Trước' : 'Previous'}
        </button>
        <button type="button" disabled={!data || page >= data.totalPages} onClick={() => onPage(page + 1)}>
          {vi ? 'Sau' : 'Next'}
        </button>
      </footer>
    </section>
  )
}
