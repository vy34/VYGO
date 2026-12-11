import { useRef, useState } from 'react'
import type { SalesDoc } from '../api/salesTypes'
import type { PaymentScheduleAction } from '../api/salesOrderTypes'
import { salesApi } from '../api/salesApi'
import { salesError } from '../model/salesLabels'
import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import PaymentScheduleEditor from './PaymentScheduleEditor'
import SalesActionDialog from './SalesActionDialog'

export default function OrderPaymentActions({
  doc,
  vi,
  onChange,
}: {
  doc: SalesDoc
  vi: boolean
  onChange: (doc: SalesDoc) => void
}) {
  const [editing, setEditing] = useState(false)
  const [terms, setTerms] = useState(doc.paymentScheduleTerms)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const command = useRef({ payload: '', key: '' })
  const schedule = doc.paymentSchedule
  if (!schedule?.active || doc.completedAt) return null
  async function send(action: PaymentScheduleAction) {
    if (busy) return
    const message =
      action === 'Propose'
        ? reason
        : ((
            {
              Accept: 'Chấp thuận lịch thanh toán / Accept payment schedule',
              Reject: 'Giữ lịch thanh toán hiện hành / Keep current schedule',
              Withdraw: 'Rút đề xuất lịch thanh toán / Withdraw payment schedule',
              Remind: 'Nhắc khoản đến hạn / Remind payment due',
            } as Partial<Record<PaymentScheduleAction, string>>
          )[action] ?? reason)
    const payload = JSON.stringify({
      id: doc.id,
      version: doc.version,
      action,
      message,
      terms: action === 'Propose' ? terms : null,
    })
    if (payload !== command.current.payload) command.current = { payload, key: randomUuid() }
    setBusy(true)
    setError('')
    try {
      onChange(
        await salesApi.paymentSchedule(
          doc,
          action,
          message,
          command.current.key,
          action === 'Propose' ? (terms ?? undefined) : undefined,
        ),
      )
      setEditing(false)
    } catch (e) {
      setError(salesError(e, vi))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="payment-schedule-command" aria-label={vi ? 'Xử lý lịch thanh toán' : 'Manage payment schedule'}>
      {error && !editing && <ToastNotice variant="error">{error}</ToastNotice>}
      {schedule.proposal && (
        <article className="payment-schedule-proposal">
          <h4>{vi ? 'Đề xuất lịch thanh toán đang chờ' : 'Pending payment schedule proposal'}</h4>
          <p>{schedule.proposal.reason}</p>
          <p>
            {vi
              ? 'Hạn hiện hành vẫn áp dụng đến khi bên còn lại chấp thuận. Bạn vẫn có thể thanh toán theo lịch hiện hành.'
              : 'Current deadlines remain in effect until acceptance. You can still pay against the current schedule.'}
          </p>
          <PaymentScheduleEditor
            value={schedule.proposal.terms}
            onChange={() => {}}
            currency={doc.currency}
            total={doc.total}
            vi={vi}
            readOnly
            showTemplates={false}
          />
          <div className="payment-schedule-actions">
            {schedule.canReview && (
              <>
                <button type="button" data-tone="primary" disabled={busy} onClick={() => void send('Accept')}>
                  {vi ? 'Chấp thuận lịch mới' : 'Accept new schedule'}
                </button>
                <button type="button" disabled={busy} onClick={() => void send('Reject')}>
                  {vi ? 'Giữ lịch hiện hành' : 'Keep current schedule'}
                </button>
              </>
            )}
            {schedule.canWithdraw && (
              <button type="button" disabled={busy} onClick={() => void send('Withdraw')}>
                {vi ? 'Rút đề xuất' : 'Withdraw proposal'}
              </button>
            )}
          </div>
        </article>
      )}
      <div className="payment-schedule-actions">
        {schedule.canPropose && (
          <button type="button" disabled={busy} onClick={() => setEditing(true)}>
            {vi ? 'Đề xuất gia hạn / đổi lịch' : 'Propose extension / schedule change'}
          </button>
        )}
        {!doc.isBuyer && schedule.canPropose && schedule.due > 0 && (
          <button type="button" disabled={busy} onClick={() => void send('Remind')}>
            {vi ? 'Nhắc thanh toán' : 'Remind payment'}
          </button>
        )}
      </div>
      {editing && (
        <SalesActionDialog
          modal
          label={vi ? 'Đề xuất lịch thanh toán mới' : 'Propose new payment schedule'}
          busy={busy}
          onClose={() => setEditing(false)}
        >
          <section className="sales-action-box payment-schedule-command">
            {error && <ToastNotice variant="error">{error}</ToastNotice>}
            <PaymentScheduleEditor
              value={terms}
              onChange={setTerms}
              currency={doc.currency}
              total={doc.total}
              vi={vi}
            />
            <label data-field-size="text">
              <span>{vi ? 'Lý do' : 'Reason'} *</span>
              <textarea minLength={3} maxLength={1500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <p>
              {vi
                ? 'Đề xuất chưa làm thay đổi hạn hiện hành. Bên còn lại phải chấp thuận lịch mới.'
                : 'A proposal does not change current deadlines. The counterparty must accept the new schedule.'}
            </p>
            <div className="payment-schedule-actions">
              <button type="button" disabled={busy} onClick={() => setEditing(false)}>
                {vi ? 'Quay lại' : 'Back'}
              </button>
              <button
                type="button"
                data-tone="primary"
                disabled={busy || !terms || reason.trim().length < 3}
                onClick={() => void send('Propose')}
              >
                {vi ? 'Gửi đề xuất' : 'Send proposal'}
              </button>
            </div>
          </section>
        </SalesActionDialog>
      )}
    </section>
  )
}
