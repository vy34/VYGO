import type { Locale } from '../../../shared/i18n/messages'
import { sellerBusinessTypes } from '../model/sellerOnboarding'
import type { SellerCompany } from '../model/sellerOnboarding'
import type { SellerOnboardingCopy } from '../model/sellerOnboardingForm'
import SellerFieldError from './SellerFieldError'

type Props = {
  company: SellerCompany
  errors: Record<string, string>
  copy: SellerOnboardingCopy
  locale: Locale
  currentYear: number
  changeCompany: (key: keyof SellerCompany, value: string) => void
}

/** Step 1: company identity, tax ID and contact. */
export default function SellerCompanyStep({ company, errors, copy, locale, currentYear, changeCompany }: Props) {
  const farmer = company.businessType === 'farmer'
  function companyInput(key: keyof SellerCompany, full = false) {
    return (
      <div
        className={`seller-field${full ? ' seller-full' : ''}`}
        data-field-size={
          key === 'taxId'
            ? 'code'
            : key === 'foundedYear'
              ? 'short'
              : key === 'companyName' || key === 'address' || key === 'website'
                ? 'text'
                : 'standard'
        }
      >
        <label htmlFor={`seller-${key}`}>
          {copy[key]}
          {key !== 'website' && !(key === 'taxId' && farmer) && (
            <span className="form-required" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {key === 'businessType' ? (
          <select
            id={`seller-${key}`}
            required
            value={company[key]}
            aria-invalid={Boolean(errors[key])}
            aria-describedby={errors[key] ? `seller-${key}-error` : undefined}
            onChange={(e) => changeCompany(key, e.target.value)}
          >
            <option value="">{copy.choose}</option>
            {sellerBusinessTypes.map((type) => (
              <option key={type[0]} value={type[0]}>
                {type[locale === 'vi' ? 1 : 2]}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={`seller-${key}`}
            name={key}
            type={
              key === 'contactEmail' ? 'email' : key === 'website' ? 'url' : key === 'foundedYear' ? 'number' : 'text'
            }
            value={company[key]}
            required={key !== 'website' && !(key === 'taxId' && farmer)}
            maxLength={key === 'address' || key === 'website' ? 500 : key === 'contactEmail' ? 254 : 200}
            min={key === 'foundedYear' ? 1800 : undefined}
            max={key === 'foundedYear' ? currentYear : undefined}
            autoComplete={
              key === 'companyName'
                ? 'organization'
                : key === 'contactEmail'
                  ? 'email'
                  : key === 'website'
                    ? 'url'
                    : key === 'address'
                      ? 'street-address'
                      : undefined
            }
            aria-invalid={Boolean(errors[key])}
            aria-describedby={errors[key] ? `seller-${key}-error` : undefined}
            onChange={(e) => changeCompany(key, e.target.value)}
          />
        )}
        <SellerFieldError name={key} errors={errors} copy={copy} />
      </div>
    )
  }
  return (
    <div className="seller-form-grid seller-company-grid">
      {companyInput('companyName', true)}
      {companyInput('businessType')}
      {companyInput('taxId')}
      {companyInput('foundedYear')}
      {companyInput('province')}
      {companyInput('address', true)}
      {companyInput('website')}
      {companyInput('contactEmail')}
    </div>
  )
}
