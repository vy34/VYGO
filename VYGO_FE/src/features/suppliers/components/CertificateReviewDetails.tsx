import { useState } from 'react'
import type { VerificationCase } from '../../onboarding/api/onboardingApi'
import type { SellerCertificate } from '../../onboarding/model/sellerOnboarding'
import { useSellerFileUrl } from '../../onboarding/hooks/useSellerFileUrl'
import DocumentPreview from '../../onboarding/components/DocumentPreview'
import SellerCertificateDialog from '../../onboarding/components/SellerCertificateDialog'
import { certificateOutcome } from '../../onboarding/model/certificateVerification'
import { certificateHistory, certificateStates } from '../model/certificateRegister'
import type { CertificateState } from '../model/certificateRegister'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'

const reviewLabels: Record<string, [string, string]> = {
  Submitted: ['Chờ thẩm định', 'Awaiting review'],
  Approved: ['Đã duyệt', 'Approved'],
  ChangesRequested: ['Cần bổ sung', 'Changes requested'],
  Rejected: ['Bị từ chối', 'Rejected'],
  Expired: ['Hết hiệu lực', 'Expired'],
  Revoked: ['Đã thu hồi', 'Revoked'],
  Superseded: ['Đã thay thế', 'Superseded'],
  Withdrawn: ['Đã rút', 'Withdrawn'],
  Approve: ['Phê duyệt', 'Approved'],
  Reject: ['Từ chối', 'Rejected'],
  RequestChanges: ['Yêu cầu bổ sung', 'Changes requested'],
  Revoke: ['Thu hồi', 'Revoked'],
  Expire: ['Hết hiệu lực', 'Expired'],
}

function CertificateFile({ certificate, userId }: { certificate: SellerCertificate; userId: string }) {
  const { locale } = useLocale()
  const { url, missing } = useSellerFileUrl(userId, certificate.file)
  const [preview, setPreview] = useState(false)
  const file = certificate.file
  if (!file) return null
  return (
    <>
      <button type="button" className="sp-certificate-file-button" disabled={!url} onClick={() => setPreview(true)}>
        <OverviewIcon name="document" size={22} />
        <span>
          <strong>{file.name}</strong>
          <small>
            {missing
              ? locale === 'vi'
                ? 'Không tải được tệp'
                : 'File unavailable'
              : locale === 'vi'
                ? 'Xem bản gốc'
                : 'View original'}
          </small>
        </span>
        <OverviewIcon name="eye" size={18} />
      </button>
      {preview && url && (
        <DocumentPreview url={url} name={file.name} type={file.type} onClose={() => setPreview(false)} />
      )}
    </>
  )
}

export default function CertificateReviewDetails({
  certificate,
  state,
  cases,
  userId,
  onClose,
}: {
  certificate: SellerCertificate
  state: CertificateState
  cases: VerificationCase[]
  userId: string
  onClose: () => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const index = vi ? 0 : 1
  const history = certificateHistory(certificate, cases)
  return (
    <SellerCertificateDialog
      initial={certificate}
      userId={userId}
      editing={false}
      viewing
      onClose={onClose}
      onSave={() => {}}
      onStorageError={() => {}}
      status={<span className={`sp-certificate-status is-${state}`}>{certificateStates[state][index]}</span>}
      filePreview={
        certificate.file ? (
          <CertificateFile key={certificate.file.id} certificate={certificate} userId={userId} />
        ) : undefined
      }
    >
      <details className="sp-certificate-review-history">
        <summary>
          {vi ? 'Lịch sử thẩm định' : 'Review history'}
          <span>{history.length}</span>
        </summary>
        {!history.length && (
          <p>{vi ? 'Chứng nhận chưa được gửi thẩm định.' : 'This certificate has not been submitted.'}</p>
        )}
        <ol>
          {history.map((record) => {
            const submitted = record.snapshot.certificates.find((c) => c.id === certificate.id)!
            const outcome = record.certificateStatuses?.find((c) => c.certificateId === certificate.id)
            return (
              <li key={record.id}>
                <strong>
                  {vi ? 'Gửi hồ sơ' : 'Submitted'} · <time>{new Date(record.createdAt).toLocaleString(locale)}</time>
                </strong>
                <p>{reviewLabels[record.status]?.[index] || record.status}</p>
                {outcome && (
                  <p>
                    {certificateOutcome(outcome.outcome, vi)} · {new Date(outcome.checkedAt).toLocaleString(locale)}
                  </p>
                )}
                {record.decisions.map((decision, i) => (
                  <div className="sp-certificate-decision" key={i}>
                    <strong>{reviewLabels[decision.action]?.[index] || decision.action}</strong> ·{' '}
                    <time>{new Date(decision.createdAt).toLocaleString(locale)}</time>
                    <p>{decision.reason}</p>
                  </div>
                ))}
                <details>
                  <summary>{vi ? 'Thông tin đã nộp' : 'Submitted information'}</summary>
                  <p>
                    {submitted.name} · {submitted.number} · {submitted.issuer}
                  </p>
                  <p>{submitted.scope}</p>
                  <CertificateFile certificate={submitted} userId={userId} />
                </details>
              </li>
            )
          })}
        </ol>
      </details>
    </SellerCertificateDialog>
  )
}
