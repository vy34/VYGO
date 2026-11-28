import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { tradeApi, tradeError } from '../api/tradeApi'
import type { RfqPage } from '../api/tradeApi'

export default function QuotationRfqInput({
  vi,
  value,
  disabled,
  onSelect,
}: {
  vi: boolean
  value: string
  disabled: boolean
  onSelect: (id: string) => void
}) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<RfqPage | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    setError('')
    const timer = setTimeout(() => {
      void tradeApi
        .list(page, controller.signal, { kind: 'Quotation', search })
        .then((result) => {
          if (!controller.signal.aborted) setData(result)
        })
        .catch((reason) => {
          if (!controller.signal.aborted) setError(tradeError(reason, vi))
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [page, search, retry, vi])
  const choices = data?.items.filter((rfq) => !rfq.isBuyer && rfq.allowedActions?.includes('CreateQuotation')) ?? []
  return (
    <div className="quotation-rfq-picker">
      <label data-field-size="standard">
        <span>{vi ? 'Tìm RFQ' : 'Search RFQs'}</span>
        <input
          type="search"
          value={search}
          disabled={disabled}
          placeholder={vi ? 'Số phiếu, khách hàng, nội dung' : 'Number, customer, subject'}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(1)
          }}
        />
      </label>
      <label data-field-size="standard">
        <span>{vi ? 'RFQ nguồn' : 'Source RFQ'}</span>
        <select
          value={value}
          disabled={disabled || !data}
          onChange={(event) => {
            if (event.target.value) onSelect(event.target.value)
          }}
          aria-required="true"
        >
          <option value="">
            {!data ? (vi ? 'Đang tải…' : 'Loading…') : vi ? 'Chọn RFQ để lập báo giá' : 'Choose an RFQ to quote'}
          </option>
          {value && !choices.some((rfq) => rfq.id === value) && (
            <option value={value}>{vi ? 'RFQ đã chọn' : 'Selected RFQ'}</option>
          )}
          {choices.map((rfq) => (
            <option value={rfq.id} key={rfq.id}>
              {rfq.number || rfq.id} · {rfq.buyerName} · {rfq.subject}
            </option>
          ))}
        </select>
      </label>
      {data && (
        <div className="quotation-rfq-pagination">
          <span>
            {!choices.length
              ? vi
                ? 'Không có RFQ có thể lập báo giá trên trang này.'
                : 'No eligible RFQs on this page.'
              : ''}{' '}
            {page} / {Math.max(1, data.totalPages)}
          </span>
          <button type="button" disabled={disabled || page <= 1} onClick={() => setPage((current) => current - 1)}>
            {vi ? 'Trước' : 'Previous'}
          </button>
          <button
            type="button"
            disabled={disabled || page >= data.totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            {vi ? 'Sau' : 'Next'}
          </button>
        </div>
      )}
      {error && (
        <ToastNotice variant="error">
          {error}
          <button type="button" disabled={disabled} onClick={() => setRetry((current) => current + 1)}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </ToastNotice>
      )}
    </div>
  )
}
