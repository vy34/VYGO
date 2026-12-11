import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { paymentScheduleEventText } from '../model/paymentSchedule'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { SalesDoc, SalesRevision, SalesTeam } from '../api/salesTypes'
import { salesApi } from '../api/salesApi'
import { isCash } from '../api/salesTypes'
import { actionLabel, salesError, stateLabel } from '../model/salesLabels'
import { shipmentDateLabel } from '../model/shipmentDeadline'
import '../styles/sales-history.css'

export default function SalesHistory({ doc, team, vi }: { doc: SalesDoc | null; team: SalesTeam[]; vi: boolean }) {
  const t = (vn: string, en: string) => (vi ? vn : en)
  const [attempt, setAttempt] = useState(0)
  const docId = doc?.id
  const historyKey = `${docId}:${doc?.version}:${vi}:${attempt}`
  const [result, setResult] = useState<{ key: string; history?: SalesRevision[]; error?: string } | null>(null)
  const history = result?.key === historyKey ? result.history : null
  const error = result?.key === historyKey ? result.error : ''
  useEffect(() => {
    const controller = new AbortController()
    if (docId)
      void salesApi
        .history(docId, controller.signal)
        .then((value) => {
          if (!controller.signal.aborted) setResult({ key: historyKey, history: value })
        })
        .catch((error) => {
          if (!controller.signal.aborted) setResult({ key: historyKey, error: salesError(error, vi) })
        })
    return () => controller.abort()
  }, [docId, historyKey, vi])
  const revisions: SalesRevision[] =
    history ?? (doc ? [{ ...doc, amount: isCash(doc.kind) ? doc.paidAmount : doc.total }] : [])
  const base = doc?.isBuyer ? '/buyer/sales' : '/seller/sales'
  const money = (amount: number, currency: string) =>
    new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency }).format(amount)
  const dateLabel = (value: string | null) => (value ? new Date(value).toLocaleDateString(vi ? 'vi-VN' : 'en-GB') : '')
  const actorLabel = (actorId: string) =>
    team.find((member) => member.organizationId === doc?.organizationId && member.userId === actorId)?.name ||
    (actorId === doc?.buyerId
      ? doc.buyerName
      : actorId === doc?.organizationId
        ? doc.sellerName
        : t('Nhân sự bên bán', 'Seller team member'))
  const events = revisions
    .flatMap((revision) =>
      revision.events
        .filter(
          (event) => event.action !== 'ShipmentRecorded' && (doc?.kind !== 'Quotation' || event.action !== 'Message'),
        )
        .map((event, index) => ({ ...event, revision: revision.revision, documentId: revision.id, index })),
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.revision - a.revision || b.index - a.index)
  const eventDetails = (event: (typeof events)[number]) => {
    if (event.action === 'DeliveryDateAgreed') {
      const { PreviousOn, OfficialOn } = JSON.parse(event.message) as { PreviousOn: string | null; OfficialOn: string }
      return [PreviousOn, OfficialOn]
        .filter((date): date is string => !!date)
        .map((date) => shipmentDateLabel(date, vi))
        .join(' → ')
    }
    if (event.action === 'RevisedFrom' || event.action === 'ReplacedDraft') {
      const source = revisions.find((revision) => revision.id === event.message)
      return source ? (
        <Link to={`${base}/${source.id}`}>
          {t('Phiên bản', 'Revision')} {source.revision} · {source.number}
        </Link>
      ) : (
        actionLabel(event.action, vi, doc?.kind)
      )
    }
    if (event.action === 'OwnerAuthorized' && event.message === 'Owner authorized publication')
      return t(
        'Chủ doanh nghiệp xác nhận phát hành báo giá.',
        'The organization owner authorized quotation publication.',
      )
    return paymentScheduleEventText(event.action, event.message, doc?.currency ?? 'VND', vi)
  }
  return (
    <div className="sales-tab-content sales-history">
      {error && (
        <ToastNotice variant="error">
          {error}{' '}
          <button type="button" onClick={() => setAttempt((value) => value + 1)}>
            {t('Thử lại', 'Retry')}
          </button>
        </ToastNotice>
      )}
      {!history && !error && (
        <p className="sales-history-caption" role="status">
          {t('Đang tải lịch sử các phiên bản…', 'Loading revision history…')}
        </p>
      )}
      <section className="sales-history-section" aria-label={t('Các phiên bản của phiếu', 'Document revisions')}>
        <header className="sales-history-heading">
          <h3>{t('Các phiên bản của phiếu', 'Document revisions')}</h3>
          <span className="sales-history-caption">
            {revisions.length} {t('phiên bản', 'revisions')}
          </span>
        </header>
        <p className="sales-history-caption sales-history-help">
          {t(
            'Mới nhất ở trên. Chọn phiên bản để mở lại nội dung và đối chiếu; nhật ký bên dưới ghi rõ thao tác trên từng bản.',
            'Newest first. Open a revision to compare its contents; the activity log below identifies each revision.',
          )}
        </p>
        <div className="sales-history-table-scroll">
          <table className="sales-history-table sales-history-revisions">
            <thead>
              <tr>
                <th scope="col">{t('Phiên bản', 'Revision')}</th>
                <th scope="col">{t('Trạng thái', 'Status')}</th>
                <th scope="col">{t('Số tiền', 'Amount')}</th>
                <th scope="col">{t('Nơi giao hàng', 'Destination')}</th>
                <th scope="col">{t('Hiệu lực đến', 'Valid until')}</th>
                <th scope="col">{t('Cập nhật lúc', 'Last updated')}</th>
              </tr>
            </thead>
            <tbody>
              {revisions.map((revision, index) => {
                const previous = revisions[index + 1]
                const amountChanged =
                  previous && (previous.amount !== revision.amount || previous.currency !== revision.currency)
                return (
                  <tr key={revision.id} aria-current={revision.id === doc?.id ? 'true' : undefined}>
                    <td>
                      <Link to={`${base}/${revision.id}`}>
                        {t('Phiên bản', 'Revision')} {revision.revision}
                      </Link>
                      <span className="sales-history-time">
                        {revision.id === doc?.id ? t('Đang xem', 'Viewing') : ''}
                        {index === 0 ? `${revision.id === doc?.id ? ' · ' : ''}${t('Mới nhất', 'Latest')}` : ''}
                      </span>
                    </td>
                    <td>
                      <span className="sales-state" data-state={revision.state}>
                        {stateLabel(revision.state, vi)}
                      </span>
                    </td>
                    <td className="sales-history-amount">
                      {money(revision.amount, revision.currency)}
                      {amountChanged && (
                        <span className="sales-history-time">
                          {t('Trước:', 'Previously:')} {money(previous.amount, previous.currency)}
                        </span>
                      )}
                    </td>
                    <td>{revision.destination || ''}</td>
                    <td>{dateLabel(revision.validUntil)}</td>
                    <td>
                      <time dateTime={revision.updatedAt}>
                        {dateLabel(revision.updatedAt)}
                        <span className="sales-history-time">
                          {new Date(revision.updatedAt).toLocaleTimeString(vi ? 'vi-VN' : 'en-GB', { hour12: false })}
                        </span>
                      </time>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="sales-history-section" aria-label={t('Lịch sử chứng từ', 'Document history')}>
        <header className="sales-history-heading">
          <h3>{t('Lịch sử chứng từ', 'Document history')}</h3>
          <span className="sales-history-caption">
            {events.length} {t('thao tác', 'events')}
          </span>
        </header>
        {events.length ? (
          <div className="sales-history-table-scroll">
            <table className="sales-history-table sales-history-events">
              <thead>
                <tr>
                  <th scope="col">{t('Thời gian', 'Time')}</th>
                  <th scope="col">{t('Thao tác / Phiên bản', 'Action / Revision')}</th>
                  <th scope="col">{t('Người thực hiện', 'Performed by')}</th>
                  <th scope="col">{t('Nội dung / Lý do', 'Details / Reason')}</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event, index) => {
                  const date = new Date(event.createdAt)
                  return (
                    <tr key={`${event.documentId}-${event.createdAt}-${index}`}>
                      <td>
                        <time dateTime={event.createdAt}>
                          <span>{dateLabel(event.createdAt)}</span>
                          <span className="sales-history-time">
                            {date.toLocaleTimeString('en-GB', { hour12: false })}
                          </span>
                        </time>
                      </td>
                      <td>
                        <strong>{actionLabel(event.action, vi, doc?.kind)}</strong>
                        <Link className="sales-history-time" to={`${base}/${event.documentId}`}>
                          {t('Phiên bản', 'Revision')} {event.revision}
                        </Link>
                      </td>
                      <td>{actorLabel(event.actorId)}</td>
                      <td className="sales-history-message">{eventDetails(event)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="sales-history-empty">{t('Chưa có lịch sử chứng từ.', 'No document history yet.')}</p>
        )}
      </section>
      {!!doc?.holds.length && (
        <section className="sales-history-section" aria-label={t('Lịch sử tạm dừng', 'Hold history')}>
          <header className="sales-history-heading">
            <h3>{t('Lịch sử tạm dừng', 'Hold history')}</h3>
          </header>
          <ul className="sales-history-holds">
            {doc.holds.map((hold) => (
              <li key={hold.id}>
                <span className="sales-history-status" data-status={hold.active ? 'pending' : 'ended'}>
                  {hold.active ? t('Đang tạm dừng', 'On hold') : t('Đã gỡ tạm dừng', 'Released')}
                </span>
                <span className="sales-history-message">{hold.reason}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
