import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import SellerDocumentsFields from '../components/SellerDocumentsFields'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import type { AuthUser } from '../../auth/api/authApi'
import {
  emptySellerProduct,
  getSellerFile,
  readSellerOnboarding,
  removeSellerFile,
  saveSellerOnboarding,
  sellerReturnPath,
} from '../model/sellerOnboarding'
import type { SellerAttachment, SellerCompany, SellerOnboarding, SellerProduct } from '../model/sellerOnboarding'
import SellerProductDialog from '../components/SellerProductDialog'
import SellerCompanyStep from '../components/SellerCompanyStep'
import SellerProductsStep from '../components/SellerProductsStep'
import SellerReviewStep from '../components/SellerReviewStep'
import SellerProgressNav from '../components/SellerProgressNav'
import {
  MAX_SELLER_PRODUCTS,
  validateSellerStep,
  withSavedProduct,
  withoutProduct,
} from '../model/sellerOnboardingForm'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import LanguageFlag from '../../../shared/components/icons/LanguageFlag'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { sellerOnboardingMessages } from '../i18n/sellerOnboardingMessages'
import '../styles/seller-onboarding.css'
import OnboardingGuide from '../components/OnboardingGuide'
import OnboardingSaveStatus from '../components/OnboardingSaveStatus'
import OnboardingHeader from '../components/OnboardingHeader'
import { sellerVerificationLevel } from '../model/sellerOnboarding'
import { usePendingUploads } from '../model/uploadActivity'
import { completeOnboarding, onboardingError, saveRemoteDraft, useOnboardingSave } from '../api/onboardingApi'
import { submitSellerDocuments } from '../model/documentSubmission'

export default function SellerOnboardingPage() {
  const { user } = useAuth()
  return user ? <SellerOnboardingForm key={user.id} user={user} /> : null
}

