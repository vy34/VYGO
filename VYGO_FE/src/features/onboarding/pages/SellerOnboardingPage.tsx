import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { validateSellerDocuments } from '../model/validateSellerDocuments'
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
  sellerBusinessTypes,
  sellerCategories,
  sellerMarkets,
  sellerReturnPath,
  validSellerProduct,
} from '../model/sellerOnboarding'
import type { SellerAttachment, SellerCompany, SellerOnboarding, SellerProduct } from '../model/sellerOnboarding'
import SellerProductDialog from '../components/SellerProductDialog'
import { useSellerFileUrl } from '../hooks/useSellerFileUrl'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import LanguageFlag from '../../../shared/components/icons/LanguageFlag'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { sellerOnboardingMessages } from '../../../shared/i18n/sellerOnboardingMessages'
import '../styles/seller-onboarding.css'
import OnboardingGuide from '../components/OnboardingGuide'
import OnboardingSaveStatus from '../components/OnboardingSaveStatus'
import OnboardingHeader from '../components/OnboardingHeader'
import { sellerVerificationLevel } from '../model/sellerOnboarding'
import { usePendingUploads } from '../model/uploadActivity'
import { completeOnboarding, onboardingError, saveRemoteDraft, useOnboardingSave } from '../api/onboardingApi'

const companyFields = [
  'companyName',
  'businessType',
  'taxId',
  'foundedYear',
  'province',
  'address',
  'website',
  'contactEmail',
] as const

