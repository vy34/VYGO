import { useLocale } from '../../../shared/i18n/LocaleProvider'
import type { SellerOnboarding } from '../model/sellerOnboarding'
import { sellerVerificationLevel } from '../model/sellerOnboarding'

export default function SellerVerificationSummary({
  draft,
  trustLevel = 0,
}: {
  draft: SellerOnboarding
  trustLevel?: number
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const certificateFiles = draft.certificates.filter((certificate) => certificate.file).length
  const granted = trustLevel > 0
  const level = sellerVerificationLevel(draft)
  const estimatedTitle =
    level === '2'
      ? vi
        ? 'L2 · Dự kiến'
        : 'L2 · Estimated'
      : level === '1'
        ? vi
          ? 'L1 · Dự kiến'
          : 'L1 · Estimated'
        : vi
          ? 'L0 · Chưa xác minh'
          : 'L0 · Unverified'
  const note =
    level === '2'
      ? vi
        ? 'L1 chờ Admin duyệt giấy tờ · L2 chờ duyệt chứng nhận.'
        : 'L1 awaits legal document approval · L2 awaits certificate approval.'
      : level === '1'
        ? vi
          ? 'Chờ Admin đối chiếu giấy tờ và phê duyệt L1.'
          : 'L1 requires Admin document review and approval.'
        : vi
          ? 'Có thể hoàn tất ngay và bổ sung giấy tờ sau.'
          : 'Complete now and add documents later.'
  const label = granted
    ? (vi ? 'Cấp xác minh hiện tại' : 'Current verification level')
    : (vi ? 'Cấp độ hồ sơ dự kiến' : 'Estimated profile level')
  return (
    <aside className="seller-verification-summary" aria-label={label}>
      <span className="seller-verification-summary-seal" aria-hidden="true">
        L{granted ? trustLevel : level}
      </span>
      <div className="seller-verification-summary-copy">
        <span className="seller-verification-summary-label">{vi ? 'Dấu ấn tin cậy' : 'A mark of trust'}</span>
        <div className="seller-verification-summary-title">
          {granted ? `L${trustLevel} · ${vi ? 'Đã cấp' : 'Granted'}` : estimatedTitle}
        </div>
        {!granted && <p>{note}</p>}
      </div>
      <dl className="seller-verification-summary-counts">
        <div>
          <dt>{vi ? 'Giấy tờ pháp lý' : 'Legal documents'}</dt>
          <dd>{draft.license ? '01' : '00'}</dd>
        </div>
        <div>
          <dt>{vi ? 'Chứng nhận' : 'Certificates'}</dt>
          <dd>{String(certificateFiles).padStart(2, '0')}</dd>
        </div>
      </dl>
    </aside>
  )
}
