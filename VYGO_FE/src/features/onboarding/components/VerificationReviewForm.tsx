import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, request } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import type { VerificationCase } from '../api/onboardingApi'
import { certificateError, readyForL2 } from '../model/certificateVerification'

export default function VerificationReviewForm({
  current,
  onSaved,
}: {
  current: VerificationCase
  onSaved: () => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [action, setAction] = useState(current.status === 'Approved' ? 'Revoke' : 'Approve')
  const [reason, setReason] = useState('')
  const [sources, setSources] = useState('')
  const [checks, setChecks] = useState([false, false, false])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now] = useState(Date.now)
  const certificatesReady = current.requestedLevel === 1 || readyForL2(current, now)
  const checksDone = checks.filter(Boolean).length
  const reasonReady = reason.trim().length >= 10
  const sourcesReady = sources.trim().length >= 10
  const canSubmit = reasonReady && (action !== 'Approve' || (checksDone === 3 && sourcesReady && certificatesReady))
  const outcomes =
    current.status === 'Approved'
      ? [
          {
            value: 'Revoke',
            label: vi ? 'Thu hồi cấp xác minh' : 'Revoke verification',
            hint: vi ? 'Hồ sơ không còn đáp ứng điều kiện.' : 'The submission no longer meets requirements.',
          },
        ]
      : [
          {
            value: 'Approve',
            label: vi ? `Duyệt L${current.requestedLevel}` : `Approve L${current.requestedLevel}`,
            hint: vi ? 'Thông tin khớp, giấy tờ hợp lệ.' : 'Details match and documents are valid.',
          },
          {
            value: 'RequestChanges',
            label: vi ? 'Yêu cầu bổ sung' : 'Request changes',
            hint: vi ? 'Cần thêm hoặc sửa giấy tờ để xét tiếp.' : 'More or corrected documents are needed.',
          },
          {
            value: 'Reject',
            label: vi ? 'Từ chối' : 'Reject',
            hint: vi ? 'Hồ sơ không đáp ứng yêu cầu.' : 'The submission does not meet requirements.',
          },
        ]
  const selectedOutcome = outcomes.find((outcome) => outcome.value === action)!
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError('')
    if (action === 'Approve' && !certificatesReady) {
      setError(
        vi
          ? 'Hoàn thành đối chiếu nguồn và lưu bằng chứng cho từng chứng chỉ trước khi duyệt L2.'
          : 'Verify the source and save evidence for every certificate before approving L2.',
      )
      return
    }
    if (reason.trim().length < 10 || (action === 'Approve' && (checks.some((v) => !v) || sources.trim().length < 10))) {
      setError(
        vi
          ? 'Ghi lý do ít nhất 10 ký tự. Khi duyệt, hoàn thành đủ kiểm tra và ghi nguồn đối chiếu ít nhất 10 ký tự.'
          : 'Enter a reason of at least 10 characters. Approval also requires every check and at least 10 characters of source notes.',
      )
      return
    }
    setBusy(true)
    try {
      await request(`/api/v1/onboarding/admin/verification/${current.id}/decisions`, {
        method: 'POST',
        body: {
          action,
          reason,
          sourceNotes: sources,
          expectedVersion: current.version,
          documentsChecked: checks[0],
          identityChecked: checks[1],
          scopeChecked: checks[2],
        },
      })
      onSaved()
    } catch (error) {
      setError(
        error instanceof ApiError && error.status === 409
          ? vi
            ? 'Hồ sơ đã thay đổi. Làm mới để kiểm tra quyết định mới nhất.'
            : 'This submission changed. Refresh before making a decision.'
          : certificateError(error, vi),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="verification-review admin-decision-panel"
      noValidate
      onSubmit={(event) => {
        void submit(event)
      }}
      aria-labelledby="admin-decision-title"
    >
      <header>
        <h4 id="admin-decision-title">{vi ? 'Kết quả thẩm định' : 'Review decision'}</h4>
        <p>{vi ? 'Xem tài liệu bên cạnh trước khi ghi nhận.' : 'Review the documents alongside before saving.'}</p>
      </header>
      <fieldset className="onboarding-form-fields" disabled={busy}>
        <fieldset className="admin-decision-options">
          <legend>{vi ? '1. Chọn kết quả' : '1. Choose an outcome'}</legend>
          {outcomes.map((outcome) => (
            <label key={outcome.value} data-selected={action === outcome.value}>
              <input
                type="radio"
                name={`decision-${current.id}`}
                value={outcome.value}
                checked={action === outcome.value}
                onChange={() => {
                  setAction(outcome.value)
                  setError('')
                }}
              />
              <span>
                <strong>{outcome.label}</strong>
                <small>{outcome.hint}</small>
              </span>
            </label>
          ))}
        </fieldset>
        {action === 'Approve' && (
          <fieldset className="verification-checks">
            <legend>
              {vi ? `2. Xác nhận đã kiểm tra (${checksDone}/3)` : `2. Confirm your checks (${checksDone}/3)`}
            </legend>
            {(vi
              ? [
                  'Đã xem tài liệu gốc và đối chiếu nguồn cấp',
                  'Chủ thể trên giấy tờ khớp hồ sơ người bán',
                  current.requestedLevel === 1
                    ? 'Giấy tờ còn hiệu lực, phù hợp loại hình người bán'
                    : 'Chứng nhận còn hiệu lực, phù hợp sản phẩm / thị trường',
                ]
              : [
                  'Originals and issuer sources checked',
                  'Document identity matches the seller',
                  current.requestedLevel === 1
                    ? 'Legal documents are current and appropriate for the seller type'
                    : 'Certificates are current and relevant to the product / market',
                ]
            ).map((label, index) => (
              <label key={label}>
                <input
                  type="checkbox"
                  checked={checks[index]}
                  onChange={(e) => setChecks((v) => v.map((value, i) => (i === index ? e.target.checked : value)))}
                />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
        )}
        <label className="admin-review-field" data-field-size="text">
          <span>
            {vi ? 'Nội dung gửi người bán' : 'Feedback for the seller'} <span aria-hidden="true">*</span>
          </span>
          <textarea
            value={reason}
            maxLength={2000}
            required
            minLength={10}
            rows={3}
            placeholder={vi ? 'Ghi kết quả và lý do cụ thể…' : 'Explain your decision…'}
            onChange={(e) => setReason(e.target.value)}
          />
          <small>
            {vi
              ? 'Người bán sẽ thấy nội dung này. Tối thiểu 10 ký tự.'
              : 'Visible to the seller. At least 10 characters.'}
          </small>
        </label>
        {action === 'Approve' && (
          <label className="admin-review-field" data-field-size="text">
            <span>
              {vi ? 'Nguồn đối chiếu' : 'Verification sources'} <span aria-hidden="true">*</span>
            </span>
            <textarea
              value={sources}
              maxLength={4000}
              required
              minLength={10}
              rows={3}
              placeholder={vi ? 'Link tra cứu, đơn vị cấp và kết quả đối chiếu…' : 'Lookup URL, issuer and findings…'}
              onChange={(e) => setSources(e.target.value)}
            />
            <small>{vi ? 'Ghi chú nội bộ, tối thiểu 10 ký tự.' : 'Internal notes, at least 10 characters.'}</small>
          </label>
        )}
        {action === 'Approve' && !certificatesReady && (
          <p role="status">
            {vi
              ? 'L2 chờ kết quả đối chiếu có bằng chứng cho tất cả chứng chỉ. Kết quả kiểm tra cần được ghi trong 30 ngày gần nhất và còn hiệu lực.'
              : 'L2 requires evidence-backed source reviews for all certificates, checked within the last 30 days and still valid.'}
          </p>
        )}
        {error && <ToastNotice variant="error">{error}</ToastNotice>}
        <div className="admin-decision-footer">
          <p role="status">
            {canSubmit
              ? vi
                ? 'Đã đủ thông tin để ghi nhận.'
                : 'Ready to record your decision.'
              : (vi ? 'Cần hoàn tất: ' : 'Complete: ') +
                [
                  action === 'Approve' && checksDone < 3
                    ? vi
                      ? `${3 - checksDone} mục kiểm tra`
                      : `${3 - checksDone} checks`
                    : '',
                  !reasonReady ? (vi ? 'nội dung gửi người bán' : 'seller feedback') : '',
                  action === 'Approve' && !sourcesReady ? (vi ? 'nguồn đối chiếu' : 'source notes') : '',
                  action === 'Approve' && !certificatesReady
                    ? vi
                      ? 'xác minh chứng nhận'
                      : 'certificate reviews'
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </p>
          <button
            className="verification-decision-button"
            type="submit"
            disabled={busy || !canSubmit}
            data-action={action}
          >
            {busy ? (vi ? 'Đang ghi nhận…' : 'Saving…') : selectedOutcome.label}
          </button>
        </div>
      </fieldset>
    </form>
  )
}
