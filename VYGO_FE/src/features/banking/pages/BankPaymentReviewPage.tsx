import { useEffect, useState } from 'react'
import { request } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { bankingError } from '../api/bankingApi'
import '../styles/banking.css'

type Review = { transactions: { id: string; transactionId: string; amount: number; allocatedAmount: number; reviewReason: string; transactionDate: string }[]; failedEvents: { id: string; eventType: string; errorCode: string; retryCount: number }[] }
const reasons: Record<string, [string, string]> = {
  PAYMENT_CODE_UNMATCHED: ['Không nhận diện được mã thanh toán', 'Unmatched payment code'],
  PAYMENT_MEMO_AMBIGUOUS: ['Nội dung chuyển khoản trùng nhiều yêu cầu, cần đối chiếu', 'Transfer memo matches multiple requests; review required'],
  BANK_ACCOUNT_MISMATCH: ['Sai tài khoản nhận', 'Receiving account mismatch'],
  EXCESS_AMOUNT: ['Tiền chuyển dư', 'Excess transfer amount'],
  PAYMENT_TIME_OUTSIDE_REQUEST: ['Thời điểm chuyển ngoài hiệu lực yêu cầu', 'Transfer outside request validity'],
  MANUAL_PAYMENT_PENDING: ['Có khai báo thanh toán thủ công cần đối chiếu', 'Manual declaration requires reconciliation'],
  TRANSACTION_ALREADY_RECORDED_MANUALLY: ['Đã ghi nhận giao dịch bằng phiếu thủ công', 'Already recorded manually'],
  ORDER_REQUIRES_REVIEW: ['Điều kiện đơn đã thay đổi hoặc đang tạm dừng', 'Order terms changed or suspended'],
  NO_REMAINING_BALANCE: ['Khoản yêu cầu đã được thanh toán đủ', 'No remaining balance'],
}
export default function BankPaymentReviewPage() {
  const { locale } = useLocale(); const vi = locale === 'vi'
  const [data, setData] = useState<Review | null>(null); const [error, setError] = useState(''); const [page, setPage] = useState(1); const [attempt, setAttempt] = useState(0)
  const [detail, setDetail] = useState<{ id: string; value: string } | null>(null); const [busy, setBusy] = useState(false)
  useEffect(() => {
    const c = new AbortController()
    void request<Review>(`/api/v1/banking/review?page=${page}`, { signal: c.signal }).then(result => { if (!c.signal.aborted) { setData(result); setError('') } }).catch(e => { if (!c.signal.aborted) setError(bankingError(e, vi)) })
    return () => c.abort()
  }, [page, attempt, vi])
  const money = (value: number) => new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: 'VND' }).format(value)
  return <section className="seller-banking">
    <h1>{vi ? 'Đối soát ngân hàng' : 'Bank reconciliation'}</h1>
    <p>{vi ? 'Các khoản chưa khớp tự động và tiền chuyển dư cần được kiểm tra trước khi ghi nhận thêm.' : 'Unmatched transfers and excess amounts require review before further allocation.'}</p>
    {error && <p role="alert">{error}</p>}
    <button type="button" onClick={() => setAttempt(a => a + 1)}>{vi ? 'Tải lại' : 'Refresh'}</button>
    {!data && !error && <p role="status">{vi ? 'Đang tải…' : 'Loading…'}</p>}
    {data && <>
      {data.transactions.length === 0 && <p>{vi ? 'Không có giao dịch cần kiểm tra.' : 'No transactions require review.'}</p>}
      <ul className="bank-account-list">{data.transactions.map(t => <li key={t.id}><strong>{t.transactionId} · {money(t.amount)}</strong><span>{reasons[t.reviewReason]?.[vi ? 0 : 1] ?? t.reviewReason}</span><span>{vi ? 'Đã phân bổ' : 'Allocated'}: {money(t.allocatedAmount)} · {vi ? 'Chưa phân bổ' : 'Unallocated'}: {money(t.amount - t.allocatedAmount)}</span><time>{new Date(t.transactionDate).toLocaleString(vi ? 'vi-VN' : 'en-GB')}</time><button type="button" disabled={busy} onClick={() => { setBusy(true); void request(`/api/v1/banking/transactions/${t.id}`).then(result => setDetail({ id: t.id, value: JSON.stringify(result, null, 2) })).catch(e => setError(bankingError(e, vi))).finally(() => setBusy(false)) }}>{vi ? 'Xem dữ liệu đối soát' : 'View reconciliation data'}</button>{detail?.id === t.id && <pre className="bank-review-payload">{detail.value}</pre>}</li>)}</ul>
      <div className="bank-account-actions"><button type="button" disabled={page === 1} onClick={() => setPage(p => p - 1)}>{vi ? 'Trước' : 'Previous'}</button><span>{vi ? 'Trang' : 'Page'} {page}</span><button type="button" disabled={data.transactions.length < 50} onClick={() => setPage(p => p + 1)}>{vi ? 'Tiếp' : 'Next'}</button></div>
      {data.failedEvents.length > 0 && <><h2>{vi ? 'Sự kiện cần xử lý lại' : 'Events requiring retry'}</h2><ul>{data.failedEvents.map(e => <li key={e.id}>{e.eventType} · {e.errorCode} · {e.retryCount} {vi ? 'lần thử' : 'attempts'} <button type="button" disabled={busy} onClick={() => { setBusy(true); void request(`/api/v1/banking/events/${e.id}/retry`, { method: 'POST' }).then(() => setAttempt(a => a + 1)).catch(error => setError(bankingError(error, vi))).finally(() => setBusy(false)) }}>{vi ? 'Xử lý lại' : 'Retry processing'}</button></li>)}</ul></>}
    </>}
  </section>
}
