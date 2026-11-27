import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import type { AuthUser } from '../../auth/api/authApi'
import { getJson } from '../../../shared/api/client'
import {
  buyerCategories,
  buyerReturnPath,
  certificates,
  readBuyerOnboarding,
  saveBuyerOnboarding,
} from '../model/buyerOnboarding'
import type { BuyerProfile } from '../model/buyerOnboarding'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import CountryLookup from '../../../shared/components/forms/CountryLookup'
import CategoryMultiLookup from '../../../shared/components/forms/CategoryMultiLookup'
import ProductEmailRecipient from '../../catalog/components/ProductEmailRecipient'
import CodeLookup from '../../../shared/components/forms/CodeLookup'
import { countryRegion, findCountry } from '../../../shared/data/countries'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import '../styles/buyer-onboarding.css'
import OnboardingSaveStatus from '../components/OnboardingSaveStatus'
import OnboardingHeader from '../components/OnboardingHeader'
import OnboardingGuide from '../components/OnboardingGuide'
import { completeOnboarding, onboardingError, saveRemoteDraft, useOnboardingSave } from '../api/onboardingApi'

const companyFields = [
  'companyName',
  'country',
  'region',
  'companySize',
  'businessType',
  'website',
  'contactName',
  'contactEmail',
  'phone',
  'taxId',
  'registrationNumber',
  'businessAddress',
] as const
const sourcingFields = [
  'category',
  'productEmailOptIn',
  'specifications',
  'quantity',
  'frequency',
  'destination',
  'incoterm',
  'budget',
  'currency',
  'paymentTerms',
  'packaging',
  'sampleRequirements',
  'recipientName',
  'recipientPhone',
  'deliveryAddress',
  'postalCode',
] as const
const criteriaFields = [
  'verificationLevel',
  'requireVerifiedL3Scope',
  'certificates',
  'factoryAudit',
  'traceability',
  'otherCriteria',
] as const
const requiredFields = ['companyName', 'country', 'contactName', 'contactEmail', 'category', 'verificationLevel']
type StringField = Exclude<
  keyof BuyerProfile,
  'categories' | 'certificates' | 'factoryAudit' | 'traceability' | 'productEmailOptIn' | 'requireVerifiedL3Scope'
>
type ChoiceField = keyof typeof onboardingMessages.vi.choices

export default function BuyerOnboardingPage() {
  const { user } = useAuth()
  return user ? <BuyerOnboardingForm key={user.id} user={user} /> : null
}

