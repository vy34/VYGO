import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import RfqFormDialog from './RfqFormDialog'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { salesApi } from '../api/salesApi'
import { salesError } from '../model/salesLabels'
import { ApiError } from '../../../shared/api/client'
import type { SalesDoc } from '../api/salesTypes'
import { orderSourceEffective } from '../model/orderSourceValidity'
import '../styles/order-source-dialog.css'

export default function OrderSourceDialog({
  vi,
  seller,
  targetKind = 'Order',
  onClose,
  onSelect,
}: {
  vi: boolean
  seller: boolean
  targetKind?: 'Order' | 'Contract'
  onClose: () => void
  onSelect: (id: string) => void
}) {
  const [kind, setKind] = useState<'Quotation' | 'Contract' | null>(targetKind === 'Contract' ? 'Quotation' : null)
  const [search, setSearch] = useState('')
  const [columns, setColumns] = useState({ number: '', partner: '' })
  const [page, setPage] = useState(1)
  const [data, setData] = useState<{ items: SalesDoc[]; totalPages: number } | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!kind) return
    const controller = new AbortController()
    setError('')
    setLoading(true)
    const timer = setTimeout(() => {
      void salesApi
        .list(
          kind,
          targetKind === 'Contract' ? 'Accepted' : '',
          search,
          page,
          controller.signal,
          undefined,
          { effectiveOnly: true },
          columns,
        )
        .then(async (value) => {
          if (targetKind === 'Contract') {
            const available = await Promise.all(
              value.items.map(async (doc) => {
                if (
                  !doc.allowedActions.includes('Create:Contract') ||
                  !orderSourceEffective(doc) ||
                  doc.holds.some((hold) => hold.active)
                )
                  return false
                try {
                  const lines = await salesApi.sourceLines(doc.id, 'Contract', controller.signal)
                  return lines.some((line) => line.available > 0)
                } catch (reason) {
                  if (reason instanceof ApiError && reason.code === 'SOURCE_UNAVAILABLE') return false
                  throw reason
                }
              }),
            )
            value = { ...value, items: value.items.filter((_, index) => available[index]) }
          }
          if (!controller.signal.aborted) setData(value)
        })
        .catch((reason) => {
          if (!controller.signal.aborted) setError(salesError(reason, vi))
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [kind, targetKind, search, columns, page, retry, vi])
  const choices =
    data?.items.filter(
      (doc) =>
        doc.allowedActions.includes(`Create:${targetKind}`) &&
        (targetKind !== 'Contract' || doc.kind === 'Quotation') &&
        orderSourceEffective(doc) &&
        !doc.holds.some((hold) => hold.active) &&
        (doc.kind !== 'Contract' || doc.lines.some((line) => line.quantity > line.reserved)),
    ) ?? []
  const money = (doc: SalesDoc) =>
    new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: doc.currency }).format(doc.total)
  function select(doc: SalesDoc) {
    if (!orderSourceEffective(doc)) {
      setRetry((value) => value + 1)
      return
    }
    onSelect(doc.id)
  }
  function chooseKind(value: 'Quotation' | 'Contract') {
    if (kind === value) return
    setKind(value)
    setSearch('')
    setColumns({ number: '', partner: '' })
    setPage(1)
    setData(null)
    setError('')
  }
  function columnInput(key: keyof typeof columns, label: string) {
    return (
      <input
        type="search"
        maxLength={200}
        value={columns[key]}
        aria-label={label}
        onChange={(event) => {
          setColumns((current) => ({ ...current, [key]: event.target.value }))
          setPage(1)
        }}
      />
    )
  }
  return (
    <RfqFormDialog
      title={targetKind === 'Contract' ? (vi ? 'Thêm hợp đồng' : 'New contract') : vi ? 'Thêm đơn hàng' : 'New order'}
      onClose={onClose}
      className="order-source-dialog"
    >
      <section className="order-source-content">
        <h3>{vi ? 'Lấy dữ liệu từ' : 'Use data from'}</h3>
        <div
          className="order-source-kinds"
          role="group"
          aria-label={vi ? 'Loại chứng từ nguồn' : 'Source document type'}
        >
          <button type="button" aria-pressed={kind === 'Quotation'} onClick={() => chooseKind('Quotation')}>
            <OverviewIcon name="document" size={20} />
            {vi ? 'Báo giá' : 'Quotation'}
          </button>
          {targetKind === 'Order' && (
            <button type="button" aria-pressed={kind === 'Contract'} onClick={() => chooseKind('Contract')}>
              <OverviewIcon name="document" size={20} />
              {vi ? 'Hợp đồng' : 'Contract'}
            </button>
          )}
        </div>
        {kind && (
          <>
            <label className="order-source-search" data-field-size="standard">
              <span>{vi ? 'Tìm chứng từ' : 'Search documents'}</span>
              <input
                type="search"
                value={search}
                maxLength={200}
                placeholder={vi ? 'Số chứng từ hoặc đối tác' : 'Document number or partner'}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(1)
                }}
              />
            </label>
            {error ? (
              <ToastNotice variant="error">
                {error}
                <button type="button" onClick={() => setRetry((value) => value + 1)}>
                  {vi ? 'Thử lại' : 'Retry'}
                </button>
              </ToastNotice>
            ) : !data ? (
              <p role="status">{vi ? 'Đang tải chứng từ…' : 'Loading documents…'}</p>
            ) : (
              <div className="order-source-table" aria-busy={loading}>
                <table
                  className="column-search-table"
                  aria-label={vi ? 'Chọn chứng từ nguồn' : 'Choose a source document'}
                >
                  <thead>
                    <tr>
                      <th scope="col">
                        {kind === 'Quotation'
                          ? vi
                            ? 'Số báo giá'
                            : 'Quotation number'
                          : vi
                            ? 'Số hợp đồng'
                            : 'Contract number'}
                      </th>
                      <th scope="col">{seller ? (vi ? 'Bên mua' : 'Buyer') : vi ? 'Nhà cung cấp' : 'Supplier'}</th>
                      <th scope="col">{vi ? 'Giá trị' : 'Amount'}</th>
                      <th scope="col" />
                    </tr>
                    <tr className="table-column-filters">
                      <td>{columnInput('number', vi ? 'Tìm số chứng từ' : 'Search document number')}</td>
                      <td>{columnInput('partner', vi ? 'Tìm đối tác' : 'Search partner')}</td>
                      <td />
                      <td>
                        <button
                          type="button"
                          aria-label={vi ? 'Xóa bộ lọc' : 'Clear filters'}
                          onClick={() => {
                            setColumns({ number: '', partner: '' })
                            setSearch('')
                            setPage(1)
                          }}
                        >
                          <OverviewIcon name="close" size={15} />
                        </button>
                      </td>
                    </tr>
                  </thead>
                  <tbody>
                    {choices.map((doc) => (
                      <tr key={doc.id}>
                        <td>{doc.number}</td>
                        <td>{seller ? doc.buyerName : doc.sellerName}</td>
                        <td className="sales-number">{money(doc)}</td>
                        <td>
                          <button
                            type="button"
                            disabled={loading}
                            aria-label={`${vi ? 'Chọn' : 'Select'} ${doc.number}`}
                            onClick={() => select(doc)}
                          >
                            {vi ? 'Chọn' : 'Select'}
                            <OverviewIcon name="arrow" size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!choices.length && (
                      <tr>
                        <td colSpan={4} role="status">
                          {targetKind === 'Contract'
                            ? vi
                              ? 'Không có báo giá còn hiệu lực có thể lập hợp đồng trên trang này.'
                              : 'No valid quotations eligible for a contract on this page.'
                            : vi
                              ? 'Không có chứng từ có thể lập đơn trên trang này.'
                              : 'No eligible documents on this page.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
            {data && (
              <div className="sales-pagination">
                <span>
                  {page} / {Math.max(1, data.totalPages)}
                </span>
                <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
                  {vi ? 'Trước' : 'Previous'}
                </button>
                <button type="button" disabled={page >= data.totalPages} onClick={() => setPage((value) => value + 1)}>
                  {vi ? 'Sau' : 'Next'}
                </button>
              </div>
            )}
          </>
        )}
      </section>
      <footer className="order-source-footer">
        <button type="button" onClick={onClose}>
          {vi ? 'Hủy' : 'Cancel'}
        </button>
      </footer>
    </RfqFormDialog>
  )
}
