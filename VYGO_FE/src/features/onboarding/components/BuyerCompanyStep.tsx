import CountryLookup from '../../../shared/components/forms/CountryLookup'
import type { BuyerProfile } from '../model/buyerOnboarding'
import type { OnboardingCopy } from '../model/buyerOnboardingForm'
import type { BuyerFieldKit } from './buyerFieldKit'

type Props = {
  fields: BuyerFieldKit
  profile: BuyerProfile
  errors: Record<string, string>
  copy: OnboardingCopy
  selectCountry: (code: string) => void
}

/** Step 1: company identity and contact. */
export default function BuyerCompanyStep({ fields, profile, errors, copy, selectCountry }: Props) {
  const { input, select, fieldError } = fields
  return (
    <div className="buyer-form-grid">
      {input('companyName', 'text', true)}
      <div className="buyer-field" data-field-size="standard">
        <label id="buyer-country-label" htmlFor="buyer-country">
          {copy.country}
          <span className="form-required" aria-hidden="true">
            *
          </span>
        </label>
        <CountryLookup
          id="buyer-country"
          value={profile.country}
          onChange={selectCountry}
          placeholder={copy.placeholders.country}
          noResults={copy.countryNoResults}
          clearLabel={copy.clearCountry}
          invalid={Boolean(errors.country)}
          describedBy={errors.country ? 'buyer-country-error' : undefined}
        />
        {fieldError('country')}
      </div>
      {select('region')}
      {select('companySize')}
      {select('businessType')}
      {input('website', 'url')}
      {input('phone', 'tel')}
      {input('contactName')}
      {input('contactEmail', 'email')}
      {input('taxId')}
      {input('registrationNumber')}
      {input('businessAddress', 'text', true)}
    </div>
  )
}