function BuyerOnboardingForm({ user }: { user: AuthUser }) {
  const { locale } = useLocale()
  const copy = onboardingMessages[locale]
  const navigate = useNavigate()
  const location = useLocation()
  const editing = new URLSearchParams(location.search).get('edit') === '1'
  const [busy, setBusy] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [saved] = useState(() => readBuyerOnboarding(user))
  const [profile, setProfile] = useState(saved.profile)
  const [emailReady, setEmailReady] = useState(!saved.completed)
  const [emailLoadError, setEmailLoadError] = useState(false)
  const [emailAttempt, setEmailAttempt] = useState(0)
  const emailChanged = useRef(false)
  const [step, setStep] = useState(saved.step)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirmed, setConfirmed] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const topbar = useRef<HTMLDivElement>(null)
  const next = buyerReturnPath(new URLSearchParams(location.search).get('next')) ?? '/buyer'
  const remoteSave = useOnboardingSave(
    user.id,
    'Buyer',
    { profile, step, completed: false },
    !busy && (!saved.completed || editing),
  )
  const selectedLevel = copy.levels[Number(profile.verificationLevel) - 1]

  useEffect(() => {
    if (!saved.completed || !editing) return
    const controller = new AbortController()
    void getJson<{ enabled: boolean }>('/api/v1/product-emails', controller.signal)
      .then((settings) => {
        if (controller.signal.aborted) return
        // The active subscription overrides old draft values, including a later unsubscribe by email.
        if (!emailChanged.current) setProfile((current) => ({ ...current, productEmailOptIn: settings.enabled }))
        setEmailReady(true)
      })
      .catch(() => {
        if (!controller.signal.aborted) setEmailLoadError(true)
      })
    return () => controller.abort()
  }, [saved.completed, editing, emailAttempt])

  useEffect(() => {
    setStorageError(!saveBuyerOnboarding(user, { profile, step, completed: saved.completed }))
  }, [profile, step, user, saved.completed])
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    heading.current?.focus({ preventScroll: true })
  }, [step])
  useEffect(() => {
    const previous = document.title
    document.title = `${copy.steps[step]} | VYGO`
    return () => {
      document.title = previous
    }
  }, [copy, step])
  useEffect(() => {
    const element = topbar.current
    const root = element?.parentElement
    if (!element || !root) return
    const measure = () => root.style.setProperty('--buyer-topbar-height', `${element.getBoundingClientRect().height}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  if (saved.completed && !editing) return <Navigate to={next} replace />

  function update<Key extends keyof BuyerProfile>(key: Key, value: BuyerProfile[Key]) {
    setProfile((current) => ({ ...current, [key]: value }))
    setConfirmed(false)
    setErrors((current) => {
      const nextErrors = { ...current }
      delete nextErrors[key]
      delete nextErrors.confirm
      return nextErrors
    })
  }

  function selectCountry(code: string) {
    setProfile((current) => ({ ...current, country: code, region: countryRegion(code) }))
    setConfirmed(false)
    setErrors((current) => {
      const nextErrors = { ...current }
      delete nextErrors.country
      delete nextErrors.region
      delete nextErrors.confirm
      return nextErrors
    })
  }

  function validate(index: number) {
    const invalid: Record<string, string> = {}
    const fields = index === 0 ? companyFields : index === 1 ? sourcingFields : criteriaFields
    for (const key of fields) {
      const value = profile[key]
      if (key === 'category') {
        const categories = buyerCategories(profile)
        if (
          !categories.length ||
          categories.some((value) => !copy.choices.category.some(([code]) => code && code === value))
        )
          invalid.category = 'required'
      } else {
        if (requiredFields.includes(key) && (typeof value !== 'string' || !value.trim())) invalid[key] = 'required'
        if (
          key in copy.choices &&
          typeof value === 'string' &&
          value !== '' &&
          !copy.choices[key as ChoiceField].some(([code]) => code === value)
        )
          invalid[key] = 'required'
      }
    }
    if (index === 0) {
      if (!findCountry(profile.country)) invalid.country = 'invalidCountry'
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.contactEmail.trim())) invalid.contactEmail = 'invalidEmail'
      if (profile.website.trim()) {
        try {
          const url = new URL(profile.website.trim())
          if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) invalid.website = 'invalidUrl'
        } catch {
          invalid.website = 'invalidUrl'
        }
      }
    }
    if (
      index === 1 &&
      profile.quantity.trim() &&
      (!Number.isFinite(Number(profile.quantity)) ||
        Number(profile.quantity) <= 0 ||
        Number(profile.quantity) > 1_000_000_000)
    )
      invalid.quantity = 'invalidQuantity'
    if (index === 1 && !copy.choices.unit.some(([value]) => value === profile.unit)) invalid.unit = 'required'
    if (index === 2 && !['0', '1', '2', '3'].includes(profile.verificationLevel)) invalid.verificationLevel = 'required'
    return invalid
  }

  function focusError(invalid: Record<string, string>) {
    requestAnimationFrame(() => document.getElementById(`buyer-${Object.keys(invalid)[0]}`)?.focus())
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setSubmitError('')
    if (step < 3) {
      const invalid = validate(step)
      setErrors(invalid)
      if (Object.keys(invalid).length) {
        focusError(invalid)
        return
      }
      setStep((value) => value + 1)
      return
    }
    for (let index = 0; index < 3; index++) {
      const invalid = validate(index)
      if (Object.keys(invalid).length) {
        setStep(index)
        setErrors(invalid)
        focusError(invalid)
        return
      }
    }
    if (!confirmed) {
      setErrors({ confirm: 'confirmRequired' })
      focusError({ confirm: '' })
      return
    }
    if (!emailReady) {
      setStep(1)
      setSubmitError(
        locale === 'vi'
          ? 'Vui lòng tải lại lựa chọn nhận email trước khi hoàn tất.'
          : 'Please reload your email preference before completing your profile.',
      )
      return
    }
    setBusy(true)
    try {
      await completeOnboarding(
        user.id,
        'Buyer',
        { profile, step: 3, completed: false },
        undefined,
        !saved.completed || emailChanged.current ? { enabled: profile.productEmailOptIn, locale } : undefined,
      )
      saveBuyerOnboarding(user, { profile, step: 3, completed: true })
      void navigate('/buyer/matching', { replace: true, state: { onboardingComplete: 'Buyer' } })
    } catch (error) {
      setSubmitError(onboardingError(error, locale === 'vi'))
    } finally {
      setBusy(false)
    }
  }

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
  function displayValue(key: keyof BuyerProfile): string {
    if (key === 'category')
      return (
        buyerCategories(profile)
          .map((value) => copy.choices.category.find(([code]) => code === value)?.[1] ?? value)
          .join(', ') || copy.empty
      )
    const value = profile[key]
    if (typeof value === 'boolean') return value ? copy.yes : copy.no
    if (Array.isArray(value)) return value.length ? value.join(', ') : copy.noCertificates
    if (key === 'country') return findCountry(value)?.[locale] ?? copy.empty
    if (key === 'verificationLevel')
      return value === '0'
        ? locale === 'vi'
          ? 'Không yêu cầu cấp tối thiểu'
          : 'No minimum level'
        : copy.levels[Number(value) - 1]
          ? `L${value} · ${copy.levels[Number(value) - 1][0]}`
          : copy.empty
    if (key === 'quantity')
      return `${value} ${copy.choices.unit.find(([code]) => code === profile.unit)?.[1] ?? profile.unit}`
    if (key in copy.choices)
      return value ? (copy.choices[key as ChoiceField].find(([code]) => code === value)?.[1] ?? copy.empty) : copy.empty
    return value.trim() || copy.empty
  }

  return (
    <div className="buyer-onboarding">
      <a className="skip-link" href="#buyer-main">
        {locale === 'vi' ? 'Đến nội dung chính' : 'Skip to main content'}
      </a>
      <div className="buyer-topbar" ref={topbar}>
        <OnboardingHeader
          role="Buyer"
          disabled={busy}
          beforeLogout={() => saveRemoteDraft(user.id, 'Buyer', { profile, step, completed: saved.completed })}
        />
        <nav className="buyer-progress" aria-label={copy.eyebrow}>
          <ol>
            {copy.steps.map((title, index) => (
              <li
                key={title}
                className={index === step ? 'is-current' : index < step ? 'is-complete' : ''}
                aria-current={index === step ? 'step' : undefined}
              >
                <button
                  type="button"
                  aria-label={title}
                  disabled={index > step || busy}
                  onClick={() => {
                    setStep(index)
                    setErrors({})
                  }}
                >
                  <span className="buyer-step-number">
                    {index < step ? <OverviewIcon name="check" size={20} /> : index + 1}
                  </span>
                  <span className="buyer-step-label">{title}</span>
                  <span className="buyer-step-label-short" aria-hidden="true">
                    {copy.shortSteps[index]}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </div>
      <main id="buyer-main" className="buyer-main">
        <OnboardingGuide role="Buyer" step={step} />
        <section className="buyer-panel" aria-labelledby="buyer-title">
          <div className="buyer-panel-heading">
            <p className="buyer-eyebrow">
              {copy.step} {step + 1} / 4
            </p>
            <h1 id="buyer-title" ref={heading} tabIndex={-1}>
              <OverviewIcon name="document" size={24} />
              {copy.steps[step]}
            </h1>
            {step > 0 && <p>{copy.descriptions[step]}</p>}
          </div>
          <OnboardingSaveStatus {...remoteSave} />
          {submitError && <ToastNotice variant="error">{submitError}</ToastNotice>}
          {storageError && <ToastNotice variant="warning">{copy.storageError}</ToastNotice>}
          <form
            onSubmit={(event) => {
              void submit(event)
            }}
            noValidate
          >
            <fieldset disabled={busy} className="onboarding-form-fields">
              {step === 0 && (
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
              )}
              {step === 1 && (
                <div className="buyer-form-grid buyer-sourcing-grid">
                  <div className="buyer-field buyer-full buyer-category-field" data-field-size="standard">
                    {label('category')}
                    <CategoryMultiLookup
                      id="buyer-category"
                      values={buyerCategories(profile)}
                      onChange={(categories) => {
                        update('categories', categories)
                        update('category', categories[0] ?? '')
                      }}
                      invalid={Boolean(errors.category)}
                      describedBy={errors.category ? 'buyer-category-error' : undefined}
                    />
                    {fieldError('category')}
                  </div>
                  <div className="buyer-email-opt-in buyer-full">
                    <label htmlFor="buyer-product-email">
                      <input
                        id="buyer-product-email"
                        name="productEmailOptIn"
                        type="checkbox"
                        checked={profile.productEmailOptIn}
                        disabled={!emailReady}
                        onChange={(event) => {
                          emailChanged.current = true
                          update('productEmailOptIn', event.target.checked)
                        }}
                      />
                      <span>
                        {locale === 'vi'
                          ? 'Tôi đồng ý nhận email giới thiệu nông sản mới phù hợp với nhu cầu.'
                          : 'I agree to receive emails about new products matching my sourcing needs.'}
                      </span>
                    </label>
                    <ProductEmailRecipient />
                    {emailLoadError && (
                      <ToastNotice variant="error">
                        {locale === 'vi'
                          ? 'Chưa tải được lựa chọn nhận email.'
                          : 'Could not load your email preference.'}{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setEmailLoadError(false)
                            setEmailAttempt((value) => value + 1)
                          }}
                        >
                          {locale === 'vi' ? 'Thử lại' : 'Retry'}
                        </button>
                      </ToastNotice>
                    )}
                  </div>
                  {textarea('specifications')}
                  <div className="buyer-field" data-field-size="standard">
                    {label('quantity')}
                    <div className="buyer-quantity">
                      <input
                        id="buyer-quantity"
                        name="quantity"
                        type="number"
                        inputMode="decimal"
                        min="0.001"
                        max="1000000000"
                        step="any"
                        value={profile.quantity}
                        onChange={(event) => update('quantity', event.target.value)}
                        {...accessibility('quantity')}
                      />
                      <select
                        id="buyer-unit"
                        name="unit"
                        aria-label={copy.unit}
                        value={profile.unit}
                        onChange={(event) => update('unit', event.target.value)}
                        {...accessibility('unit')}
                      >
                        {copy.choices.unit.map(([code, text]) => (
                          <option key={code} value={code}>
                            {text}
                          </option>
                        ))}
                      </select>
                    </div>
                    {fieldError('quantity')}
                    {fieldError('unit')}
                  </div>
                  {select('frequency')}
                  {input('destination')}
                  {select('incoterm')}
                  {input('budget', 'text', true)}
                  <details className="buyer-full buyer-purchasing">
                    <summary>
                      <span className="buyer-purchasing-title">
                        {copy.purchasingDetails}
                        <span className="buyer-purchasing-optional">{copy.optional}</span>
                      </span>
                      <OverviewIcon name="chevron" size={16} />
                    </summary>
                    <div className="buyer-purchasing-body">
                      <p className="buyer-info">{copy.purchasingHint}</p>
                      <div className="buyer-form-grid">
                        {select('currency')}
                        {input('paymentTerms')}
                        {input('packaging')}
                        {input('sampleRequirements')}
                        {input('recipientName')}
                        {input('recipientPhone', 'tel')}
                        {input('deliveryAddress', 'text', true)}
                        {input('postalCode')}
                      </div>
                    </div>
                  </details>
                </div>
              )}
              {step === 2 && (
                <div className="buyer-criteria">
                  <div className="buyer-field buyer-level-field">
                    {label('verificationLevel')}
                    <CodeLookup
                      id="buyer-verificationLevel"
                      name="verificationLevel"
                      value={profile.verificationLevel}
                      onChange={(value) => update('verificationLevel', value)}
                      invalid={Boolean(errors.verificationLevel)}
                      describedBy={errors.verificationLevel ? 'buyer-verificationLevel-error' : undefined}
                      showLabelInInput
                      description={
                        profile.verificationLevel === '0'
                          ? locale === 'vi'
                            ? 'Xem tất cả nhà cung cấp, bao gồm hồ sơ tự khai L0.'
                            : 'View all suppliers, including self-declared L0 profiles.'
                          : (selectedLevel?.[1] ?? copy.levelHint)
                      }
                      choices={[
                        { value: '0', code: '0', label: locale === 'vi' ? 'Không yêu cầu' : 'No minimum level' },
                        ...copy.levelNames.map((name, index) => ({
                          value: String(index + 1),
                          code: `L${index + 1}`,
                          label: name,
                        })),
                      ]}
                      label={copy.verificationLevel}
                      placeholder={copy.levelCode}
                      emptyLabel={copy.levelPlaceholder}
                      lookupLabel={copy.levelLookup}
                      noResults={copy.levelNoResults}
                    />
                    {fieldError('verificationLevel')}
                  </div>
                  <div className="buyer-extra-criteria">
                    <label>
                      <input
                        type="checkbox"
                        name="requireVerifiedL3Scope"
                        checked={profile.requireVerifiedL3Scope}
                        onChange={(event) => update('requireVerifiedL3Scope', event.target.checked)}
                      />
                      <span>{copy.requireVerifiedL3Scope}</span>
                    </label>
                  </div>
                  <p className="buyer-info">
                    {locale === 'vi'
                      ? 'Mặc định ưu tiên phạm vi L3 phù hợp và vẫn gợi ý nhà cung cấp tại thị trường khác. Bật lựa chọn trên để chỉ nhận phạm vi L3 khớp nhu cầu.'
                      : 'Matching L3 scopes rank first; suppliers verified in other markets can still appear. Enable this option to require matching L3 coverage.'}
                  </p>
                  <fieldset className="buyer-option-group">
                    <legend>{copy.certificates}</legend>
                    <div className="buyer-certificates">
                      {certificates.map((certificate) => (
                        <label
                          key={certificate}
                          className={profile.certificates.includes(certificate) ? 'is-selected' : ''}
                        >
                          <input
                            type="checkbox"
                            name="certificates"
                            value={certificate}
                            checked={profile.certificates.includes(certificate)}
                            onChange={() =>
                              update(
                                'certificates',
                                profile.certificates.includes(certificate)
                                  ? profile.certificates.filter((value) => value !== certificate)
                                  : [...profile.certificates, certificate],
                              )
                            }
                          />
                          <span>{certificate}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="buyer-extra-criteria">
                    {(['factoryAudit', 'traceability'] as const).map((key) => (
                      <label key={key}>
                        <input
                          type="checkbox"
                          name={key}
                          checked={profile[key]}
                          onChange={(event) => update(key, event.target.checked)}
                        />
                        <span>{copy[key]}</span>
                      </label>
                    ))}
                  </div>
                  {textarea('otherCriteria')}
                  <p className="buyer-info">
                    <OverviewIcon name="shield" size={20} />
                    <span>{copy.criteriaNotice}</span>
                  </p>
                </div>
              )}
              {step === 3 && (
                <div className="buyer-review">
                  <div className="buyer-review-intro">
                    <span>
                      <OverviewIcon name="check" size={25} />
                    </span>
                    <div>
                      <h2>{copy.reviewTitle}</h2>
                      <p>{copy.reviewIntro}</p>
                    </div>
                  </div>
                  {[companyFields, sourcingFields, criteriaFields].map((fields, index) => (
                    <section className="buyer-review-section" key={index}>
                      <div className="buyer-review-heading">
                        <h2>{copy.steps[index]}</h2>
                        <button
                          type="button"
                          onClick={() => {
                            setStep(index)
                            setErrors({})
                          }}
                        >
                          {copy.edit}
                          <span className="buyer-sr-only">: {copy.steps[index]}</span>
                          <OverviewIcon name="arrow" size={16} />
                        </button>
                      </div>
                      <dl>
                        {fields.map((key) => (
                          <div key={key}>
                            <dt>{copy[key]}</dt>
                            <dd>{displayValue(key)}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ))}
                  <label className="buyer-confirm">
                    <input
                      id="buyer-confirm"
                      type="checkbox"
                      checked={confirmed}
                      onChange={(event) => {
                        setConfirmed(event.target.checked)
                        setErrors({})
                      }}
                      {...accessibility('confirm')}
                    />
                    <span>{copy.confirm}</span>
                  </label>
                  {fieldError('confirm')}
                </div>
              )}
              <div className="buyer-form-actions">
                <button
                  type="button"
                  className="buyer-back"
                  disabled={step === 0}
                  onClick={() => {
                    setStep((value) => value - 1)
                    setErrors({})
                  }}
                >
                  <OverviewIcon name="arrow" size={18} />
                  {copy.back}
                </button>
                <button type="submit" className="buyer-next">
                  {busy
                    ? locale === 'vi'
                      ? 'Đang lưu hồ sơ…'
                      : 'Saving profile…'
                    : step === 3
                      ? copy.finish
                      : copy.next}
                  <OverviewIcon name={step === 3 ? 'check' : 'arrow'} size={19} />
                </button>
              </div>
            </fieldset>
          </form>
        </section>
      </main>
      <footer className="buyer-footer">
        <OverviewIcon name="globe" size={19} />
        <span>{copy.footer}</span>
      </footer>
    </div>
  )
}
