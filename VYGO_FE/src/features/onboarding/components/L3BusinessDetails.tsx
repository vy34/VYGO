import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { L3Detail } from '../api/l3Api'
import { l3RenewalDue } from '../model/l3Workspace'

type Props = { detail: L3Detail; vi: boolean; locale: string; observedAt: number }

/** Section 01 of the seller's L3 application: legal identity, validity and granted scope. */
export default function L3BusinessDetails({ detail, vi, locale, observedAt }: Props) {
  return (
    <>
      <section className="verification-detail-section verification-business-section">
        <h4 className="verification-section-title">
          <span className="verification-section-number" aria-hidden="true">
            01
          </span>
          {vi ? 'Thông tin doanh nghiệp' : 'Business details'}
          <OverviewIcon name="briefcase" size={20} />
        </h4>
        <dl className="verification-facts">
          <div data-field-size="text">
            <dt>{vi ? 'Doanh nghiệp' : 'Business'}</dt>
            <dd>{detail.legalIdentity?.companyName || detail.companyName}</dd>
          </div>
          {detail.legalIdentity && (
            <>
              <div data-field-size="code">
                <dt>{vi ? 'Mã số thuế' : 'Tax ID'}</dt>
                <dd>{detail.legalIdentity.taxId}</dd>
              </div>
              <div data-field-size="text">
                <dt>{vi ? 'Địa chỉ' : 'Address'}</dt>
                <dd>{detail.legalIdentity.address}</dd>
              </div>
            </>
          )}
          {detail.validUntil && (
            <div data-field-size="short">
              <dt>{vi ? 'Hiệu lực đến' : 'Valid until'}</dt>
              <dd>{new Date(detail.validUntil).toLocaleDateString(locale, { timeZone: 'UTC' })}</dd>
            </div>
          )}
          {detail.grantedScope && (
            <div data-field-size="text">
              <dt>{vi ? 'Phạm vi đã cấp' : 'Granted scope'}</dt>
              <dd>{detail.grantedScope}</dd>
            </div>
          )}
        </dl>
      </section>
      {l3RenewalDue(detail, observedAt) && (
        <p className="l3-submission-status" role="status">
          {vi
            ? 'Phạm vi này sắp hết hiệu lực. Tạo bản gia hạn và cung cấp bằng chứng giao dịch cập nhật; các phạm vi khác giữ thời hạn riêng.'
            : 'This scope expires soon. Create a renewal with updated trade evidence; other scopes retain their own expiry dates.'}
        </p>
      )}
    </>
  )
}
