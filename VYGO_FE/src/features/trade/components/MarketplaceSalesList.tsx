import '../styles/payment-schedule.css'
import '../styles/order-guidance.css'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import ListCount from '../../../shared/components/tables/ListCount'
import { openSalesPrintWindow, printSales } from '../printing/printSales'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import OrderSourceDialog from './OrderSourceDialog'
import MarketplaceSalesRow from './MarketplaceSalesRow'
import MarketplaceSalesSearchDialog, { type SalesSearchDraft } from './MarketplaceSalesSearchDialog'
import { salesError } from '../model/salesLabels'
import {
  salesListStates,
  salesListStatus,
  type SalesListDates,
  type SalesListPage,
  type SalesListStatusInput,
} from '../model/marketplaceSalesList'
import { salesApi, type SalesColumnFilters } from '../api/salesApi'
import type { SalesKind } from '../api/salesTypes'
import '../styles/marketplace-sales-list.css'

export default function MarketplaceSalesList({
  purchaseItem,
  onClearPurchase,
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
  purchaseItem?: string
  onClearPurchase: () => void
  work: string
  onWork: (work: string) => void
  columns: SalesColumnFilters
  onColumns: (value: SalesColumnFilters) => void
  data: SalesListPage | null
  kind: SalesKind
  seller: boolean
  vi: boolean
  base: string
  query: string
  state: string
  page: number
  dates: SalesListDates
  error: boolean
  onQuery: (value: string) => void
  onState: (value: string) => void
  onPage: (value: number) => void
  onDates: (value: SalesListDates) => void
  onRefresh: () => void
}) {
  const navigate = useNavigate()
  const searchDialog = useRef<HTMLDialogElement>(null)
  const [selected, setSelected] = useState('')
  const [draft, setDraft] = useState<SalesSearchDraft>({ query, state, work, ...dates })
  const [printError, setPrintError] = useState('')
  const [printing, setPrinting] = useState(false)
  const [addingKind, setAddingKind] = useState<'Order' | 'Contract' | null>(null)
  const chosen = data?.items.find((doc) => doc.id === selected)
  const quote = kind === 'Quotation'
  const contract = kind === 'Contract'
  const filtered = !!(
    purchaseItem ||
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
  const states = salesListStates(kind)
  const status = (doc: SalesListStatusInput) => salesListStatus(doc, vi, quote)
  function clear() {
    onClearPurchase()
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
      {purchaseItem && (
        <p>
          {vi ? 'Mặt hàng' : 'Item'} · <strong>{purchaseItem}</strong>
        </p>
      )}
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
      <MarketplaceSalesSearchDialog
        dialogRef={searchDialog}
        draft={draft}
        setDraft={setDraft}
        kind={kind}
        seller={seller}
        vi={vi}
        states={states}
        statusLabel={(value) => status({ state: value })}
        onSubmit={() => {
          onQuery(draft.query)
          onState(draft.state)
          onWork(kind === 'Order' ? draft.work : '')
          onDates({ from: draft.from, to: draft.to })
          onPage(1)
        }}
      />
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
            {data?.items.map((doc) => (
              <MarketplaceSalesRow
                key={doc.id}
                doc={doc}
                selected={selected === doc.id}
                quote={quote}
                contract={contract}
                base={base}
                vi={vi}
                locale={locale}
                money={money}
                statusLabel={status}
                onSelect={() => setSelected(doc.id)}
                onOpen={() => {
                  void navigate(`${base}/${doc.id}`)
                }}
              />
            ))}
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
