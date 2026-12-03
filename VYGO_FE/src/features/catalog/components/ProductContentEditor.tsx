import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import type { OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { productContentMessages, productExperienceApi } from '../model/productContent'
import type { ProductContent, ProductMedia, ProductText } from '../model/productContent'
import '../styles/product-content.css'

export default function ProductContentEditor({
  value,
  errors,
  onChange,
  onBusy,
}: {
  value: ProductContent
  errors: Record<string, string>
  onChange: (value: ProductContent) => void
  onBusy: (busy: boolean) => void
}) {
  const { locale } = useLocale()
  const t = productContentMessages[locale]
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const documentInput = useRef<HTMLInputElement>(null)
  const mediaInput = useRef<HTMLInputElement>(null)
  const change = <K extends keyof ProductContent>(key: K, next: ProductContent[K]) =>
    onChange({ ...value, [key]: next })
  function field(id: string, label: string, control: ReactNode, size = 'text', required = false) {
    const message = errors[`content-${id}`]
    return (
      <div className="catalog-field" data-field-size={size}>
        <label htmlFor={`content-${id}`}>
          {label}
          {required && (
            <span className="form-required" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {control}
        {message && (
          <span className="field-error" id={`content-${id}-error`}>
            {message}
          </span>
        )}
      </div>
    )
  }
  function input(
    id: string,
    label: string,
    text: string,
    update: (text: string) => void,
    max = 500,
    required = false,
    size = 'text',
  ) {
    const invalid = Boolean(errors[`content-${id}`])
    return field(
      id,
      label,
      <input
        id={`content-${id}`}
        value={text}
        maxLength={max}
        required={required}
        aria-invalid={invalid}
        aria-describedby={invalid ? `content-${id}-error` : undefined}
        onChange={(e) => update(e.target.value)}
      />,
      size,
      required,
    )
  }
  function vietnameseText(
    id: string,
    label: string,
    text: ProductText,
    update: (text: ProductText) => void,
    required = false,
  ) {
    return input(`${id}-vi`, label, text.vi, (vi) => update({ ...text, vi }), 500, required)
  }
  async function upload(event: ChangeEvent<HTMLInputElement>, document: boolean) {
    const file = event.target.files?.[0]
    const element = event.target
    element.value = ''
    if (!file || busy) return
    const kind = document ? 'document' : file.type === 'video/mp4' ? 'video' : 'image'
    if (
      !(document
        ? file.type === 'application/pdf'
        : ['image/jpeg', 'image/png', 'image/webp', 'video/mp4'].includes(file.type)) ||
      file.size > (document ? 10 : kind === 'video' ? 25 : 5) * 1024 * 1024
    ) {
      setError(t.uploadHint)
      return
    }
    setBusy(true)
    onBusy(true)
    setError('')
    try {
      const asset = await productExperienceApi.upload(file, kind)
      if (document)
        change('certificates', [
          ...value.certificates,
          {
            assetId: asset.id,
            name: file.name.replace(/\.pdf$/i, ''),
            issuer: '',
            number: '',
            issuedOn: null,
            expiresOn: null,
            scope: '',
          },
        ])
      else
        change('media', [
          ...value.media,
          { assetId: asset.id, kind: kind as 'image' | 'video', captionVi: '', captionEn: '', lotCode: '' },
        ])
    } catch {
      setError(t.failed)
    } finally {
      setBusy(false)
      onBusy(false)
    }
  }
  function remove(label: string, action: () => void) {
    return (
      <button
        type="button"
        className="catalog-icon-button"
        onClick={action}
        disabled={busy}
        aria-label={`${t.remove}: ${label}`}
      >
        <OverviewIcon name="trash" size={17} />
      </button>
    )
  }
  function heading(label: string, icon: OverviewIconName, count?: string) {
    return (
      <summary>
        <span className="content-section-icon">
          <OverviewIcon name={icon} size={19} />
        </span>
        <span className="content-section-title">{label}</span>
        {count && <span className="content-section-count">{count}</span>}
        <OverviewIcon name="chevron" size={16} className="content-section-chevron" />
      </summary>
    )
  }
  const termKeys = ['leadTime', 'delivery', 'shippingFee', 'payment', 'claims'] as const
  return (
    <div className="product-content-editor">
      <p className="content-editor-hint">{t.detailHint}</p>
      <details open>
        {heading(t.highlights, 'award', `${value.highlights.length}/4`)}
        <div className="content-editor-section">
          {value.highlights.map((text, index) => (
            <div className="content-editor-entry" key={index}>
              <div className="content-entry-heading">
                <strong>
                  {t.highlights} {index + 1}
                </strong>
                {remove(`${t.highlights} ${index + 1}`, () =>
                  change(
                    'highlights',
                    value.highlights.filter((_, i) => i !== index),
                  ),
                )}
              </div>
              {vietnameseText(
                `highlight-${index}`,
                t.highlights,
                text,
                (next) =>
                  change(
                    'highlights',
                    value.highlights.map((v, i) => (i === index ? next : v)),
                  ),
                true,
              )}
            </div>
          ))}
          {value.highlights.length < 4 && (
            <button
              type="button"
              className="catalog-secondary"
              disabled={busy}
              onClick={() => change('highlights', [...value.highlights, { vi: '', en: '' }])}
            >
              <OverviewIcon name="plus" size={15} />
              {t.add}
            </button>
          )}
        </div>
      </details>
      <details>
        {heading(t.specifications, 'list', `${value.specifications.length}/20`)}
        <div className="content-editor-section">
          <p className="content-editor-hint">{t.specHint}</p>
          {value.specifications.map((spec, index) => {
            const edit = (next: Partial<typeof spec>) =>
              change(
                'specifications',
                value.specifications.map((v, i) => (i === index ? { ...v, ...next } : v)),
              )
            return (
              <div className="content-editor-entry" key={index}>
                <div className="content-entry-heading">
                  <strong>
                    {t.specifications} {index + 1}
                  </strong>
                  {remove(`${t.specifications} ${index + 1}`, () =>
                    change(
                      'specifications',
                      value.specifications.filter((_, i) => i !== index),
                    ),
                  )}
                </div>
                {input(`spec-${index}-name-vi`, t.name, spec.nameVi, (nameVi) => edit({ nameVi }), 100, true)}
                {input(`spec-${index}-value-vi`, t.value, spec.valueVi, (valueVi) => edit({ valueVi }), 300, true)}
              </div>
            )
          })}
          {value.specifications.length < 20 && (
            <button
              type="button"
              className="catalog-secondary"
              disabled={busy}
              onClick={() =>
                change('specifications', [
                  ...value.specifications,
                  { nameVi: '', nameEn: '', valueVi: '', valueEn: '' },
                ])
              }
            >
              <OverviewIcon name="plus" size={15} />
              {t.add}
            </button>
          )}
        </div>
      </details>
      <details>
        {heading(t.media, 'eye', `${value.media.length}/8`)}
        <div className="content-editor-section content-media-section">
          {value.media.map((media, index) => {
            const edit = (next: Partial<typeof media>) =>
              change(
                'media',
                value.media.map((v, i) => (i === index ? { ...v, ...next } : v)),
              )
            return (
              <div className="content-media-entry" key={media.assetId}>
                <MediaPreview media={media} />
                <div className="content-media-fields">
                  <strong className="content-media-title">
                    {media.kind === 'video' ? 'Video' : locale === 'vi' ? 'Ảnh' : 'Photo'} {index + 1}
                  </strong>
                  {input(`media-${index}-vi`, t.caption, media.captionVi, (captionVi) => edit({ captionVi }), 200)}
                  {input(
                    `media-${index}-lot`,
                    t.lot,
                    media.lotCode,
                    (lotCode) => edit({ lotCode }),
                    100,
                    false,
                    'code',
                  )}
                </div>
                {remove(`${t.media} ${index + 1}`, () =>
                  change(
                    'media',
                    value.media.filter((_, i) => i !== index),
                  ),
                )}
              </div>
            )
          })}
          {value.media.length < 8 &&
            field(
              'media-upload',
              t.uploadMedia,
              <div className="content-document-upload">
                <input
                  ref={mediaInput}
                  id="content-media-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,video/mp4"
                  hidden
                  disabled={busy}
                  aria-describedby="content-media-upload-hint"
                  onChange={(e) => {
                    void upload(e, false)
                  }}
                />
                <button
                  type="button"
                  className="catalog-secondary"
                  disabled={busy}
                  onClick={() => mediaInput.current?.click()}
                >
                  <OverviewIcon name="plus" size={16} />
                  {busy ? t.uploading : t.uploadMedia}
                </button>
                <span id="content-media-upload-hint">JPG, PNG, WebP ≤ 5 MB · MP4 ≤ 25 MB</span>
              </div>,
              'standard',
            )}
        </div>
      </details>
      <details>
        {heading(t.certificates, 'document', `${value.certificates.length}/8`)}
        <div className="content-editor-section">
          <p className="content-editor-hint">{t.sellerDeclared}</p>
          {value.certificates.map((cert, index) => {
            const edit = (next: Partial<typeof cert>) =>
              change(
                'certificates',
                value.certificates.map((v, i) => (i === index ? { ...v, ...next } : v)),
              )
            const expiryId = `content-cert-${index}-expires`
            const invalidExpiry = Boolean(errors[expiryId])
            return (
              <div className="content-editor-entry" key={cert.assetId}>
                <div className="content-entry-heading">
                  <strong>
                    {t.certificate} {index + 1}
                  </strong>
                  {remove(cert.name, () =>
                    change(
                      'certificates',
                      value.certificates.filter((_, i) => i !== index),
                    ),
                  )}
                </div>
                {input(`cert-${index}-name`, t.certificate, cert.name, (name) => edit({ name }), 200, true)}
                {input(`cert-${index}-issuer`, t.issuer, cert.issuer, (issuer) => edit({ issuer }), 200, true)}
                {input(`cert-${index}-number`, t.number, cert.number, (number) => edit({ number }), 100, false, 'code')}
                {field(
                  `cert-${index}-issued`,
                  t.issuedOn,
                  <LocalizedDateInput
                    id={`content-cert-${index}-issued`}
                    value={cert.issuedOn ?? ''}
                    onChange={(value) => edit({ issuedOn: value || null })}
                  />,
                  'short',
                )}
                {field(
                  `cert-${index}-expires`,
                  t.expiresOn,
                  <LocalizedDateInput
                    id={expiryId}
                    min={cert.issuedOn ?? undefined}
                    value={cert.expiresOn ?? ''}
                    invalid={invalidExpiry}
                    describedBy={invalidExpiry ? `${expiryId}-error` : undefined}
                    onChange={(value) => edit({ expiresOn: value || null })}
                  />,
                  'short',
                )}
                {input(`cert-${index}-scope`, t.scope, cert.scope, (scope) => edit({ scope }), 500, true)}
              </div>
            )
          })}
          {value.certificates.length < 8 &&
            field(
              'document-upload',
              t.uploadDocument,
              <div className="content-document-upload">
                <input
                  ref={documentInput}
                  id="content-document-upload"
                  type="file"
                  accept="application/pdf"
                  hidden
                  disabled={busy}
                  aria-describedby="content-document-upload-hint"
                  onChange={(e) => {
                    void upload(e, true)
                  }}
                />
                <button
                  type="button"
                  className="catalog-secondary"
                  disabled={busy}
                  onClick={() => documentInput.current?.click()}
                >
                  <OverviewIcon name="plus" size={16} />
                  {busy ? t.uploading : locale === 'vi' ? 'Chọn tệp PDF' : 'Choose PDF'}
                </button>
                <span id="content-document-upload-hint">
                  {locale === 'vi' ? 'Định dạng PDF · Tối đa 10 MB / tệp' : 'PDF format · Up to 10 MB per file'}
                </span>
              </div>,
              'standard',
            )}
        </div>
      </details>
      <details>
        {heading(t.terms, 'box')}
        <div className="content-editor-section">
          {termKeys.map((key) => (
            <div className="content-editor-entry" key={key}>
              {vietnameseText(key, t[key], value[key], (next) => change(key, next))}
            </div>
          ))}
        </div>
      </details>
      {busy && (
        <p role="status" className="content-editor-hint">
          {t.uploading}
        </p>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function MediaPreview({ media }: { media: ProductMedia }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [requested, setRequested] = useState(media.kind === 'image')
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!requested) return
    const controller = new AbortController()
    let objectUrl = ''
    setFailed(false)
    setUrl('')
    void productExperienceApi
      .preview(media.assetId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [media.assetId, requested, attempt])
  return (
    <div className={`content-media-preview${media.kind === 'video' && url ? ' is-video' : ''}`}>
      {url && !failed ? (
        media.kind === 'image' ? (
          <img
            src={url}
            alt={media.captionVi || (vi ? 'Ảnh sản phẩm' : 'Product photo')}
            onError={() => setFailed(true)}
          />
        ) : (
          <video
            src={url}
            controls
            playsInline
            preload="metadata"
            aria-label={media.captionVi || 'Video'}
            onError={() => setFailed(true)}
          />
        )
      ) : failed ? (
        <button type="button" onClick={() => setAttempt((a) => a + 1)}>
          {vi ? 'Tải lại' : 'Retry'}
        </button>
      ) : !requested ? (
        <button type="button" onClick={() => setRequested(true)}>
          <OverviewIcon name="eye" size={22} />
          <span>{vi ? 'Xem video' : 'View video'}</span>
        </button>
      ) : (
        <span role="status">{vi ? 'Đang tải…' : 'Loading…'}</span>
      )}
    </div>
  )
}
