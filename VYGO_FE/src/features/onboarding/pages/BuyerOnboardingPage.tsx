import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import type { AuthUser } from '../../auth/api/authApi'
import { productEmailsApi } from '../../catalog/api/productEmailsApi'
import { buyerReturnPath, readBuyerOnboarding, saveBuyerOnboarding } from '../model/buyerOnboarding'
import type { BuyerProfile } from '../model/buyerOnboarding'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import BuyerCompanyStep from '../components/BuyerCompanyStep'
import BuyerSourcingStep from '../components/BuyerSourcingStep'
import BuyerCriteriaStep from '../components/BuyerCriteriaStep'
import BuyerReviewStep from '../components/BuyerReviewStep'
import BuyerProgressNav from '../components/BuyerProgressNav'
import { buyerFieldKit } from '../components/buyerFieldKit'
import { validateBuyerStep } from '../model/buyerOnboardingForm'
import { countryRegion } from '../../../shared/data/countries'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import '../styles/buyer-onboarding.css'
import OnboardingSaveStatus from '../components/OnboardingSaveStatus'
import OnboardingHeader from '../components/OnboardingHeader'
import OnboardingGuide from '../components/OnboardingGuide'
import { completeOnboarding, onboardingError, saveRemoteDraft, useOnboardingSave } from '../api/onboardingApi'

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

  useEffect(() => {
    if (!saved.completed || !editing) return
    const controller = new AbortController()
    void productEmailsApi
      .settings(controller.signal)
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

  const validate = (index: number) => validateBuyerStep(profile, index, copy)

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

  const fields = buyerFieldKit({ profile, errors, copy, update })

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
        <BuyerProgressNav
          copy={copy}
          step={step}
          busy={busy}
          onSelect={(index) => {
            setStep(index)
            setErrors({})
          }}
        />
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
                <BuyerCompanyStep
                  fields={fields}
                  profile={profile}
                  errors={errors}
                  copy={copy}
                  selectCountry={selectCountry}
                />
              )}
              {step === 1 && (
                <BuyerSourcingStep
                  fields={fields}
                  profile={profile}
                  errors={errors}
                  copy={copy}
                  locale={locale}
                  update={update}
                  emailReady={emailReady}
                  emailLoadError={emailLoadError}
                  onEmailOptIn={(enabled) => {
                    emailChanged.current = true
                    update('productEmailOptIn', enabled)
                  }}
                  onRetryEmail={() => {
                    setEmailLoadError(false)
                    setEmailAttempt((value) => value + 1)
                  }}
                />
              )}
              {step === 2 && (
                <BuyerCriteriaStep
                  fields={fields}
                  profile={profile}
                  errors={errors}
                  copy={copy}
                  locale={locale}
                  update={update}
                />
              )}
              {step === 3 && (
                <BuyerReviewStep
                  fields={fields}
                  profile={profile}
                  copy={copy}
                  locale={locale}
                  confirmed={confirmed}
                  onConfirmChange={(checked) => {
                    setConfirmed(checked)
                    setErrors({})
                  }}
                  onEdit={(index) => {
                    setStep(index)
                    setErrors({})
                  }}
                />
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
