import { useState } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'
import { sellerOnboardingMessages } from '../i18n/sellerOnboardingMessages'
import type { SellerCertificate } from '../model/sellerOnboarding'
import { useSellerFileUrl } from '../hooks/useSellerFileUrl'

export default function SellerCertificateCard({
  userId,
  certificate,
  index,
  approved = false,
  onView,
  onEdit,
  onRemove,
}: {
  userId: string
  certificate: SellerCertificate
  index: number
  approved?: boolean
  onView: () => void
  onEdit: () => void
  onRemove: () => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const copy = sellerOnboardingMessages[locale]
  const { missing } = useSellerFileUrl(userId, certificate.file)
  const [today] = useState(() => {
    const date = new Date()
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  })
  const name = certificate.name || `${copy.certificateName} ${index + 1}`
  const expiry = formatCalendarDate(certificate.expiry, locale)
  const expired = !approved && !!expiry && certificate.expiry < today
  const complete = !!(
    certificate.name.trim() &&
    certificate.number.trim() &&
    certificate.issuer.trim() &&
    certificate.scope.trim() &&
    certificate.file &&
    (expiry || certificate.noExpiry) &&
    !missing
  )
  const state = approved ? 'current' : expired ? 'expired' : complete ? 'pending' : 'incomplete'
  const stateLabel = approved
    ? vi
      ? 'Đã cấp L2'
      : 'L2 granted'
    : expired
      ? vi
        ? 'Hết hạn theo khai báo'
        : 'Declared expired'
      : complete
        ? vi
          ? 'Chờ xác minh'
          : 'Awaiting verification'
        : vi
          ? 'Chưa đủ thông tin'
          : 'Incomplete'
  const file = certificate.file

  return (
    <article className="seller-certificate seller-certificate-card" aria-label={name}>
      <span className="seller-certificate-emblem" aria-hidden="true">
        <OverviewIcon name="award" size={25} />
      </span>
      <div className="seller-certificate-card-title">
        <strong className="seller-certificate-name">{name}</strong>
        <span className={`seller-certificate-state is-${state}`}>{stateLabel}</span>
      </div>
      <div className="seller-certificate-tools">
        <button
          type="button"
          className="seller-icon-button seller-certificate-preview"
          onClick={onView}
          aria-label={`${copy.preview}: ${file?.name ?? name}`}
          title={copy.preview}
        >
          <OverviewIcon name="eye" size={18} />
        </button>
        {!approved && (
          <button
            type="button"
            className="seller-icon-button seller-certificate-remove"
            onClick={onRemove}
            aria-label={`${copy.remove}: ${name}`}
            title={copy.remove}
          >
            <OverviewIcon name="trash" size={18} />
          </button>
        )}
      </div>
      <p className={`seller-certificate-validity${expired ? ' is-expired' : ''}`}>
        <span>
          {vi ? 'Hạn khai báo' : 'Declared expiry'}:{' '}
          {certificate.noExpiry ? (
            vi ? (
              'Không ghi ngày hết hạn'
            ) : (
              'No expiry date'
            )
          ) : expiry ? (
            <time dateTime={certificate.expiry}>{expiry}</time>
          ) : (
            copy.empty
          )}
        </span>
      </p>
      {!approved && (!file || missing) && (
        <button type="button" className="seller-certificate-file-link" onClick={onEdit}>
          {missing ? copy.fileMissing : copy.selectFile}
        </button>
      )}
    </article>
  )
}
