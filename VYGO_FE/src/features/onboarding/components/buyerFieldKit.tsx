import type { BuyerProfile } from '../model/buyerOnboarding'
import { requiredFields, type ChoiceField, type OnboardingCopy, type StringField } from '../model/buyerOnboardingForm'

type Options = {
  profile: BuyerProfile
  errors: Record<string, string>
  copy: OnboardingCopy
  update: <Key extends keyof BuyerProfile>(key: Key, value: BuyerProfile[Key]) => void
}

/** Label, error and input renderers shared by the buyer onboarding steps. */
export function buyerFieldKit({ profile, errors, copy, update }: Options) {
  const fieldError = (key: string) =>
    errors[key] && (
      <span className="buyer-field-error" id={`buyer-${key}-error`}>
        {
          copy[
            errors[key] as
              'required' | 'invalidCountry' | 'invalidEmail' | 'invalidUrl' | 'invalidQuantity' | 'confirmRequired'
          ]
        }
      </span>
    )
  const label = (key: StringField) => (
    <label htmlFor={`buyer-${key}`}>
      {copy[key]}
      {requiredFields.includes(key) && (
        <span className="form-required" aria-hidden="true">
          *
        </span>
      )}
    </label>
  )
  const accessibility = (key: string) => ({
    'aria-invalid': Boolean(errors[key]),
    'aria-describedby': errors[key] ? `buyer-${key}-error` : undefined,
  })
  function input(key: StringField, type = 'text', full = false) {
    const autocomplete: Partial<Record<StringField, string>> = {
      companyName: 'organization',
      country: 'country-name',
      website: 'url',
      contactName: 'name',
      contactEmail: 'email',
      phone: 'tel',
    }
    return (
      <div
        className={`buyer-field${full ? ' buyer-full' : ''}`}
        data-field-size={
          [
            'companyName',
            'contactName',
            'website',
            'destination',
            'businessAddress',
            'recipientName',
            'deliveryAddress',
            'paymentTerms',
            'packaging',
            'sampleRequirements',
          ].includes(key)
            ? 'text'
            : ['taxId', 'registrationNumber', 'postalCode'].includes(key)
              ? 'code'
              : key === 'budget'
                ? 'short'
                : 'standard'
        }
      >
        {label(key)}
        <input
          id={`buyer-${key}`}
          name={key}
          type={type}
          value={profile[key]}
          autoComplete={autocomplete[key]}
          maxLength={key === 'website' ? 500 : key === 'contactEmail' ? 254 : 200}
          required={requiredFields.includes(key)}
          onChange={(event) => update(key, event.target.value)}
          {...accessibility(key)}
        />
        {fieldError(key)}
      </div>
    )
  }
  function select(key: ChoiceField, full = false) {
    return (
      <div className={`buyer-field${full ? ' buyer-full' : ''}`} data-field-size="standard">
        {label(key)}
        <select
          id={`buyer-${key}`}
          name={key}
          value={profile[key]}
          required={requiredFields.includes(key)}
          onChange={(event) => update(key, event.target.value)}
          {...accessibility(key)}
        >
          {copy.choices[key].map(([value, text]) => (
            <option key={value} value={value} disabled={!value && key !== 'frequency'}>
              {text}
            </option>
          ))}
        </select>
        {fieldError(key)}
      </div>
    )
  }
  function textarea(key: 'specifications' | 'otherCriteria') {
    return (
      <div className="buyer-field buyer-full" data-field-size="text">
        {label(key)}
        <textarea
          id={`buyer-${key}`}
          name={key}
          rows={key === 'specifications' ? 1 : 2}
          value={profile[key]}
          maxLength={2000}
          onChange={(event) => update(key, event.target.value)}
        />
      </div>
    )
  }
  return { fieldError, label, accessibility, input, select, textarea }
}

export type BuyerFieldKit = ReturnType<typeof buyerFieldKit>
