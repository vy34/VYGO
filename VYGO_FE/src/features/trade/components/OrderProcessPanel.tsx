import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { paymentScheduleEventText } from '../model/paymentSchedule'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { salesApi } from '../api/salesApi'
import { actionLabel, salesError } from '../model/salesLabels'
import type { SalesDoc, SalesFlow } from '../api/salesApi'

export default function OrderProcessPanel({ doc, base, vi }: { doc: SalesDoc; base: string; vi: boolean }) {
  const [flow, setFlow] = useState<SalesFlow | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setFlow(null)
    setError('')
    void salesApi
      .flow(doc.id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setFlow(value)
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(salesError(reason, vi))
      })
    return () => controller.abort()
  }, [doc, vi, retry])
  const timeline = (flow?.documents ?? [])
    .flatMap((document) =>
      document.events
        .filter(
          (event) =>
            !['Create', 'Save', 'ClosedFrom', 'FinalizeConsent', 'CloseConsent', 'GoodsReceiptRecorded'].includes(
              event.action,
            ),
        )
        .map((event) => ({ ...event, number: document.number, id: document.id, kind: document.kind })),
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return (
    <section className="sales-tab-content sales-flow order-process-tab">
      {error && (
        <ToastNotice variant="error">
          {error}{' '}
          <button type="button" onClick={() => setRetry((value) => value + 1)}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </ToastNotice>
      )}
      {!flow && !error && <p role="status">{vi ? 'Đang tải quá trình đơn hàng…' : 'Loading order progress…'}</p>}
      {flow && (
        <>
          <section className="flow-evidence order-process" aria-label={vi ? 'Quá trình đơn hàng' : 'Order progress'}>
            <h4>{vi ? 'Quá trình đơn hàng' : 'Order progress'}</h4>
            {timeline.length === 0 ? (
              <p className="order-process-empty">
                {vi ? 'Chưa có mốc xử lý nào được ghi nhận.' : 'No order activity recorded yet.'}
              </p>
            ) : (
              <ol className="order-timeline" role="list">
                {timeline.map((event, index) => (
                  <li
                    key={`${event.id}-${event.createdAt}-${index}`}
                    className={index === timeline.length - 1 ? 'is-latest' : undefined}
                  >
                    <span className="order-process-marker" aria-hidden="true">
                      ✓
                    </span>
                    <div className="order-process-content">
                      <div className="order-process-title">
                        <strong>{actionLabel(event.action, vi, event.kind)}</strong>
                        {index === timeline.length - 1 && (
                          <span className="order-process-latest">{vi ? 'Mới nhất' : 'Latest'}</span>
                        )}
                      </div>
                      <div className="order-process-meta">
                        <time dateTime={event.createdAt}>
                          {new Date(event.createdAt).toLocaleDateString(vi ? 'vi-VN' : 'en-GB')} ·{' '}
                          {new Date(event.createdAt).toLocaleTimeString(vi ? 'vi-VN' : 'en-GB', { hour12: false })}
                        </time>
                        <Link
                          to={`${base}/${event.id}`}
                          aria-label={`${vi ? 'Xem chứng từ' : 'View document'} ${event.number}`}
                        >
                          {event.number}
                        </Link>
                      </div>
                      {event.message.trim() && (
                        <p className="order-process-message">
                          {paymentScheduleEventText(event.action, event.message, doc.currency, vi)}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>{' '}
        </>
      )}
    </section>
  )
}
