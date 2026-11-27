import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ApiError, request } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'

export type ModerationTarget = { id: string; companyName: string; suspended: boolean; version: string }

export default function BusinessModerationDialog({
  business,
  onClose,
  onSaved,
}: {
  business: ModerationTarget
  onClose: () => void
  onSaved: (changed: boolean) => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const label = business.suspended
    ? vi
      ? 'Khôi phục doanh nghiệp'
      : 'Restore business'
    : vi
      ? 'Tạm ngưng doanh nghiệp'
      : 'Suspend business'
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  async function submit() {
    if (busy || conflict || reason.trim().length < 5) return
    setBusy(true)
    setError('')
    try {
      await request(`/api/v1/admin/businesses/${business.id}/moderation`, {
        method: 'POST',
        body: {
          action: business.suspended ? 'Restore' : 'Suspend',
          reason: reason.trim(),
          expectedVersion: business.version,
        },
      })
      onSaved(true)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setConflict(true)
        setError(
          vi
            ? 'Dữ liệu doanh nghiệp đã thay đổi. Vui lòng tải lại trước khi thao tác.'
            : 'This business has changed. Reload before taking action.',
        )
      } else
        setError(
          e instanceof ApiError && e.code === 'BUSINESS_PROTECTED'
            ? vi
              ? 'Không thể thao tác lên tài khoản quản trị.'
              : 'Administrator accounts are protected.'
            : vi
              ? 'Không thực hiện được thao tác. Vui lòng thử lại.'
              : 'Unable to complete this action. Please retry.',
        )
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      className="sales-page list-search-dialog ab-moderation-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <header>
          <h2 id={titleId}>{label}</h2>
        </header>
        <div className="ab-moderation-description" id={descriptionId}>
          <strong>{business.companyName}</strong>
          <p>
            {business.suspended
              ? vi
                ? 'Khôi phục quyền truy cập và trạng thái gian hàng trước khi tạm ngưng. Doanh nghiệp cần đăng nhập lại.'
                : 'Restore access and the previous storefront status. The business will need to sign in again.'
              : vi
                ? 'Doanh nghiệp sẽ bị chặn đăng nhập, kết thúc các phiên hiện tại và ẩn gian hàng người bán. Các đơn hàng và chứng từ được giữ lại để đối soát.'
                : 'Block sign-in, revoke current sessions and hide the seller storefront. Orders and documents remain available for reconciliation.'}
          </p>
        </div>
        <div className="list-search-fields">
          <label data-field-size="text">
            <span>{vi ? 'Lý do' : 'Reason'} *</span>
            <textarea
              autoFocus
              required
              minLength={5}
              maxLength={1000}
              rows={4}
              value={reason}
              disabled={busy || conflict}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <small>
            {vi
              ? 'Từ 5 đến 1.000 ký tự. Lý do sẽ được lưu trong lịch sử quản trị.'
              : '5–1,000 characters. The reason will be saved in the moderation history.'}
          </small>
        </div>
        {error && (
          <p className="ab-moderation-error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={onClose}>
            {vi ? 'Hủy' : 'Cancel'}
          </button>
          {conflict ? (
            <button type="button" onClick={() => onSaved(false)}>
              {vi ? 'Đóng và tải lại' : 'Close and reload'}
            </button>
          ) : (
            <button type="submit" data-tone="primary" disabled={busy || reason.trim().length < 5}>
              {busy ? (vi ? 'Đang xử lý…' : 'Processing…') : label}
            </button>
          )}
        </footer>
      </form>
    </dialog>
  )
}
