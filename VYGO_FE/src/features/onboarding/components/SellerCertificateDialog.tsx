import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { sellerOnboardingMessages } from '../i18n/sellerOnboardingMessages'
import { removeSellerFile } from '../model/sellerOnboarding'
import type { SellerAttachment, SellerCertificate } from '../model/sellerOnboarding'
import SellerFilePicker from './SellerFilePicker'
import { usePendingUploads } from '../model/uploadActivity'
import CertificateOcrCheck from './CertificateOcrCheck'
import SellerCertificateReadFields from './SellerCertificateReadFields'
import { parseCalendarDate } from '../../../shared/i18n/calendarDate'
import CertificateUpload from './CertificateUpload'
import { onboardingError } from '../api/onboardingApi'

type CertificateField = 'name' | 'number' | 'issuer' | 'scope' | 'expiry'

export default function SellerCertificateDialog({
  initial,
  userId,
  editing,
  viewing,
  status,
  filePreview,
  children,
  onClose,
  onEdit,
  onCreate,
  onSave,
  automaticUpload = false,
  saveLabel,
  onStorageError,
}: {
  initial: SellerCertificate
  userId: string
  editing: boolean
  viewing?: boolean
  onClose: () => void
  onEdit?: () => void
  onCreate?: () => void
  onSave: (certificate: SellerCertificate) => void | Promise<void>
  automaticUpload?: boolean
  saveLabel?: string
  onStorageError: () => void
  status?: ReactNode
  filePreview?: ReactNode
  children?: ReactNode
}) {
  const { locale } = useLocale()
  const copy = sellerOnboardingMessages[locale]
  const readOnly = viewing === true
  const dialog = useRef<HTMLDialogElement>(null)
  const [certificate, setCertificate] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [uploadBusy, setUploadBusy] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [errors, setErrors] = useState<Partial<Record<CertificateField | 'file', string>>>({})
  const [ocrState, setOcrState] = useState<{ fileId: string; loading: boolean } | null>(null)
  const ocrLoading = !readOnly && !!certificate.file && (ocrState?.fileId !== certificate.file.id || ocrState.loading)
  const pendingUploads = usePendingUploads(userId)
  const temporaryFiles = useRef<SellerAttachment[]>([])
  const keptFile = useRef<string | null>(null)
  const [today] = useState(() => {
    const date = new Date()
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  })

  useEffect(() => {
    const element = dialog.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    const files = temporaryFiles.current
    const kept = keptFile
    document.body.style.overflow = 'hidden'
    element?.showModal()
    return () => {
      element?.close()
      if (document.body.style.overflow === 'hidden') document.body.style.overflow = overflow
      previous?.focus()
      for (const file of files) if (file.id !== kept.current) void removeSellerFile(userId, file)
    }
  }, [userId])

  function update<K extends keyof SellerCertificate>(key: K, value: SellerCertificate[K]) {
    setCertificate((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  function close() {
    if (readOnly || (!pendingUploads && !saving && !uploadBusy)) onClose()
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (pendingUploads || ocrLoading || saving) return
    const invalid: typeof errors = {}
    for (const key of ['name', 'number', 'issuer', 'scope'] as const) {
      if (!certificate[key].trim()) invalid[key] = copy.required
    }
    if (!certificate.noExpiry && (!/^\d{4}-\d{2}-\d{2}$/.test(certificate.expiry) || certificate.expiry < today))
      invalid.expiry = copy.certificateExpiryInvalid
    if (!certificate.file) invalid.file = copy.certificateFileRequired
    setErrors(invalid)
    const first = Object.keys(invalid)[0]
    if (first) {
      if (first === 'file') dialog.current?.querySelector<HTMLInputElement>('input[type="file"]')?.focus()
      else document.getElementById(`certificate-${initial.id}-${first}`)?.focus()
      return
    }
    setSaving(true)
    setSaveError('')
    try {
      keptFile.current = certificate.file?.id ?? null
      await onSave({
        ...certificate,
        expiry: certificate.noExpiry ? '' : certificate.expiry,
        name: certificate.name.trim(),
        number: certificate.number.trim(),
        issuer: certificate.issuer.trim(),
        scope: certificate.scope.trim(),
      })
      onClose()
    } catch (error) {
      keptFile.current = null
      setSaveError(onboardingError(error, locale === 'vi'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="seller-onboarding seller-certificate-dialog-scope">
      <dialog
        ref={dialog}
        className={`seller-certificate-dialog${readOnly ? ' is-viewing' : ''}`}
        aria-labelledby="seller-certificate-dialog-title"
        aria-describedby="seller-certificate-dialog-description"
        onCancel={(event) => {
          event.preventDefault()
          close()
        }}
        onClick={(event) => {
          if (event.target !== dialog.current) return
          const bounds = dialog.current.getBoundingClientRect()
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          )
            close()
        }}
      >
        <header className="seller-dialog-heading">
          <span className="seller-dialog-icon">
            <OverviewIcon name="document" />
          </span>
          <div>
            <h2 id="seller-certificate-dialog-title">
              {readOnly ? copy.certificateModalView : editing ? copy.certificateModalEdit : copy.certificateModalTitle}
            </h2>
            <p className="sr-only" id="seller-certificate-dialog-description">
              {copy.certificatesHint}
            </p>
          </div>
          {readOnly && status}
        </header>
        {automaticUpload && !readOnly ? (
          <CertificateUpload
            initial={initial}
            userId={userId}
            forReview={Boolean(saveLabel)}
            onSave={onSave}
            onClose={onClose}
            onBusyChange={setUploadBusy}
            onStorageError={onStorageError}
          />
        ) : (
          <form
            className={ocrLoading ? 'is-reading-ocr' : undefined}
            aria-busy={ocrLoading || saving}
            onSubmit={(event) => {
              event.stopPropagation()
              if (readOnly) event.preventDefault()
              else void save(event)
            }}
            noValidate
          >
            <fieldset className="certificate-form-content" disabled={ocrLoading || saving} inert={ocrLoading}>
              {!readOnly && status && <div className="seller-certificate-review-status">{status}</div>}
              {readOnly ? (
                <SellerCertificateReadFields certificate={certificate} />
              ) : (
                <div className="seller-form-grid">
                  {(['name', 'number', 'issuer', 'scope'] as const).map((key) => {
                    const id = `certificate-${initial.id}-${key}`
                    return (
                      <div
                        key={key}
                        className={`seller-field${key === 'name' || key === 'scope' ? ' seller-full' : ''}`}
                        data-field-size={key === 'number' ? 'code' : 'text'}
                      >
                        <label htmlFor={id}>
                          {key === 'name' ? copy.certificateName : copy[key]}
                          <span className="form-required" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <input
                          id={id}
                          type="text"
                          maxLength={200}
                          required
                          value={certificate[key]}
                          onChange={(event) => update(key, event.target.value)}
                          aria-invalid={Boolean(errors[key])}
                          aria-describedby={errors[key] ? `${id}-error` : undefined}
                        />
                        {errors[key] && (
                          <span id={`${id}-error`} className="seller-error" role="alert">
                            {errors[key]}
                          </span>
                        )}
                      </div>
                    )
                  })}
                  <div className="seller-field certificate-expiry-row">
                    <label htmlFor={`certificate-${initial.id}-expiry`}>
                      {copy.expiry}
                      {!certificate.noExpiry && (
                        <span className="form-required" aria-hidden="true">
                          *
                        </span>
                      )}
                    </label>
                    <div className="certificate-expiry-controls">
                      <fieldset
                        className="certificate-expiry-date"
                        data-field-size="short"
                        disabled={certificate.noExpiry === true}
                      >
                        <LocalizedDateInput
                          id={`certificate-${initial.id}-expiry`}
                          value={certificate.expiry}
                          min={today}
                          required={!certificate.noExpiry}
                          invalid={Boolean(errors.expiry)}
                          describedBy={errors.expiry ? `certificate-${initial.id}-expiry-error` : undefined}
                          onChange={(value) => update('expiry', value)}
                        />
                      </fieldset>
                      <label className="certificate-no-expiry">
                        <input
                          type="checkbox"
                          checked={certificate.noExpiry === true}
                          onChange={(event) => {
                            update('noExpiry', event.target.checked)
                            if (event.target.checked) update('expiry', '')
                          }}
                        />
                        {locale === 'vi'
                          ? 'Chứng chỉ không ghi ngày hết hạn (cần xác minh trạng thái nguồn)'
                          : 'Certificate has no expiry date (source status must be verified)'}
                      </label>
                    </div>
                    {errors.expiry && (
                      <span id={`certificate-${initial.id}-expiry-error`} className="seller-error" role="alert">
                        {errors.expiry}
                      </span>
                    )}
                  </div>
                </div>
              )}
              <section
                className="seller-certificate-dialog-file"
                data-field-size="standard"
                aria-labelledby="seller-certificate-file-title"
              >
                <h3 id="seller-certificate-file-title">
                  {copy.certificateFile}
                  {!readOnly && ' *'}
                </h3>
                {readOnly ? (
                  <div className="seller-certificate-view-file">
                    {filePreview ?? certificate.file?.name ?? copy.noFileSelected}
                  </div>
                ) : (
                  <SellerFilePicker
                    userId={userId}
                    value={certificate.file}
                    inline
                    onStorageError={onStorageError}
                    onChange={(value) => {
                      if (value) temporaryFiles.current.push(value)
                      update('file', value)
                    }}
                  />
                )}
                {errors.file && (
                  <p className="seller-error" role="alert">
                    {errors.file}
                  </p>
                )}
              </section>
              {!readOnly && certificate.file && (
                <CertificateOcrCheck
                  fileId={certificate.file.id}
                  compact
                  autoApply={certificate.file.id !== initial.file?.id}
                  onLoadingChange={setOcrState}
                  onApply={(fields) => {
                    const expiry = parseCalendarDate(fields.expiry ?? '', 'en')
                    const noExpiry = !expiry && fields.noExpiry === 'true'
                    setCertificate((current) => ({
                      ...current,
                      name: fields.name?.trim().slice(0, 200) || current.name,
                      number: fields.number?.trim().slice(0, 200) || current.number,
                      issuer: fields.issuer?.trim().slice(0, 200) || current.issuer,
                      scope: fields.scope?.trim().slice(0, 200) || current.scope,
                      expiry: noExpiry ? '' : expiry || current.expiry,
                      noExpiry: expiry || noExpiry ? noExpiry : current.noExpiry,
                    }))
                    setErrors({})
                  }}
                />
              )}
              {children}
              {saveError && (
                <p className="seller-error" role="alert">
                  {saveError}
                </p>
              )}
              <footer className="seller-actions">
                {readOnly ? (
                  <>
                    {onCreate && (
                      <button
                        type="button"
                        className="seller-secondary"
                        disabled={pendingUploads > 0}
                        onClick={onCreate}
                      >
                        {copy.certificateNew}
                      </button>
                    )}
                    {onEdit && (
                      <button type="button" className="seller-secondary" disabled={pendingUploads > 0} onClick={onEdit}>
                        {copy.certificateEdit}
                      </button>
                    )}
                  </>
                ) : (
                  <button className="seller-primary" type="submit" disabled={pendingUploads > 0}>
                    {saving
                      ? saveLabel
                        ? copy.certificateSubmitting
                        : copy.certificateSavingDraft
                      : pendingUploads
                        ? copy.savingFile
                        : (saveLabel ?? copy.certificateSave)}
                  </button>
                )}
                <button
                  type="button"
                  className="seller-secondary"
                  disabled={!readOnly && pendingUploads > 0}
                  onClick={close}
                >
                  {readOnly ? copy.close : copy.cancel}
                </button>
              </footer>
            </fieldset>
            {ocrLoading && (
              <div className="certificate-ocr-overlay" role="status" aria-live="polite">
                <span className="certificate-ocr-loader" aria-hidden="true" />
                <span>{locale === 'vi' ? 'Đang đọc OCR…' : 'Reading with OCR…'}</span>
              </div>
            )}
          </form>
        )}
      </dialog>
    </div>
  )
}
