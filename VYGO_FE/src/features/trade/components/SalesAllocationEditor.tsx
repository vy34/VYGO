import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { salesApi } from '../api/salesApi'
import { salesError } from '../model/salesLabels'
import type { SalesAllocation, SalesOption } from '../api/salesTypes'

export function SalesAllocationEditor({
  sourceId,
  target,
  currency,
  allocations,
  onChange,
  relatedReturnId,
  onReturnChange,
  vi,
}: {
  sourceId: string
  target: string
  currency: string
  allocations: SalesAllocation[]
  onChange: (value: SalesAllocation[]) => void
  relatedReturnId?: string | null
  onReturnChange?: (value: string) => void
  vi: boolean
}) {
  const [options, setOptions] = useState<SalesOption[]>([])
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const c = new AbortController()
    void salesApi
      .options(sourceId, target, c.signal)
      .then((value) => {
        if (!c.signal.aborted) {
          setOptions(value)
          setError('')
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(salesError(e, vi))
      })
    return () => c.abort()
  }, [sourceId, target, retry, vi])
  const money = (n: number) => new Intl.NumberFormat(vi ? 'vi' : 'en', { style: 'currency', currency }).format(n)
  return (
    <section className="sales-tab-content sales-allocations">
      {error && (
        <ToastNotice variant="error">
          {error}{' '}
          <button type="button" onClick={() => setRetry((x) => x + 1)}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </ToastNotice>
      )}
      {target === 'Credit' ? (
        <>
          <label data-field-size="standard">
            <span>{vi ? 'Căn cứ điều chỉnh giảm' : 'Credit basis'}</span>
            <select value={relatedReturnId ?? ''} onChange={(e) => onReturnChange?.(e.target.value)}>
              <option value="">{vi ? 'Phần chưa giao đã thống nhất đóng' : 'Agreed short-closed quantity'}</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {vi ? 'Hàng trả: ' : 'Return: '}
                  {o.number}
                </option>
              ))}
            </select>
          </label>
          <p>
            {vi
              ? 'Không chọn phiếu hàng trả: chỉ được điều chỉnh lượng chưa giao mà hai bên đã xác nhận đóng. Cần số chứng từ điều chỉnh thực tế và lý do tại tab Ghi chú.'
              : 'Without a return, credit is limited to unshipped quantities both parties agreed to close. Record the issuer reference and reason in Notes.'}
          </p>
        </>
      ) : (
        <>
          <p>
            {vi
              ? 'Chọn hóa đơn và số tiền phân bổ. Số dư gợi ý chưa trừ các phiếu nháp đang giữ nguồn; máy chủ kiểm tra lại khi lưu.'
              : 'Select invoices and allocation amounts. Suggested balances exclude draft reservations; the server rechecks on save.'}
          </p>
          {target === 'Advance' && (
            <p>
              {vi
                ? 'Có thể để chưa phân bổ khi chưa có hóa đơn. Sau khi xác nhận thu, phân bổ tiền cọc từ chứng từ này.'
                : 'Leave unallocated before invoicing. Allocate the deposit from this record after receipt confirmation.'}
            </p>
          )}
          {target === 'Refund' && (
            <p>
              {vi
                ? 'Tiền đã gắn hóa đơn cần đảo phân bổ đúng hóa đơn. Khoản cọc chưa phân bổ có thể hoàn mà không chọn hóa đơn.'
                : 'Reverse allocations against the original invoices. Unallocated deposits may be refunded without an invoice.'}
            </p>
          )}
          <div className="sales-grid">
            <table>
              <thead>
                <tr>
                  <th>{vi ? 'Hóa đơn' : 'Invoice'}</th>
                  <th>{vi ? 'Số dư gợi ý / Có thể đảo' : 'Suggested balance / Reversible'}</th>
                  <th>{vi ? 'Số tiền phân bổ' : 'Allocated amount'}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {allocations.map((a, i) => (
                  <tr key={i}>
                    <td>
                      <select
                        aria-label={`${vi ? 'Hóa đơn phân bổ' : 'Allocation invoice'} ${i + 1}`}
                        required
                        value={a.invoiceId}
                        onChange={(e) =>
                          onChange(allocations.map((r, n) => (n === i ? { ...r, invoiceId: e.target.value } : r)))
                        }
                      >
                        <option value="">{vi ? 'Chọn hóa đơn' : 'Select invoice'}</option>
                        {options.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.number}
                          </option>
                        ))}
                        {a.invoiceId && !options.some((o) => o.id === a.invoiceId) && (
                          <option value={a.invoiceId}>{a.number ?? a.invoiceId}</option>
                        )}
                      </select>
                    </td>
                    <td>{money(options.find((o) => o.id === a.invoiceId)?.available ?? 0)}</td>
                    <td>
                      <input
                        aria-label={`${vi ? 'Số tiền phân bổ' : 'Allocation amount'} ${i + 1}`}
                        data-field-size="short"
                        type="number"
                        required
                        min={currency === 'VND' ? 1 : 0.01}
                        step={currency === 'VND' ? 1 : 0.01}
                        value={a.amount || ''}
                        onChange={(e) =>
                          onChange(allocations.map((r, n) => (n === i ? { ...r, amount: Number(e.target.value) } : r)))
                        }
                      />
                    </td>
                    <td>
                      <button type="button" onClick={() => onChange(allocations.filter((_, n) => n !== i))}>
                        {vi ? 'Xóa' : 'Remove'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" onClick={() => onChange([...allocations, { invoiceId: '', amount: 0 }])}>
            {vi ? '+ Thêm hóa đơn' : '+ Add invoice'}
          </button>
          <p>
            {vi ? 'Tổng phân bổ' : 'Total allocated'}:{' '}
            <strong>{money(allocations.reduce((n, a) => n + a.amount, 0))}</strong>
          </p>
        </>
      )}
    </section>
  )
}
