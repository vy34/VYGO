import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { actionLabel, salesApi, salesError } from '../api/salesApi'
import type { SalesDoc, SalesFlow } from '../api/salesApi'
import { actionTone } from '../model/actionTone'
import { orderWorkflow } from '../model/orderWorkflow'

const stepActions = new Set(['Create:Delivery', 'Create:Payment', 'Finalize'])

export default function OrderDocumentActions({ doc, actions, base, vi, busy, onChoose, onCommission }: {
  doc: SalesDoc; actions: string[]; base: string; vi: boolean; busy: boolean; onChoose: (action: string) => void; onCommission: () => void
}) {
  const navigate = useNavigate()
  const [flow, setFlow] = useState<SalesFlow | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setFlow(null); setError('')
    void salesApi.flow(doc.id, controller.signal).then(value => {
      if (!controller.signal.aborted) { setFlow(value); setError('') }
    }).catch(reason => { if (!controller.signal.aborted) setError(salesError(reason, vi)) })
    return () => controller.abort()
  }, [doc, vi, retry])
  const next = flow ? orderWorkflow(doc, flow) : null
  const completionPending = !!flow?.completionConfirmedByMe && next?.stage === 3 && !doc.completedAt && !flow.completedAt
  const commissionPending = !!flow && (Number(flow.commissionOutstanding) > 0 || !!flow.commissionPolicyMissing)
  const nextAction = next?.action && stepActions.has(next.action) && actions.includes(next.action) ? next.action : undefined
  const labels: Record<string, [string, string]> = {
    'Create:Delivery': ['Giao hàng', 'Ship goods'],
    'Create:Payment': ['Ghi nhận thanh toán', 'Record payment'],
    Finalize: ['Hoàn tất đơn hàng', 'Complete order'],
  }
  const target = next?.target
  const waiting = !next?.action && !target && next?.message === 'ship' && doc.isBuyer
    ? (vi ? 'Chờ người bán giao hàng' : 'Waiting for the seller to ship')
      : !next?.action && !target && next?.message === 'pay' && !doc.isBuyer
        ? (vi ? 'Chờ người mua gửi minh chứng thanh toán' : 'Waiting for buyer payment proof')
      : next?.message === 'hold'
        ? (vi ? 'Đơn đang tạm dừng / Có vụ việc cần xử lý' : 'Order on hold / An issue needs resolution')
        : ''
  const targetLabel = target?.kind === 'Payment' ? (doc.isBuyer ? (target.state === 'Draft' ? (vi ? 'Gửi minh chứng thanh toán' : 'Submit payment proof') : (vi ? 'Xem khai báo thanh toán' : 'View payment declaration')) : (vi ? 'Xác nhận đã nhận tiền' : 'Confirm funds received'))
      : vi ? 'Tiếp tục xử lý' : 'Continue processing'
  return <>
    {!flow && !error && <span className="order-action-status" role="status">{vi ? 'Đang tải thao tác…' : 'Loading actions…'}</span>}
    {commissionPending ? <span className="order-action-status" role="status">{flow?.commissionPaymentPending ? (vi ? 'Chưa hoàn tất · Chờ VYGO xác nhận thu hoa hồng' : 'Not completed · Awaiting VYGO commission confirmation') : (vi ? 'Chưa hoàn tất · Người bán cần thanh toán hoa hồng VYGO' : 'Not completed · Seller must pay VYGO commission')}</span>
      : completionPending && <span className="order-action-status" role="status">{doc.isBuyer ? (vi ? 'Bạn đã xác nhận hoàn tất · Chờ người bán xác nhận' : 'You confirmed completion · Waiting for the seller') : (vi ? 'Bạn đã xác nhận hoàn tất · Chờ người mua xác nhận' : 'You confirmed completion · Waiting for the buyer')}</span>}
    {commissionPending && !doc.isBuyer && <button type="button" data-tone="primary" disabled={busy} onClick={onCommission}>{flow?.commissionPaymentPending ? (vi ? 'Xem thanh toán hoa hồng' : 'View commission payment') : (vi ? 'Thanh toán hoa hồng' : 'Pay commission')}</button>}
    {waiting && !error && <span className="order-action-status" role="status">{waiting}</span>}
    {nextAction && <button type="button" data-tone="primary" disabled={busy || nextAction === 'Finalize' && (completionPending || !doc.isBuyer && commissionPending)} onClick={() => onChoose(nextAction)}>{labels[nextAction]?.[vi ? 0 : 1] ?? actionLabel(nextAction, vi, doc.kind)}</button>}
    {target && <button type="button" data-tone="primary" disabled={busy} onClick={() => { void navigate(`${base}/${target.id}`) }}>{targetLabel}</button>}
    {actions.filter(action => !stepActions.has(action) && !action.startsWith('Create:') && !['Hold', 'Close', 'Allocate'].includes(action))
      .map(action => <button type="button" key={action} data-tone={actionTone(action)} disabled={busy}
        onClick={() => onChoose(action)}>{actionLabel(action, vi, doc.kind)}</button>)}
    {error && <ToastNotice variant="error">{error} <button type="button" disabled={busy} onClick={() => setRetry(value => value + 1)}>{vi ? 'Thử lại' : 'Retry'}</button></ToastNotice>}
  </>
}
