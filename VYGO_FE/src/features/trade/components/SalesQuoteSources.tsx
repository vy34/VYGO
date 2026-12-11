import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { salesApi } from '../api/salesApi'
import { salesError } from '../model/salesLabels'
import type { SalesDoc } from '../api/salesTypes'

export function SalesQuoteSources({
  primaryId,
  selected,
  onChange,
  vi,
}: {
  primaryId: string
  selected: string[]
  onChange: (quote: SalesDoc, include: boolean) => void
  vi: boolean
}) {
  const [quotes, setQuotes] = useState<SalesDoc[]>([])
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const selectedKey = selected.join(',')
  useEffect(() => {
    const c = new AbortController()
    void Promise.all([
      salesApi.compatibleQuotes(primaryId, c.signal),
      ...selectedKey
        .split(',')
        .filter(Boolean)
        .map((id) => salesApi.get(id, c.signal)),
    ])
      .then(([list, ...chosen]) => {
        if (!c.signal.aborted) {
          setQuotes([...new Map([...list, ...chosen].map((d) => [d.id, d])).values()])
          setError('')
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(salesError(e, vi))
      })
    return () => c.abort()
  }, [primaryId, selectedKey, retry, vi])
  return (
    <section className="sales-tab-content">
      <h3>{vi ? 'Lấy thêm báo giá vào đơn hàng' : 'Merge additional quotations'}</h3>
      <p>
        {vi
          ? 'Chỉ hiển thị báo giá đã chốt còn hạn, cùng đối tác, tiền tệ và điều kiện giao/nhận/thanh toán. Chọn phần lượng cần mua trong lưới chi tiết. Mỗi báo giá có thể dùng cho nhiều đơn hàng khi còn hiệu lực.'
          : 'Only accepted, unexpired quotations with matching parties, currency, delivery and payment terms appear. Adjust selected quantities in the lines. Each quotation can be used for multiple orders while it remains valid.'}
      </p>
      {error && (
        <ToastNotice variant="error">
          {error}{' '}
          <button type="button" onClick={() => setRetry((x) => x + 1)}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </ToastNotice>
      )}
      {quotes.length === 0 && !error && (
        <p>{vi ? 'Không có báo giá bổ sung tương thích.' : 'No additional compatible quotations.'}</p>
      )}
      {quotes.map((q) => (
        <label className="sales-check" key={q.id}>
          <input type="checkbox" checked={selected.includes(q.id)} onChange={(e) => onChange(q, e.target.checked)} />
          {q.number} / {q.revision} ·{' '}
          {new Intl.NumberFormat(vi ? 'vi' : 'en', { style: 'currency', currency: q.currency }).format(q.total)}
        </label>
      ))}
    </section>
  )
}
