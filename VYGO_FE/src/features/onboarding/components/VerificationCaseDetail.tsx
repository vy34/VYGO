import VerificationApprovalStamp from './VerificationApprovalStamp'
import EvidenceButton from './EvidenceButton'
import VerificationReviewForm from './VerificationReviewForm'
import CertificateReviewPanel from './CertificateReviewPanel'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { Locale } from '../../../shared/i18n/messages'
import type { VerificationCase } from '../api/onboardingApi'

type Props = {
  current: VerificationCase
  admin: boolean
  userId: string | undefined
  vi: boolean
  locale: Locale
  label: (status: string) => string
  onCaseSaved: (next: VerificationCase) => void
  onReviewed: () => void
}

/** Business details, submitted evidence and (for Admin) the review form of one verification case. */
export default function VerificationCaseDetail({
  current,
  admin,
  userId,
  vi,
  locale,
  label,
  onCaseSaved,
  onReviewed,
}: Props) {
  return (
    <article className="verification-detail" key={current.id + current.version}>
      <header
        className={`verification-detail-heading${current.status === 'Approved' ? ' verification-detail-heading--approved' : ''}`}
      >
        <div>
          <p className="verification-case-id">
            {vi ? 'Hồ sơ' : 'Case'} #{current.id.slice(0, 8).toUpperCase()}
            <span className="verification-requested-level">
              {vi ? 'Đề nghị cấp' : 'Requested'} L{current.requestedLevel}
            </span>
          </p>
          <h3>
            {admin
              ? current.companyName
              : current.requestedLevel >= 2
                ? current.snapshot.certificates
                    .map((c) => c.name.trim())
                    .filter(Boolean)
                    .join(' · ') || (vi ? 'Xác minh chứng nhận' : 'Certificate verification')
                : vi
                  ? 'Xác minh pháp lý'
                  : 'Legal verification'}
          </h3>
          <p className="verification-submitted-at">
            {vi ? 'Gửi ngày ' : 'Submitted '}
            {new Date(current.createdAt).toLocaleString(locale)}
          </p>
          <div className={`verification-case-state is-${current.status.toLowerCase()}`}>
            <strong>{label(current.status)}</strong>
          </div>
          {current.status === 'ChangesRequested' && (
            <p className="verification-change-note">
              {vi
                ? 'Cập nhật giấy tờ để bổ sung và gửi lại hồ sơ.'
                : 'Update your documents with the requested changes and resubmit.'}
            </p>
          )}
          {current.status === 'Approved' && <VerificationApprovalStamp level={current.requestedLevel} vi={vi} />}
        </div>
      </header>
      <div className={admin ? 'admin-review-layout' : undefined}>
        <div className={admin ? 'admin-review-evidence' : undefined}>
          <section className="verification-detail-section verification-business-section">
            <h4 className="verification-section-title">
              <span className="verification-section-number" aria-hidden="true">
                01
              </span>
              {vi ? 'Thông tin doanh nghiệp khi nộp hồ sơ' : 'Business details at submission'}
              <OverviewIcon name="briefcase" size={20} />
            </h4>
            <dl className="verification-meta verification-facts">
              <div data-field-size="text">
                <dt>{vi ? 'Doanh nghiệp' : 'Business'}</dt>
                <dd>{current.companyName}</dd>
              </div>
              <div data-field-size="code">
                <dt>{vi ? 'Mã số thuế' : 'Tax ID'}</dt>
                <dd>{current.snapshot.company.taxId || '—'}</dd>
              </div>
              <div data-field-size="text">
                <dt>{vi ? 'Địa chỉ trụ sở' : 'Registered address'}</dt>
                <dd>{current.snapshot.company.address || '—'}</dd>
              </div>
              {current.requestedLevel === 1 && current.validUntil && (
                <div data-field-size="short">
                  <dt>{vi ? 'Hiệu lực đến' : 'Evidence valid until'}</dt>
                  <dd>{new Date(current.validUntil).toLocaleDateString(locale, { timeZone: 'UTC' })}</dd>
                </div>
              )}
            </dl>
          </section>
          <section className="verification-detail-section">
            <h4 className="verification-section-title">
              <span className="verification-section-number" aria-hidden="true">
                02
              </span>
              {vi
                ? current.requestedLevel >= 2
                  ? 'Chứng nhận & tài liệu'
                  : 'Tài liệu pháp lý'
                : current.requestedLevel >= 2
                  ? 'Certificates & documents'
                  : 'Legal documents'}
              <OverviewIcon name={current.requestedLevel >= 2 ? 'award' : 'document'} size={20} />
            </h4>
            <div className="verification-evidence-list">
              {(current.requestedLevel === 1 || (admin && current.snapshot.license)) && (
                <div className="verification-evidence verification-evidence-card">
                  <div className="verification-attachment-row">
                    <span>{vi ? 'Giấy đăng ký khi nộp hồ sơ' : 'Registration at submission'}</span>
                    <div>
                      {current.snapshot.license ? (
                        <EvidenceButton
                          file={current.snapshot.license}
                          title={vi ? 'Giấy tờ pháp lý doanh nghiệp' : 'Business legal document'}
                        />
                      ) : (
                        <p>{vi ? 'Chưa có tài liệu đính kèm.' : 'No document attached.'}</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
              {current.requestedLevel >= 2 &&
                current.snapshot.certificates.map((c) => (
                  <div className="verification-evidence verification-evidence-card" key={c.id}>
                    {(admin || current.snapshot.certificates.length > 1) && (
                      <h4>
                        <OverviewIcon name="award" size={17} />
                        {c.name || (vi ? 'Chứng nhận chưa có tên' : 'Unnamed certificate')}
                      </h4>
                    )}
                    <dl className="verification-facts">
                      <div data-field-size="code">
                        <dt>{vi ? 'Số khai báo' : 'Declared number'}</dt>
                        <dd>{c.number || '—'}</dd>
                      </div>
                      <div data-field-size="text">
                        <dt>{vi ? 'Đơn vị cấp' : 'Issuer'}</dt>
                        <dd>{c.issuer || '—'}</dd>
                      </div>
                      <div data-field-size="text">
                        <dt>{vi ? 'Phạm vi khai báo' : 'Declared scope'}</dt>
                        <dd>{c.scope || '—'}</dd>
                      </div>
                      <div data-field-size="short">
                        <dt>{vi ? 'Hạn khai báo' : 'Declared expiry'}</dt>
                        <dd>
                          {c.noExpiry
                            ? vi
                              ? 'Không ghi ngày hết hạn'
                              : 'No expiry date'
                            : c.expiry
                              ? new Date(c.expiry).toLocaleDateString(locale, { timeZone: 'UTC' })
                              : '—'}
                        </dd>
                      </div>
                    </dl>
                    <div className="verification-attachment-row">
                      <span>{vi ? 'Tệp chứng nhận' : 'Certificate file'}</span>
                      <div>
                        {c.file ? (
                          <EvidenceButton file={c.file} title={c.name || (vi ? 'Chứng nhận' : 'Certificate')} />
                        ) : (
                          <p>{vi ? 'Chưa có tài liệu đính kèm.' : 'No document attached.'}</p>
                        )}
                      </div>
                    </div>
                    <CertificateReviewPanel
                      current={current}
                      certificate={c}
                      userId={userId ?? ''}
                      admin={admin}
                      onSaved={onCaseSaved}
                    />
                  </div>
                ))}
            </div>
          </section>
        </div>
        {admin &&
          (current.status === 'Submitted' || current.status === 'Approved') &&
          current.snapshot.license?.id.split('/')[0] !== userId && (
            <VerificationReviewForm current={current} onSaved={onReviewed} />
          )}
      </div>
    </article>
  )
}
