import { useEffect, useState } from 'react'
import { request } from '../../../shared/api/client'
import ConfirmDialog from '../../../shared/components/dialogs/ConfirmDialog'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { salesError } from '../api/salesApi'
import '../styles/commission-collection.css'

type Collection = { blocked: boolean; canBlock: boolean; reason: string; orders: { orderId: string; number: string; day: number; paymentPending: boolean; outstanding: number }[] }
export default function CommissionCollectionPanel({ sellerId, orderId, admin, vi, refreshKey = 0 }: {
  sellerId: string; orderId?: string; admin: boolean; vi: boolean; refreshKey?: number
}) {
  const [data, setData] = useState<Collection | null>(null)
  const [error, setError] = useState(''); const [retry, setRetry] = useState(0)
  const [reason, setReason] = useState(''); const [confirm, setConfirm] = useState(false); const [busy, setBusy] = useState(false)
  const path = `/api/v1/marketplace/commission-collection/sellers/${sellerId}`
  useEffect(() => {
    const controller = new AbortController()
    void request<Collection>(path, { signal: controller.signal }).then(value => { if (!controller.signal.aborted) { setData(value); setError('') } })
      .catch(e => { if (!controller.signal.aborted) setError(salesError(e, vi)) })
    return () => controller.abort()
  }, [path, vi, retry, refreshKey])
  async function changeRestriction() {
    if (!data || busy) return
    setConfirm(false); setBusy(true); setError('')
    try { setData(await request<Collection>(`${path}/restriction`, { method: 'PUT', body: { blocked: !data.blocked, reason } })); setReason('') }
    catch (e) { setError(salesError(e, vi)); setRetry(value => value + 1) }
    finally { setBusy(false) }
  }
  const debt = orderId ? data?.orders.find(order => order.orderId === orderId) : data?.orders[0]
  return <section className="commission-collection" data-blocked={data?.blocked} aria-label={vi ? 'Nhắc phí & quyền nhận đơn' : 'Reminders & new orders'}>
    {error && <ToastNotice variant="error">{error}</ToastNotice>}
    {data && <>
      <header><h4>{vi ? 'Nhắc thanh toán hoa hồng' : 'Commission payment reminders'}</h4>
        {debt && <span data-overdue={debt.day >= 8 && !debt.paymentPending}>{vi ? `Ngày ${debt.day}` : `Day ${debt.day}`}{debt.paymentPending ? (vi ? ' · Chờ VYGO xác nhận' : ' · Awaiting VYGO confirmation') : debt.day >= 8 ? (vi ? ' · Quá hạn' : ' · Overdue') : ' / 7'}</span>}</header>
      <p>{vi ? 'Ngày 1–7: nhắc qua email và thông báo mỗi ngày. Từ ngày 8, admin có quyền chặn nhận đơn mới nếu hoa hồng vẫn chưa thanh toán. Tạm ngừng nhắc khi minh chứng đang chờ duyệt.' : 'Days 1–7: daily email and in-app reminders. From day 8, an admin may block new orders for unpaid commission. Reminders pause while proof is under review.'}</p>
      {admin && data.canBlock && <p>{vi ? 'Đơn đủ điều kiện chặn: ' : 'Orders eligible for restriction: '}{data.orders.filter(order => !order.paymentPending && order.day >= 8).map(order => `${order.number} (${vi ? 'ngày' : 'day'} ${order.day})`).join(', ')}</p>}
      {data.blocked && <p className="commission-restriction-status" role="status"><strong>{vi ? 'Đã chặn nhận đơn mới' : 'New orders blocked'}</strong> · {data.reason}<br />{vi ? 'Các đơn đang thực hiện vẫn tiếp tục xử lý. Admin có thể mở lại quyền nhận đơn.' : 'Existing orders can still be fulfilled. An admin can restore access to new orders.'}</p>}
      {admin && (data.canBlock || data.blocked) && <div className="commission-restriction-controls">
        <label data-field-size="text"><span>{vi ? 'Lý do' : 'Reason'}</span><textarea value={reason} minLength={3} maxLength={1000} rows={2} onChange={event => setReason(event.target.value)} /></label>
        <button type="button" data-tone={data.blocked ? 'primary' : 'danger'} disabled={busy || reason.trim().length < 3} onClick={() => setConfirm(true)}>{data.blocked ? (vi ? 'Mở lại quyền nhận đơn' : 'Enable new orders') : (vi ? 'Chặn nhận đơn mới' : 'Block new orders')}</button>
      </div>}
      {confirm && <ConfirmDialog title={data.blocked ? (vi ? 'Mở lại quyền nhận đơn?' : 'Enable new orders?') : (vi ? 'Chặn seller nhận đơn mới?' : 'Block new orders for this seller?')}
        message={`${vi ? 'Các đơn đang thực hiện vẫn tiếp tục xử lý. Lý do: ' : 'Existing orders can still be fulfilled. Reason: '}${reason}`}
        confirmLabel={vi ? 'Xác nhận' : 'Confirm'} cancelLabel={vi ? 'Hủy' : 'Cancel'} onCancel={() => setConfirm(false)} onConfirm={() => void changeRestriction()} />}
    </>}
  </section>
}