function SellerOnboardingForm({ user }: { user: AuthUser }) {
  const { locale, t } = useLocale()
  const copy = sellerOnboardingMessages[locale]
  const navigate = useNavigate()
  const location = useLocation()
  const editing = new URLSearchParams(location.search).get('edit') === '1'
  const [submitError, setSubmitError] = useState('')
  const [storedDraft, setDraft] = useState(() => readSellerOnboarding(user))
  const draft = useMemo(() => ({ ...storedDraft, requestedLevel: sellerVerificationLevel(storedDraft) }), [storedDraft])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [storageError, setStorageError] = useState(false)
  const [fileStorageError, setFileStorageError] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const pendingUploads = usePendingUploads(user.id)
  const updatesLegalDocument = editing && draft.completed && draft.company.businessType !== 'farmer'
  const processing = busy
  const [modal, setModal] = useState<SellerProduct | null>(null)
  const [productViewing, setProductViewing] = useState(false)
  const [currentYear] = useState(() => new Date().getFullYear())
  const remoteSave = useOnboardingSave(
    user.id,
    'Seller',
    { ...draft, completed: false },
    !busy && (!draft.completed || editing),
  )
  const heading = useRef<HTMLHeadingElement>(null)
  const topbar = useRef<HTMLDivElement>(null)
  const next = sellerReturnPath(new URLSearchParams(location.search).get('next')) ?? '/seller'
  const step = draft.step
  useEffect(() => {
    const persisted = saveSellerOnboarding(user, draft)
    // This status reflects the result of synchronizing with browser storage.
    // eslint-disable-next-line react/set-state-in-effect
    setStorageError(!persisted)
  }, [draft, user])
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
    const measure = () =>
      root.style.setProperty('--seller-topbar-height', `${element.getBoundingClientRect().height}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  if (draft.completed && !editing) return <Navigate to={next} replace />

  function change(update: Partial<SellerOnboarding>) {
    setDraft((current) => ({ ...current, ...update }))
    setConfirmed(false)
    setErrors({})
  }
  async function submitDocuments(next: SellerOnboarding, certificateIds: string[]) {
    setBusy(true)
    try {
      setDraft(await submitSellerDocuments(user, next, certificateIds))
    } finally {
      setBusy(false)
    }
  }
  function changeCompany(key: keyof SellerCompany, value: string) {
    change({ company: { ...draft.company, [key]: value } })
  }
  function go(index: number) {
    change({ step: index })
  }
  function addProduct() {
    if (draft.products.length >= MAX_SELLER_PRODUCTS) return
    setProductViewing(false)
    setModal(emptySellerProduct())
  }
  function saveProduct(product: SellerProduct) {
    const products = withSavedProduct(draft.products, product)
    const old = draft.products.find((p) => p.id === product.id)?.image
    if (old && old.id !== product.image?.id) void removeSellerFile(user.id, old)
    change({ products })
    setModal(null)
  }
  function deleteProduct(product: SellerProduct) {
    const products = withoutProduct(draft.products, product)
    change({ products })
    if (product.image) void removeSellerFile(user.id, product.image)
  }
  const validate = (index: number) => validateSellerStep(draft, index, currentYear)
  function showErrors(invalid: Record<string, string>) {
    setErrors(invalid)
    requestAnimationFrame(() => document.getElementById(`seller-${Object.keys(invalid)[0]}`)?.focus())
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (processing || pendingUploads) return
    setSubmitError('')
    const indexes = step === 3 ? [0, 1, 2] : [step]
    for (const index of indexes) {
      const invalid = validate(index)
      if (Object.keys(invalid).length) {
        setDraft((current) => ({ ...current, step: index }))
        showErrors(invalid)
        return
      }
    }
    if (step >= 2) {
      setBusy(true)
      const files = [draft.license, ...draft.certificates.map((c) => c.file)].filter((file): file is SellerAttachment =>
        Boolean(file),
      )
      const available = await Promise.all(files.map((file) => getSellerFile(user.id, file)))
      setBusy(false)
      if (available.some((file) => !file)) {
        setDraft((current) => ({ ...current, step: 2 }))
        showErrors({ license: 'fileMissing' })
        return
      }
    }
    if (step < 3) {
      go(step + 1)
      return
    }
    if (!confirmed) {
      showErrors({ confirm: 'confirmRequired' })
      return
    }
    setBusy(true)
    try {
      const result = await completeOnboarding(user.id, 'Seller', { ...draft, completed: false })
      saveSellerOnboarding(user, { ...draft, completed: true })
      void navigate('/seller/profile', {
        replace: true,
        state: { onboardingComplete: 'Seller', trustLevel: result.trustLevel },
      })
    } catch (error) {
      setSubmitError(onboardingError(error, locale === 'vi'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="seller-onboarding">
      <a className="skip-link" href="#seller-main">
        {copy.skip}
      </a>
      <div className="seller-topbar" ref={topbar}>
        <OnboardingHeader
          role="Seller"
          disabled={processing || pendingUploads > 0}
          beforeLogout={() => saveRemoteDraft(user.id, 'Seller', draft)}
        />
        <SellerProgressNav copy={copy} step={step} disabled={processing || pendingUploads > 0} onSelect={go} />
      </div>
      <main id="seller-main" className="seller-main">
        <OnboardingGuide role="Seller" step={step} />
        <section
          className={`seller-panel${step === 2 ? ' seller-verification-panel' : ''}`}
          aria-labelledby="seller-title"
        >
          <div className="seller-panel-heading">
            <span className="seller-step-badge">
              {copy.step} {step + 1} / 4
            </span>
            <h1 id="seller-title" tabIndex={-1} ref={heading}>
              <OverviewIcon name="document" size={24} />
              {copy.titles[step]}
            </h1>
            {step > 0 && <p>{copy.descriptions[step]}</p>}
          </div>
          <OnboardingSaveStatus {...remoteSave} />
          {submitError && <ToastNotice variant="error">{submitError}</ToastNotice>}
          {(storageError || fileStorageError) && <ToastNotice variant="warning">{copy.storageError}</ToastNotice>}
          <form
            onSubmit={(event) => {
              void submit(event)
            }}
            noValidate
          >
            <fieldset disabled={processing} className="onboarding-form-fields">
              {step === 0 && (
                <SellerCompanyStep
                  company={draft.company}
                  errors={errors}
                  copy={copy}
                  locale={locale}
                  currentYear={currentYear}
                  changeCompany={changeCompany}
                />
              )}
              {step === 1 && (
                <SellerProductsStep
                  userId={user.id}
                  products={draft.products}
                  errors={errors}
                  copy={copy}
                  locale={locale}
                  onAdd={addProduct}
                  onView={(product) => {
                    setProductViewing(true)
                    setModal(product)
                  }}
                  onSave={saveProduct}
                  onDelete={deleteProduct}
                />
              )}
              {step === 2 && (
                <SellerDocumentsFields
                  user={user}
                  draft={draft}
                  errors={errors}
                  onChange={change}
                  canSendCertificate={(certificate) =>
                    updatesLegalDocument &&
                    !!draft.license &&
                    !draft.certificates.some((item) => item.id === certificate.id)
                  }
                  onSendCertificate={(next, certificateId) => submitDocuments(next, [certificateId])}
                  onSendLegalDocument={updatesLegalDocument ? (next) => submitDocuments(next, []) : undefined}
                  onStorageError={() => setFileStorageError(true)}
                  busy={processing}
                />
              )}
              {step === 3 && (
                <SellerReviewStep
                  userId={user.id}
                  draft={draft}
                  errors={errors}
                  copy={copy}
                  locale={locale}
                  confirmed={confirmed}
                  onConfirmChange={(checked) => {
                    setConfirmed(checked)
                    setErrors({})
                  }}
                  onEdit={go}
                />
              )}
              <div className="seller-actions">
                {step > 0 && (
                  <button
                    type="button"
                    className="seller-secondary"
                    disabled={processing || pendingUploads > 0}
                    onClick={() => go(step - 1)}
                  >
                    {copy.back}
                  </button>
                )}
                <button className="seller-primary" type="submit" disabled={processing || pendingUploads > 0}>
                  {pendingUploads > 0
                    ? copy.savingFile
                    : processing
                      ? t.checking
                      : step === 3
                        ? draft.requestedLevel !== '0'
                          ? locale === 'vi'
                            ? `Hoàn tất & gửi xét L${draft.requestedLevel}`
                            : `Complete & submit for L${draft.requestedLevel}`
                          : copy.finish
                        : copy.next}
                  <OverviewIcon name="arrow" size={19} />
                </button>
              </div>
            </fieldset>
          </form>
        </section>
      </main>
      <footer className="seller-footer">
        <LanguageFlag locale={locale} />
        <span>VYGO · {copy.localNotice}</span>
      </footer>
      {modal && (
        <SellerProductDialog
          key={modal.id}
          initial={modal}
          userId={user.id}
          first={draft.products.length === 0}
          editing={draft.products.some((p) => p.id === modal.id)}
          viewing={productViewing}
          onClose={() => {
            setModal(null)
            setProductViewing(false)
          }}
          onEdit={() => setProductViewing(false)}
          onCreate={
            draft.products.length < MAX_SELLER_PRODUCTS && !busy && pendingUploads === 0 ? addProduct : undefined
          }
          onSave={saveProduct}
          onStorageError={() => setFileStorageError(true)}
        />
      )}
    </div>
  )
}
