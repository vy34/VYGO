import { useEffect, useState } from 'react'
import ConfirmDialog from '../../../shared/components/dialogs/ConfirmDialog'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { marketplaceApi } from '../api/marketplaceApi'
import type { CommissionCollection } from '../api/marketplaceApi'
import { salesError } from '../model/salesLabels'
import '../styles/commission-collection.css'

export default function CommissionCollectionPanel({
  sellerId,
  admin,
  vi,
  refreshKey = 0,
}: {
  sellerId: string
  admin: boolean
  vi: boolean
  refreshKey?: number
}) {
  const [data, setData] = useState<CommissionCollection | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [reason, setReason] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    void marketplaceApi
      .commissionCollection(sellerId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setData(value)
          setError('')
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(salesError(e, vi))
      })
    return () => controller.abort()
  }, [sellerId, vi, retry, refreshKey])
  async function changeRestriction() {
    if (!data || busy) return
    setConfirm(false)
    setBusy(true)
    setError('')
    try {
      setData(await marketplaceApi.setCommissionRestriction(sellerId, !data.blocked, reason))
      setReason('')
    } catch (e) {
      setError(salesError(e, vi))
      setRetry((value) => value + 1)
    } finally {
      setBusy(false)
    }
  }
  if (!error && !data?.blocked && !(admin && data?.canBlock)) return null

  return (
    <section
      className="commission-collection"
      data-blocked={data?.blocked}
      aria-label={vi ? 'Quyền nhận đơn' : 'New order access'}
    >
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {data && (
        <>
          {admin && data.canBlock && (
            <p>
              {vi
                ? 'Có thể tạm chặn người bán nhận đơn mới vì các đơn dưới đây vẫn còn nợ hoa hồng sau 7 ngày kể từ khi hai bên xác nhận hoàn thành giao dịch. '
                : 'The seller may be temporarily blocked from receiving new orders because commission is still outstanding on the following orders seven days after both parties confirmed completion. '}
              {data.orders
                .filter((order) => !order.paymentPending && order.day >= 8)
                .map((order) => `${order.number} (${vi ? 'ngày thứ' : 'day'} ${order.day})`)
                .join(', ')}
              .
            </p>
          )}
          {data.blocked && (
            <p className="commission-restriction-status" role="status">
              <strong>{vi ? 'Đã chặn nhận đơn mới' : 'New orders blocked'}</strong> · {data.reason}
              <br />
              {vi
                ? 'Các đơn đang thực hiện vẫn tiếp tục xử lý. Admin có thể mở lại quyền nhận đơn.'
                : 'Existing orders can still be fulfilled. An admin can restore access to new orders.'}
            </p>
          )}
          {admin && (data.canBlock || data.blocked) && (
            <div className="commission-restriction-controls">
              <label data-field-size="text">
                <span>{vi ? 'Lý do' : 'Reason'}</span>
                <textarea
                  value={reason}
                  minLength={3}
                  maxLength={1000}
                  rows={2}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <button
                type="button"
                data-tone={data.blocked ? 'primary' : 'danger'}
                disabled={busy || reason.trim().length < 3}
                onClick={() => setConfirm(true)}
              >
                {data.blocked
                  ? vi
                    ? 'Mở lại quyền nhận đơn'
                    : 'Enable new orders'
                  : vi
                    ? 'Chặn nhận đơn mới'
                    : 'Block new orders'}
              </button>
            </div>
          )}
          {confirm && (
            <ConfirmDialog
              title={
                data.blocked
                  ? vi
                    ? 'Mở lại quyền nhận đơn?'
                    : 'Enable new orders?'
                  : vi
                    ? 'Chặn seller nhận đơn mới?'
                    : 'Block new orders for this seller?'
              }
              message={`${vi ? 'Các đơn đang thực hiện vẫn tiếp tục xử lý. Lý do: ' : 'Existing orders can still be fulfilled. Reason: '}${reason}`}
              confirmLabel={vi ? 'Xác nhận' : 'Confirm'}
              cancelLabel={vi ? 'Hủy' : 'Cancel'}
              onCancel={() => setConfirm(false)}
              onConfirm={() => void changeRestriction()}
            />
          )}
        </>
      )}
    </section>
  )
}