function ProductPhoto({ userId, product }: { userId: string; product: SellerProduct }) {
  const { url } = useSellerFileUrl(userId, product.image)
  const category = sellerCategories.find((c) => c[0] === product.category)
  return (
    <img
      className="seller-product-photo"
      src={url || `/images/connection/${category?.[3] ?? 'rice'}.jpg`}
      alt={product.name}
    />
  )
}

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
  const [modal, setModal] = useState<SellerProduct | null>(null)
  const [productViewing, setProductViewing] = useState(false)
  const [currentYear] = useState(() => new Date().getFullYear())
  const remoteSave = useOnboardingSave(
    user.id,
    'Seller',
    { ...draft, completed: false },
    !busy && (!draft.completed || editing),
  )
  const farmer = draft.company.businessType === 'farmer'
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
  function changeCompany(key: keyof SellerCompany, value: string) {
    change({ company: { ...draft.company, [key]: value } })
  }
  function go(index: number) {
    change({ step: index })
  }
  function addProduct() {
    if (draft.products.length >= 30) return
    setProductViewing(false)
    setModal(emptySellerProduct())
  }
  function saveProduct(product: SellerProduct) {
    const exists = draft.products.some((p) => p.id === product.id)
    let products = exists
      ? draft.products.map((p) => (p.id === product.id ? product : product.primary ? { ...p, primary: false } : p))
      : [...draft.products.map((p) => (product.primary ? { ...p, primary: false } : p)), product]
    if (!products.some((p) => p.primary) && products[0])
      products = products.map((p, index) => ({ ...p, primary: index === 0 }))
    const old = draft.products.find((p) => p.id === product.id)?.image
    if (old && old.id !== product.image?.id) void removeSellerFile(user.id, old)
    change({ products })
    setModal(null)
  }
  function deleteProduct(product: SellerProduct) {
    const products = draft.products.filter((p) => p.id !== product.id)
    if (products.length && !products.some((p) => p.primary)) products[0] = { ...products[0], primary: true }
    change({ products })
    if (product.image) void removeSellerFile(user.id, product.image)
  }
  function validate(index: number): Record<string, string> {
    const invalid: Record<string, string> = {}
    if (index === 0) {
      const company = draft.company
      for (const field of companyFields)
        if (field !== 'website' && !(field === 'taxId' && farmer) && !company[field].trim()) invalid[field] = 'required'
      if (company.companyName.trim().length < 2) invalid.companyName = 'required'
      if (!farmer && !/^(?:\d{10}|\d{13}|\d{10}-\d{3})$/.test(company.taxId.trim())) invalid.taxId = 'invalidTax'
      if (!sellerBusinessTypes.some((type) => type[0] === company.businessType)) invalid.businessType = 'required'
      if (
        !/^\d{4}$/.test(company.foundedYear) ||
        Number(company.foundedYear) < 1800 ||
        Number(company.foundedYear) > currentYear
      )
        invalid.foundedYear = 'invalidYear'
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(company.contactEmail.trim())) invalid.contactEmail = 'invalidEmail'
      if (company.website.trim()) {
        try {
          const url = new URL(company.website.trim())
          if (!['https:', 'http:'].includes(url.protocol) || !url.hostname.includes('.')) invalid.website = 'invalidUrl'
        } catch {
          invalid.website = 'invalidUrl'
        }
      }
    }
    if (index === 1 && (!draft.products.length || draft.products.some((p) => !validSellerProduct(p))))
      invalid.products = 'productRequired'
    if (index === 2) Object.assign(invalid, validateSellerDocuments(draft))
    return invalid
  }
  function showErrors(invalid: Record<string, string>) {
    setErrors(invalid)
    requestAnimationFrame(() => document.getElementById(`seller-${Object.keys(invalid)[0]}`)?.focus())
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || pendingUploads) return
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

  const error = (key: string) =>
    errors[key] && (
      <span className="seller-error" id={`seller-${key}-error`} role="alert">
        {copy[errors[key] as 'required']}
      </span>
    )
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
            value={draft.company[key]}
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
            value={draft.company[key]}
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
        {error(key)}
      </div>
    )
  }
  function companyValue(key: keyof SellerCompany) {
    return key === 'businessType'
      ? (sellerBusinessTypes.find((type) => type[0] === draft.company[key])?.[locale === 'vi' ? 1 : 2] ?? copy.empty)
      : draft.company[key] || copy.empty
  }

  return (
    <div className="seller-onboarding">
      <a className="skip-link" href="#seller-main">
        {copy.skip}
      </a>
      <div className="seller-topbar" ref={topbar}>
        <OnboardingHeader
          role="Seller"
          disabled={busy || pendingUploads > 0}
          beforeLogout={() => saveRemoteDraft(user.id, 'Seller', draft)}
        />
        <nav className="seller-progress" aria-label="Company onboarding">
          <ol>
            {copy.steps.map((title, index) => (
              <li
                key={title}
                aria-current={step === index ? 'step' : undefined}
                className={step === index ? 'is-current' : index < step ? 'is-complete' : ''}
              >
                <button
                  type="button"
                  aria-label={title}
                  disabled={index > step || busy || pendingUploads > 0}
                  onClick={() => go(index)}
                >
                  <span className="seller-step-number">
                    {index < step ? <OverviewIcon name="check" size={18} /> : index + 1}
                  </span>
                  <span className="seller-step-label">{title}</span>
                  <span className="seller-step-label-short">{copy.shortSteps[index]}</span>
                </button>
                {index < 3 && <OverviewIcon name="arrow" size={17} />}
              </li>
            ))}
          </ol>
        </nav>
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
            <fieldset disabled={busy} className="onboarding-form-fields">
              {step === 0 && (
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
              )}
              {step === 1 && (
                <div className="seller-products">
                  <div className="seller-products-heading">
                    <h2>{copy.productTitle}</h2>
                    <button
                      type="button"
                      className="seller-add-product"
                      id="seller-products"
                      onClick={addProduct}
                      disabled={draft.products.length >= 30}
                    >
                      <OverviewIcon name="plus" size={18} />
                      {copy.addProduct}
                    </button>
                    {error('products')}
                  </div>
                  {!draft.products.length && (
                    <div className="seller-empty">
                      <OverviewIcon name="box" size={40} />
                      <h3>{copy.noProducts}</h3>
                      <p>{copy.noProductsHint}</p>
                    </div>
                  )}
                  {draft.products.map((product) => (
                    <article className="seller-product-card" key={product.id}>
                      <ProductPhoto userId={user.id} product={product} />
                      <div className="seller-product-detail">
                        <div className="seller-product-title">
                          <div className="seller-product-identity">
                            <div className="seller-product-name">
                              <h3>{product.name}</h3>
                              {product.primary && <span className="seller-tag">{copy.primary}</span>}
                            </div>
                            <p className="seller-product-category">
                              {sellerCategories.find((c) => c[0] === product.category)?.[locale === 'vi' ? 1 : 2]}
                            </p>
                          </div>
                          <div className="seller-product-tools">
                            <button
                              type="button"
                              className="seller-icon-button"
                              aria-label={`${copy.viewProduct}: ${product.name}`}
                              title={copy.viewProduct}
                              onClick={() => {
                                setProductViewing(true)
                                setModal(product)
                              }}
                            >
                              <OverviewIcon name="eye" size={18} />
                            </button>
                            <button
                              type="button"
                              className="seller-icon-button"
                              aria-label={`${copy.remove}: ${product.name}`}
                              title={copy.remove}
                              onClick={() => deleteProduct(product)}
                            >
                              <OverviewIcon name="close" size={18} />
                            </button>
                          </div>
                        </div>
                        <dl className="seller-product-meta">
                          {product.markets.length > 0 && (
                            <div>
                              <dt>{copy.markets}</dt>
                              <dd className="seller-tags">
                                {product.markets.map((code) => (
                                  <span className="seller-tag" key={code}>
                                    {sellerMarkets.find((m) => m[0] === code)?.[locale === 'vi' ? 1 : 2]}
                                  </span>
                                ))}
                              </dd>
                            </div>
                          )}
                          {product.packaging.trim() && (
                            <div>
                              <dt>{copy.packaging}</dt>
                              <dd>{product.packaging}</dd>
                            </div>
                          )}
                        </dl>
                        {!product.primary && (
                          <button
                            className="seller-text-button"
                            type="button"
                            onClick={() => saveProduct({ ...product, primary: true })}
                          >
                            {copy.makePrimary}
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
              {step === 2 && (
                <SellerDocumentsFields
                  user={user}
                  draft={draft}
                  errors={errors}
                  onChange={change}
                  onStorageError={() => setFileStorageError(true)}
                  busy={busy}
                />
              )}
              {step === 3 && (
                <div className="seller-review">
                  <div className="seller-review-intro">
                    <span>
                      <OverviewIcon name="check" size={26} />
                    </span>
                    <div>
                      <h2>{copy.reviewTitle}</h2>
                      <p>{copy.reviewHint}</p>
                    </div>
                  </div>
                  <section className="seller-review-section">
                    <div className="seller-section-heading">
                      <h2>{copy.steps[0]}</h2>
                      <button type="button" className="seller-text-button" onClick={() => go(0)}>
                        {copy.edit}
                      </button>
                    </div>
                    <dl>
                      {companyFields.map((key) => (
                        <div key={key}>
                          <dt>{copy[key]}</dt>
                          <dd>{companyValue(key)}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                  <section className="seller-review-section">
                    <div className="seller-section-heading">
                      <h2>{copy.steps[1]}</h2>
                      <button type="button" className="seller-text-button" onClick={() => go(1)}>
                        {copy.edit}
                      </button>
                    </div>
                    {draft.products.map((p) => (
                      <div className="seller-review-product" key={p.id}>
                        <ProductPhoto userId={user.id} product={p} />
                        <div>
                          <strong>{p.name}</strong>
                          {p.primary && <span className="seller-tag">{copy.primary}</span>}
                          <p>
                            {copy.moq}: {p.moq} · {copy.capacity}: {p.capacity}
                          </p>
                        </div>
                      </div>
                    ))}
                  </section>
                  <section className="seller-review-section">
                    <div className="seller-section-heading">
                      <h2>{copy.steps[2]}</h2>
                      <button type="button" className="seller-text-button" onClick={() => go(2)}>
                        {copy.edit}
                      </button>
                    </div>
                    <dl>
                      <div>
                        <dt>{copy.licenseTitle}</dt>
                        <dd>{draft.license?.name}</dd>
                      </div>
                      <div>
                        <dt>{copy.certificatesTitle}</dt>
                        <dd>
                          {draft.certificates
                            .map(
                              (c) =>
                                `${c.name} (${c.noExpiry ? (locale === 'vi' ? 'Kh?ng ghi ng?y h?t h?n' : 'No expiry date') : c.expiry})`,
                            )
                            .join(', ') || copy.empty}
                        </dd>
                      </div>
                      <div>
                        <dt>{copy.puc}</dt>
                        <dd>{draft.puc || copy.empty}</dd>
                      </div>
                      <div>
                        <dt>{copy.phc}</dt>
                        <dd>{draft.phc || copy.empty}</dd>
                      </div>
                    </dl>
                    <p className="seller-tag">
                      {draft.requestedLevel === '0'
                        ? locale === 'vi'
                          ? 'L0 · Chưa xác minh'
                          : 'L0 · Unverified'
                        : draft.requestedLevel === '1'
                          ? locale === 'vi'
                            ? 'L1 chờ Admin đối chiếu và duyệt'
                            : 'L1 awaits Admin review and approval'
                          : locale === 'vi'
                            ? 'L1 và L2 chờ Admin duyệt'
                            : 'L1 and L2 require Admin approval'}
                    </p>
                  </section>
                  <label className="seller-check seller-declaration">
                    <input
                      id="seller-confirm"
                      type="checkbox"
                      checked={confirmed}
                      aria-invalid={Boolean(errors.confirm)}
                      aria-describedby={errors.confirm ? 'seller-confirm-error' : undefined}
                      onChange={(e) => {
                        setConfirmed(e.target.checked)
                        setErrors({})
                      }}
                    />
                    <span>{copy.confirm}</span>
                  </label>
                  {error('confirm')}
                </div>
              )}
              <div className="seller-actions">
                {step > 0 && (
                  <button
                    type="button"
                    className="seller-secondary"
                    disabled={busy || pendingUploads > 0}
                    onClick={() => go(step - 1)}
                  >
                    {copy.back}
                  </button>
                )}
                <button className="seller-primary" type="submit" disabled={busy || pendingUploads > 0}>
                  {pendingUploads > 0
                    ? copy.savingFile
                    : busy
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
          onCreate={draft.products.length < 30 && !busy && pendingUploads === 0 ? addProduct : undefined}
          onSave={saveProduct}
          onStorageError={() => setFileStorageError(true)}
        />
      )}
    </div>
  )
}
