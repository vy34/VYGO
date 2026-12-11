import VerificationApprovalStamp from './VerificationApprovalStamp'
import type { Locale } from '../../../shared/i18n/messages'
import type { L3Detail } from '../api/l3Api'

type Props = {
  detail: L3Detail
  approvalPreview: boolean
  previewStateText: string
  stateText: (state: string) => string
  vi: boolean
  locale: Locale
}

/** Case number, last update and current state of an L3 application. */
export default function L3DetailHeader({ detail, approvalPreview, previewStateText, stateText, vi, locale }: Props) {
  const updatedAt = detail.updatedAt && Number.isFinite(Date.parse(detail.updatedAt)) ? detail.updatedAt : undefined
  return (
    <header
      className={`verification-detail-heading${detail.state === 'Approved' ? ' verification-detail-heading--approved' : ''}`}
    >
      <div>
        <p className="verification-case-id">
          {vi ? 'Hồ sơ' : 'Case'} #{detail.id.slice(0, 8).toUpperCase()}
          <span className="verification-requested-level">{vi ? 'Đề nghị cấp L3' : 'Requested L3'}</span>
        </p>
        <h3>{vi ? 'Xác minh giao dịch' : 'Trade verification'}</h3>
        {updatedAt && (
          <p className="verification-submitted-at">
            {vi ? 'Cập nhật ' : 'Updated '}
            <time dateTime={updatedAt}>{new Date(updatedAt).toLocaleString(locale)}</time>
          </p>
        )}
        <div className={`verification-case-state is-${approvalPreview ? 'approved' : detail.state.toLowerCase()}`}>
          <strong>{approvalPreview ? previewStateText : stateText(detail.state)}</strong>
        </div>
        {detail.state === 'Approved' && <VerificationApprovalStamp level={3} vi={vi} />}
      </div>
    </header>
  )
}
