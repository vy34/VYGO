import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { SalesDoc } from '../api/salesTypes'
import { salesApi } from '../api/salesApi'
import { salesError } from '../model/salesLabels'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'

export default function CancelledOrderFunds({ doc, base, vi }: { doc: SalesDoc; base: string; vi: boolean }) {
  const [documents, setDocuments] = useState<SalesDoc[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void salesApi
      .flow(doc.id, controller.signal)
      .then((flow) => setDocuments(flow.documents.filter((d) => ['Payment', 'Advance', 'Refund'].includes(d.kind))))
      .catch((e) => {
        if (!controller.signal.aborted) setError(salesError(e, vi))
      })
    return () => controller.abort()
  }, [doc.id, doc.version, vi])
  return (
    <section className="cancelled-order-funds">
      <h4>{vi ? 'Xử lý tiền đã thu của đơn bị hủy' : 'Settle funds on the cancelled order'}</h4>
      <p>
        {vi
          ? 'Các khoản đã nhận và hoàn tiền vẫn được lưu. Hủy đơn không đồng nghĩa khách mất cọc. Nhà cung cấp lập hoàn tiền theo thỏa thuận và người mua xác nhận khi thực nhận.'
          : 'Receipts and refunds remain on record. Cancellation does not forfeit the deposit. The supplier records the agreed refund and the buyer confirms actual receipt.'}
      </p>
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {documents === null ? (
        <p>{vi ? 'Đang tải…' : 'Loading…'}</p>
      ) : (
        <ul>
          {documents.map((d) => (
            <li key={d.id}>
              <Link to={`${base}/${d.id}`}>{d.number}</Link> ·{' '}
              {new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: d.currency }).format(
                d.paidAmount,
              )}{' '}
              {d.allowedActions.includes('Create:Refund') && (
                <Link to={`${base}?source=${d.id}&kind=Refund`}>{vi ? 'Lập hoàn tiền' : 'Create refund'}</Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
