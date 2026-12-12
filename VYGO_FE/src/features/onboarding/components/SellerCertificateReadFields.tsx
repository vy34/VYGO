import { formatCalendarDate } from '../../../shared/i18n/calendarDate'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { sellerOnboardingMessages } from '../i18n/sellerOnboardingMessages'
import type { SellerCertificate } from '../model/sellerOnboarding'

export type CertificateReadField = 'name' | 'number' | 'issuer' | 'scope' | 'expiry'

export default function SellerCertificateReadFields({
  certificate,
  fillingField,
}: {
  certificate: SellerCertificate
  fillingField?: CertificateReadField
}) {
  const { locale } = useLocale()
  const copy = sellerOnboardingMessages[locale]
  const expiry = certificate.noExpiry ? copy.certificateNoExpiry : formatCalendarDate(certificate.expiry, locale)

  return (
    <div className="seller-form-grid">
      {(['name', 'number', 'issuer', 'scope', 'expiry'] as const).map((key) => {
        const id = `certificate-${certificate.id}-${key}`
        const size = key === 'number' ? 'code' : key === 'expiry' && !certificate.noExpiry ? 'short' : 'text'
        const value = key === 'expiry' ? expiry : certificate[key]
        return (
          <div key={key} className="seller-field" data-field-size={size}>
            <label htmlFor={id}>{key === 'name' ? copy.certificateName : copy[key]}</label>
            <output
              id={id}
              className="certificate-read-value"
              data-filling={key === fillingField || undefined}
              aria-live="off"
            >
              {value}
            </output>
          </div>
        )
      })}
    </div>
  )
}
