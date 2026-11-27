import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { sellerOnboardingMessages } from '../../../shared/i18n/sellerOnboardingMessages'
import { removeSellerFile, sellerCategories, sellerMarkets, validSellerProduct } from '../model/sellerOnboarding'
import type { SellerAttachment, SellerProduct } from '../model/sellerOnboarding'
import SellerFilePicker from './SellerFilePicker'
import { usePendingUploads } from '../model/uploadActivity'
import { useSellerFileUrl } from '../hooks/useSellerFileUrl'

export default function SellerProductDialog({
  initial,
  userId,
  editing,
  viewing,
  first,
  onClose,
  onEdit,
  onCreate,
  onSave,
  onStorageError,
}: {
  initial: SellerProduct
  userId: string
  editing: boolean
  viewing?: boolean
  first: boolean
  onClose: () => void
  onEdit?: () => void
  onCreate?: () => void
  onSave: (product: SellerProduct) => void
  onStorageError: () => void
}) {
  const { locale } = useLocale()
  const copy = sellerOnboardingMessages[locale]
  const readOnly = viewing === true
  const pendingUploads = usePendingUploads(userId)
  const dialog = useRef<HTMLDialogElement>(null)
  const [product, setProduct] = useState({ ...initial, primary: first || initial.primary })
  const { url: imageUrl } = useSellerFileUrl(userId, readOnly ? product.image : null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const temporaryImages = useRef<SellerAttachment[]>([])
  const keptImage = useRef<string | null>(null)
  useEffect(() => {
    const element = dialog.current
    const focused = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    const images = temporaryImages.current
    const kept = keptImage
    document.body.style.overflow = 'hidden'
    element?.showModal()
    return () => {
      element?.close()
      document.body.style.overflow = overflow
      focused?.focus()
      for (const file of images) if (file.id !== kept.current) void removeSellerFile(userId, file)
    }
  }, [userId])
  function update<K extends keyof SellerProduct>(key: K, value: SellerProduct[K]) {
    if (readOnly) return
    setProduct((p) => ({ ...p, [key]: value }))
    setErrors((e) => {
      const next = { ...e }
      delete next[key]
      return next
    })
  }
  function close() {
    if (readOnly || !pendingUploads) onClose()
  }
  function save(event: FormEvent) {
    event.preventDefault()
    if (readOnly || pendingUploads) return
    const invalid: Record<string, string> = {}
    if (product.name.trim().length < 2) invalid.name = copy.required
    if (!validSellerProduct({ ...product, name: 'valid' })) invalid.moq = invalid.capacity = copy.invalidNumber
    setErrors(invalid)
    if (Object.keys(invalid).length) {
      document.getElementById(`product-${Object.keys(invalid)[0]}`)?.focus()
      return
    }
    keptImage.current = product.image?.id ?? null
    onSave({ ...product, name: product.name.trim() })
  }
  function input(key: 'name' | 'packaging' | 'moq' | 'capacity', required = false) {
    return (
      <div
        className={`seller-field${key === 'name' ? ' seller-full' : ''}`}
        data-field-size={key === 'moq' || key === 'capacity' ? 'short' : key === 'name' ? 'text' : 'standard'}
      >
        <label htmlFor={`product-${key}`}>
          {key === 'capacity' ? copy.capacityShort : copy[key]}
          {required && (
            <span className="form-required" aria-hidden="true">
              *
            </span>
          )}
        </label>
        <input
          id={`product-${key}`}
          type={key === 'moq' || key === 'capacity' ? 'number' : 'text'}
          readOnly={readOnly}
          value={product[key]}
          min="0.001"
          max="1000000000"
          step="any"
          maxLength={200}
          required={required}
          placeholder={key === 'name' ? copy.productPlaceholder : undefined}
          onChange={(e) => update(key, e.target.value)}
          aria-invalid={Boolean(errors[key])}
          aria-describedby={errors[key] ? `product-${key}-error` : undefined}
        />
        {errors[key] && (
          <span className="seller-error" id={`product-${key}-error`}>
            {errors[key]}
          </span>
        )}
      </div>
    )
  }
  return (
    <dialog
      className={`seller-product-dialog${readOnly ? ' is-viewing' : ''}`}
      ref={dialog}
      aria-labelledby="seller-dialog-title"
      aria-describedby="seller-dialog-description"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.target === dialog.current) {
          const r = dialog.current.getBoundingClientRect()
          if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)
            close()
        }
      }}
    >
      <div className="seller-dialog-heading">
        <span className="seller-dialog-icon">
          <OverviewIcon name="document" />
        </span>
        <div>
          <h2 id="seller-dialog-title">{readOnly ? copy.modalView : editing ? copy.modalEdit : copy.modalTitle}</h2>
          <p id="seller-dialog-description">{copy.modalIntro}</p>
        </div>
        <button
          type="button"
          className="seller-icon-button"
          aria-label={copy.close}
          disabled={!readOnly && pendingUploads > 0}
          onClick={close}
        >
          <OverviewIcon name="close" />
        </button>
      </div>
      <form onSubmit={save} noValidate>
        {!editing && (
          <div className="seller-suggestions">
            <strong>{copy.suggestions}</strong>
            <div>
              {copy.suggestionNames.map((name, index) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setProduct((p) => ({
                      ...p,
                      name,
                      category: ['rice', 'pepper', 'fruit'][index],
                      packaging: index === 0 ? '25kg / 50kg' : index === 1 ? '25kg' : '5kg / 10kg',
                      moq: '1',
                      capacity: '100',
                    }))
                    setErrors({})
                  }}
                >
                  <OverviewIcon name="plus" size={14} />
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}
        <section className="seller-product-evidence" aria-labelledby="product-evidence-title">
          <h3 id="product-evidence-title">{copy.productImage}</h3>
          {readOnly ? (
            <div className="seller-file seller-file-image">
              <img
                src={
                  imageUrl ||
                  `/images/connection/${sellerCategories.find((category) => category[0] === product.category)?.[3] ?? 'rice'}.jpg`
                }
                alt={product.name}
              />
              <div className="seller-file-content">
                <div className="seller-file-info">
                  <strong>{product.image?.name ?? copy.noFileSelected}</strong>
                </div>
              </div>
            </div>
          ) : (
            <SellerFilePicker
              userId={userId}
              value={product.image}
              image
              onChange={(value) => {
                if (value) temporaryImages.current.push(value)
                update('image', value)
              }}
              onStorageError={onStorageError}
            />
          )}
        </section>
        <label className="seller-check">
          <input
            type="checkbox"
            checked={product.primary}
            disabled={first || readOnly}
            onChange={(event) => update('primary', event.target.checked)}
          />
          <span>{copy.makePrimary}</span>
        </label>
        <div className="seller-form-grid">
          {input('name', true)}
          <div className="seller-field" data-field-size="standard">
            <label htmlFor="product-category">
              {copy.category}
              <span className="form-required" aria-hidden="true">
                *
              </span>
            </label>
            {readOnly ? (
              <input
                id="product-category"
                readOnly
                value={
                  sellerCategories.find((category) => category[0] === product.category)?.[locale === 'vi' ? 1 : 2] ??
                  product.category
                }
              />
            ) : (
              <select
                id="product-category"
                value={product.category}
                onChange={(e) => update('category', e.target.value)}
              >
                {sellerCategories.map((c) => (
                  <option key={c[0]} value={c[0]}>
                    {c[locale === 'vi' ? 1 : 2]}
                  </option>
                ))}
              </select>
            )}
          </div>
          <fieldset className="seller-market-field" disabled={readOnly}>
            <legend>{copy.marketsShort}</legend>
            <div className="seller-market-options">
              {sellerMarkets.map((m) => (
                <label key={m[0]} className={product.markets.includes(m[0]) ? 'is-selected' : ''}>
                  <input
                    type="checkbox"
                    checked={product.markets.includes(m[0])}
                    onChange={() =>
                      update(
                        'markets',
                        product.markets.includes(m[0])
                          ? product.markets.filter((code) => code !== m[0])
                          : [...product.markets, m[0]],
                      )
                    }
                  />
                  <span>{m[locale === 'vi' ? 1 : 2]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="seller-three-columns seller-full">
            {input('packaging')}
            {input('moq', true)}
            {input('capacity', true)}
          </div>
          <div className="seller-field seller-full" data-field-size="text">
            <label htmlFor="product-description">{copy.description}</label>
            <textarea
              id="product-description"
              readOnly={readOnly}
              rows={2}
              maxLength={500}
              value={product.description}
              placeholder={readOnly ? undefined : copy.descriptionPlaceholder}
              onChange={(e) => update('description', e.target.value)}
            />
          </div>
        </div>
        <footer className="seller-actions">
          {readOnly ? (
            <>
              <button
                type="button"
                className="seller-secondary"
                disabled={!onCreate || pendingUploads > 0}
                onClick={onCreate}
              >
                {copy.productNew}
              </button>
              <button
                type="button"
                className="seller-secondary"
                disabled={!onEdit || pendingUploads > 0}
                onClick={onEdit}
              >
                {copy.productEdit}
              </button>
            </>
          ) : (
            <button className="seller-primary" type="submit" disabled={pendingUploads > 0}>
              {pendingUploads > 0 ? copy.savingFile : copy.save}
            </button>
          )}
          <button type="button" className="seller-secondary" disabled={pendingUploads > 0} onClick={close}>
            {readOnly ? copy.close : copy.cancel}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
