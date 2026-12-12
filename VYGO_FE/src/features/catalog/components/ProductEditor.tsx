import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ApiError } from '../../../shared/api/client'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { catalogError, catalogMessages } from '../i18n/catalogMessages'
import { sellerOnboardingMessages } from '../../onboarding/i18n/sellerOnboardingMessages'
import { tagName } from '../../suppliers/api/suppliersApi'
import type { SupplierFilters } from '../../suppliers/api/suppliersApi'
import { catalogApi } from '../api/catalogApi'
import type { OwnProduct, SaveProduct } from '../api/catalogApi'
import { ProductPhoto } from './ProductCard'
import '../styles/catalog.css'
import '../styles/product-editor.css'
import ProductContentEditor from './ProductContentEditor'
import { emptyProductContent } from '../model/productContent'

const currencies = ['VND', 'USD', 'EUR']

export default function ProductEditor({
  initial,
  filters,
  onClose,
  onSave,
  onReload,
}: {
  initial: OwnProduct | null
  filters: SupplierFilters
  onClose: () => void
  onSave: (saved: OwnProduct) => void
  onReload: () => void
}) {
  const { locale } = useLocale()
  const t = catalogMessages[locale]
  const copy = sellerOnboardingMessages[locale]
  const isPublished = initial?.status === 'Published'
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const discardDialog = useRef<HTMLDialogElement>(null)
  const continueEditing = useRef<HTMLButtonElement>(null)
  const shouldFocusInvalidField = useRef(false)
  const [form, setForm] = useState(() => ({
    nameVi: initial?.product.nameVi ?? '',
    nameEn: initial?.product.nameEn ?? '',
    descriptionVi: initial?.product.descriptionVi ?? '',
    descriptionEn: initial?.product.descriptionEn ?? '',
    categoryCode: initial?.product.category.code ?? '',
    unit: initial?.product.unit ?? '',
    referencePrice: initial?.product.referencePrice?.toString() ?? '',
    currency: initial?.product.currency ?? 'VND',
    minQuantity: initial?.product.minQuantity.toString() ?? '1',
    monthlyCapacity: initial?.product.monthlyCapacity?.toString() ?? '',
    packaging: initial?.product.packaging ?? '',
    markets: initial?.product.markets.map((m) => m.code) ?? [],
    imageId: initial?.imageId ?? null,
    content: initial?.product.content ?? emptyProductContent(),
  }))
  const [dirty, setDirty] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [failure, setFailure] = useState<string>()
  const [photoFailure, setPhotoFailure] = useState<string>()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const hasCurrency = currencies.includes(form.currency)

  useEffect(() => {
    if (!confirmClose) return
    const element = discardDialog.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    element?.showModal()
    continueEditing.current?.focus()
    const focusFrame = requestAnimationFrame(() => continueEditing.current?.focus())
    return () => {
      cancelAnimationFrame(focusFrame)
      element?.close()
      if (previous?.isConnected) previous.focus()
    }
  }, [confirmClose])
  useEffect(() => {
    const element = dialog.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element?.showModal()
    return () => {
      element?.close()
      document.body.style.overflow = overflow
      previous?.focus()
    }
  }, [])
  useEffect(() => {
    if (saving || !shouldFocusInvalidField.current) return
    shouldFocusInvalidField.current = false
    const field = dialog.current?.querySelector<HTMLElement>(':is(input, select, textarea)[aria-invalid="true"]')
    if (!field) return

    const section = field.closest('details')
    if (section) section.open = true
    field.scrollIntoView({ block: 'center' })
    field.focus({ preventScroll: true })
  }, [errors, saving])

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((p) => ({ ...p, [key]: value }))
    setDirty(true)
    setConfirmClose(false)
    setErrors((p) =>
      Object.fromEntries(
        Object.entries(p).filter(([id]) => id !== key && !(key === 'content' && id.startsWith('content-'))),
      ),
    )
  }
  function showErrors(invalid: Record<string, string>) {
    const hasErrors = Object.keys(invalid).length > 0
    shouldFocusInvalidField.current = hasErrors
    setErrors(invalid)
    return hasErrors
  }
  function errorProps(key: string) {
    return {
      'aria-invalid': Boolean(errors[key]),
      'aria-describedby': errors[key] ? `catalog-edit-${key}-error` : undefined,
    }
  }
  function close() {
    if (!saving && !uploading) {
      if (dirty) setConfirmClose(true)
      else onClose()
    }
  }
  async function upload(photo?: File) {
    if (!photo || uploading) return
    setPhotoFailure(undefined)
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(photo.type) ||
      photo.size <= 0 ||
      photo.size > 5 * 1024 * 1024
    ) {
      setPhotoFailure('PRODUCT_IMAGE_INVALID')
      return
    }
    setUploading(true)
    try {
      update('imageId', (await catalogApi.upload(photo)).id)
    } catch (e) {
      setPhotoFailure(e instanceof ApiError ? e.code : undefined)
      if (!(e instanceof ApiError)) setPhotoFailure('NETWORK_ERROR')
    } finally {
      setUploading(false)
      if (file.current) file.current.value = ''
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving || uploading) return
    const invalid: Record<string, string> = {}
    if (form.nameVi.trim().length < 2) invalid.nameVi = t.required
    if (!filters.categories.some((category) => category.code === form.categoryCode)) invalid.categoryCode = t.required
    if (!hasCurrency) invalid.currency = t.required
    const moq = Number(form.minQuantity)
    const capacity = form.monthlyCapacity === '' ? null : Number(form.monthlyCapacity)
    if (!form.minQuantity) invalid.minQuantity = t.required
    else if (!Number.isFinite(moq) || moq < 0.001 || moq > 1e9 || Math.abs(Math.round(moq * 1000) - moq * 1000) > 1e-5)
      invalid.minQuantity = t.quantityInvalid
    if (
      capacity !== null &&
      (!Number.isFinite(capacity) ||
        capacity < 0.001 ||
        capacity < moq ||
        capacity > 1e9 ||
        Math.abs(Math.round(capacity * 1000) - capacity * 1000) > 1e-5)
    )
      invalid.monthlyCapacity = t.quantityInvalid
    const price = form.referencePrice === '' ? null : Number(form.referencePrice)
    if (
      price !== null &&
      (!Number.isFinite(price) || price < 0 || price > 1e12 || Math.abs(Math.round(price * 100) - price * 100) > 0.001)
    )
      invalid.referencePrice = t.priceInvalid
    if (isPublished) {
      if (!form.unit) invalid.unit = t.required
      if (form.descriptionVi.trim().length < 20) invalid.descriptionVi = t.descriptionRequired
    }
    form.content.highlights.forEach((highlight, index) => {
      if (!highlight.vi.trim()) invalid[`content-highlight-${index}-vi`] = t.required
    })
    form.content.specifications.forEach((spec, index) => {
      if (!spec.nameVi.trim()) invalid[`content-spec-${index}-name-vi`] = t.required
      if (!spec.valueVi.trim()) invalid[`content-spec-${index}-value-vi`] = t.required
    })
    form.content.certificates.forEach((cert, index) => {
      if (!cert.name.trim()) invalid[`content-cert-${index}-name`] = t.required
      if (!cert.issuer.trim()) invalid[`content-cert-${index}-issuer`] = t.required
      if (cert.issuedOn && cert.expiresOn && cert.issuedOn > cert.expiresOn)
        invalid[`content-cert-${index}-expires`] = t.expiryBeforeIssue
      if (!cert.scope.trim()) invalid[`content-cert-${index}-scope`] = t.required
    })
    setFailure(undefined)
    if (showErrors(invalid)) return
    const payload: SaveProduct = {
      ...form,
      minQuantity: moq,
      monthlyCapacity: capacity,
      referencePrice: price,
      expectedVersion: initial?.version,
    }
    setSaving(true)
    try {
      onSave(await catalogApi.save(payload, initial?.product.id))
    } catch (e) {
      setFailure(e instanceof ApiError ? e.code : 'NETWORK_ERROR')
      if (e instanceof ApiError)
        showErrors(
          Object.fromEntries(
            Object.keys(e.errors).map((key) => [key.charAt(0).toLowerCase() + key.slice(1), t.required]),
          ),
        )
    } finally {
      setSaving(false)
    }
  }
  function field(key: string, title: string, size: string, control: ReactNode, required = false) {
    return (
      <div className="catalog-field" data-field-size={size}>
        <label htmlFor={`catalog-edit-${key}`}>
          {title}
          {required && (
            <span className="form-required" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {control}
        {errors[key] && (
          <span className="field-error" id={`catalog-edit-${key}-error`}>
            {errors[key]}
          </span>
        )}
      </div>
    )
  }
  function text(key: 'nameVi' | 'nameEn' | 'packaging', title: string, required = false) {
    return field(
      key,
      title,
      key === 'packaging' ? 'standard' : 'text',
      <input
        id={`catalog-edit-${key}`}
        value={form[key]}
        placeholder={key === 'nameVi' ? copy.productPlaceholder : undefined}
        required={required}
        maxLength={key === 'packaging' ? 500 : 200}
        onChange={(e) => update(key, e.target.value)}
        {...errorProps(key)}
      />,
      required,
    )
  }
  function number(key: 'minQuantity' | 'monthlyCapacity' | 'referencePrice', title: string, required = false) {
    return field(
      key,
      title,
      'short',
      <input
        id={`catalog-edit-${key}`}
        type="number"
        inputMode="decimal"
        value={form[key]}
        min={key === 'referencePrice' ? 0 : 0.001}
        max={key === 'referencePrice' ? 1e12 : 1e9}
        step={key === 'referencePrice' ? '.01' : '.001'}
        required={required}
        onChange={(e) => update(key, e.target.value)}
        {...errorProps(key)}
      />,
      required,
    )
  }
  return createPortal(
    <dialog
      ref={dialog}
      className="catalog-editor"
      aria-labelledby="catalog-editor-title"
      aria-describedby="catalog-editor-intro"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          close()
        }
      }}
    >
      <header className="catalog-editor-heading">
        <span className="catalog-editor-icon">
          <OverviewIcon name="document" size={25} />
        </span>
        <div>
          <h2 id="catalog-editor-title">{initial ? copy.modalEdit : copy.modalTitle}</h2>
          <p id="catalog-editor-intro">{copy.modalIntro}</p>
        </div>
        <button
          className="catalog-icon-button"
          type="button"
          aria-label={t.close}
          disabled={saving || uploading}
          onClick={close}
        >
          <OverviewIcon name="close" size={21} />
        </button>
      </header>
      <form
        onSubmit={(event) => {
          void submit(event)
        }}
        noValidate
      >
        <div className="catalog-editor-scroll">
          <fieldset className="catalog-editor-fields" disabled={saving || uploading}>
            {failure && (
              <ToastNotice variant="error">
                {catalogError(t, failure)}
                {failure === 'PRODUCT_CHANGED' && (
                  <button className="text-link" type="button" onClick={onReload}>
                    {t.loadLatest}
                  </button>
                )}
              </ToastNotice>
            )}
            {!initial && (
              <div className="catalog-editor-suggestions">
                <strong>{copy.suggestions}</strong>
                <div>
                  {copy.suggestionNames.map((name, index) => (
                    <button
                      type="button"
                      className="catalog-secondary"
                      key={name}
                      onClick={() => {
                        update('nameVi', sellerOnboardingMessages.vi.suggestionNames[index])
                        update('nameEn', sellerOnboardingMessages.en.suggestionNames[index])
                        const category = ['rice', 'pepper', 'fruit'][index]
                        if (filters.categories.some((item) => item.code === category)) update('categoryCode', category)
                        update('packaging', ['25kg / 50kg', '25kg', '5kg / 10kg'][index])
                      }}
                    >
                      <OverviewIcon name="plus" size={14} />
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {text('nameVi', copy.name, true)}
            {text('nameEn', t.nameEn)}
            {field(
              'categoryCode',
              copy.category,
              'standard',
              <select
                id="catalog-edit-categoryCode"
                value={form.categoryCode}
                required
                onChange={(e) => update('categoryCode', e.target.value)}
                {...errorProps('categoryCode')}
              >
                <option value="" disabled hidden>
                  {locale === 'vi' ? 'Chọn danh mục ngành hàng' : 'Select a product category'}
                </option>
                {filters.categories.map((c) => (
                  <option key={c.code} value={c.code}>
                    {tagName(c, locale)}
                  </option>
                ))}
              </select>,
              true,
            )}
            <div className="catalog-editor-market-row">
              <span id="catalog-editor-market-label">{copy.marketsShort}</span>
              <fieldset className="catalog-market-options" aria-labelledby="catalog-editor-market-label">
                <div>
                  {filters.markets.map((m) => (
                    <label key={m.code}>
                      <input
                        type="checkbox"
                        checked={form.markets.includes(m.code)}
                        onChange={() =>
                          update(
                            'markets',
                            form.markets.includes(m.code)
                              ? form.markets.filter((code) => code !== m.code)
                              : [...form.markets, m.code],
                          )
                        }
                      />
                      <span>{tagName(m, locale)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
            {text('packaging', copy.packaging)}
            {field(
              'unit',
              t.unit,
              'standard',
              <select
                id="catalog-edit-unit"
                value={form.unit}
                required={isPublished}
                onChange={(e) => update('unit', e.target.value)}
                {...errorProps('unit')}
              >
                <option value="">{t.chooseUnit}</option>
                {Object.entries(t.units).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>,
              isPublished,
            )}
            <div className="catalog-editor-pair">
              {number('minQuantity', t.moq, true)}
              {number('monthlyCapacity', t.capacity)}
            </div>
            <div className="catalog-editor-pair">
              {number('referencePrice', t.reference)}
              {field(
                'currency',
                t.currency,
                'short',
                <select
                  id="catalog-edit-currency"
                  value={hasCurrency ? form.currency : ''}
                  required
                  onChange={(e) => update('currency', e.target.value)}
                  {...errorProps('currency')}
                >
                  <option value="" disabled hidden>
                    {t.chooseCurrency}
                  </option>
                  {currencies.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>,
                true,
              )}
            </div>
            {hasCurrency && form.referencePrice !== '' && Number.isFinite(Number(form.referencePrice)) && (
              <p className="catalog-price-notice" role="status">
                {locale === 'vi' ? 'Giá sẽ hiển thị' : 'Displayed price'}:{' '}
                <strong>
                  {new Intl.NumberFormat(locale, { style: 'currency', currency: form.currency }).format(
                    Number(form.referencePrice),
                  )}{' '}
                  /{' '}
                  {t.units[form.unit as keyof typeof t.units] || (locale === 'vi' ? 'đơn vị đã chọn' : 'selected unit')}
                </strong>
                .{' '}
                {locale === 'vi'
                  ? 'Nhập toàn bộ số tiền, ví dụ 125000 cho 125.000 ₫; giá không tính theo nghìn đồng.'
                  : 'Enter the full amount, e.g. 125000 for VND 125,000; amounts are not in thousands.'}
              </p>
            )}
            {field(
              'descriptionVi',
              copy.description,
              'text',
              <textarea
                id="catalog-edit-descriptionVi"
                rows={2}
                maxLength={3000}
                placeholder={copy.descriptionPlaceholder}
                value={form.descriptionVi}
                required={isPublished}
                onChange={(e) => update('descriptionVi', e.target.value)}
                {...errorProps('descriptionVi')}
              />,
              isPublished,
            )}
            {field(
              'descriptionEn',
              t.descriptionEn,
              'text',
              <textarea
                id="catalog-edit-descriptionEn"
                rows={2}
                maxLength={3000}
                value={form.descriptionEn}
                onChange={(e) => update('descriptionEn', e.target.value)}
                {...errorProps('descriptionEn')}
              />,
            )}
            <section className="catalog-editor-photo-row" aria-labelledby="catalog-editor-photo-label">
              <h3 id="catalog-editor-photo-label">{copy.productImage}</h3>
              <div className="catalog-photo-editor">
                <ProductPhoto imageId={form.imageId} />
                <p>{copy.imageHint}</p>
                <input
                  ref={file}
                  type="file"
                  hidden
                  id="catalog-photo-input"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={saving || uploading}
                  onChange={(e) => {
                    void upload(e.target.files?.[0])
                  }}
                />
                <div className="catalog-actions">
                  <button
                    type="button"
                    className="catalog-secondary"
                    disabled={uploading}
                    onClick={() => file.current?.click()}
                  >
                    {uploading ? t.uploading : form.imageId ? t.replacePhoto : t.choosePhoto}
                  </button>
                  {form.imageId && (
                    <button
                      className="catalog-secondary"
                      type="button"
                      disabled={uploading}
                      onClick={() => update('imageId', null)}
                    >
                      {t.removePhoto}
                    </button>
                  )}
                </div>
                {photoFailure && (
                  <p className="field-error" role="alert">
                    {catalogError(t, photoFailure)}
                  </p>
                )}
              </div>
            </section>
            <ProductContentEditor
              value={form.content}
              errors={errors}
              onChange={(next) => update('content', next)}
              onBusy={setUploading}
            />
            <p className="catalog-publish-hint">
              <OverviewIcon name="shield" size={18} />
              {t.publishHint}
            </p>
          </fieldset>
        </div>
        <footer className="catalog-editor-actions">
          <button className="button" type="submit" disabled={saving || uploading}>
            {saving ? t.saving : uploading ? t.uploading : copy.save}
          </button>
          <button className="catalog-secondary" type="button" disabled={saving || uploading} onClick={close}>
            {copy.cancel}
          </button>
        </footer>
      </form>
      <dialog
        ref={discardDialog}
        className="catalog-discard-dialog"
        aria-labelledby="catalog-discard-title"
        aria-describedby="catalog-discard-description"
        onCancel={(event) => {
          event.preventDefault()
          event.stopPropagation()
          setConfirmClose(false)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            setConfirmClose(false)
          }
        }}
      >
        <h3 id="catalog-discard-title">{locale === 'vi' ? 'Bỏ thay đổi?' : 'Discard changes?'}</h3>
        <p id="catalog-discard-description">{t.unsaved}</p>
        <div className="catalog-discard-actions">
          <button
            ref={continueEditing}
            className="catalog-secondary"
            type="button"
            onClick={() => setConfirmClose(false)}
          >
            {t.continueEditing}
          </button>
          <button className="button" type="button" onClick={onClose}>
            {t.discard}
          </button>
        </div>
      </dialog>
    </dialog>,
    document.body,
  )
}
