import { useEffect, useId, useRef, useState } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { sellerOnboardingMessages } from '../i18n/sellerOnboardingMessages'
import { removeSellerFile, storeSellerFile } from '../model/sellerOnboarding'
import type { SellerAttachment } from '../model/sellerOnboarding'
import { useSellerFileUrl } from '../hooks/useSellerFileUrl'
import DocumentPreview from './DocumentPreview'
import { onboardingError } from '../api/onboardingApi'
import { verificationApi } from '../api/verificationApi'
import { startUpload } from '../model/uploadActivity'
import BusinessDocumentCheck from './BusinessDocumentCheck'
import type { BusinessIdentity } from './BusinessDocumentCheck'

export default function SellerFilePicker({
  userId,
  value,
  onChange,
  image = false,
  title,
  onStorageError,
  onApplyBusinessIdentity,
  onSubmitBusinessDocument,
  inline = false,
}: {
  userId: string
  value: SellerAttachment | null
  onChange: (file: SellerAttachment | null) => void
  image?: boolean
  title?: string
  onStorageError: () => void
  onApplyBusinessIdentity?: (identity: Partial<BusinessIdentity>) => void
  onSubmitBusinessDocument?: (file: SellerAttachment, identity: Partial<BusinessIdentity>) => Promise<void>
  inline?: boolean
}) {
  const { locale } = useLocale()
  const copy = sellerOnboardingMessages[locale]
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const { url, missing } = useSellerFileUrl(userId, value)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(false)
  const [processOpen, setProcessOpen] = useState(false)
  const [selectedName, setSelectedName] = useState('')
  const [scanPreview, setScanPreview] = useState<{ url: string; type: string; fileId: string | null } | null>(null)
  const [submission, setSubmission] = useState<{
    file: SellerAttachment
    stage: 'reading' | 'submitting' | 'failed'
    identity?: Partial<BusinessIdentity>
    error?: string
  }>()
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const localPreviewUrl = scanPreview?.url
  useEffect(
    () => () => {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl)
    },
    [localPreviewUrl],
  )
  const document = submission?.file ?? value
  const useLocalPreview = scanPreview && (busy || scanPreview.fileId === document?.id)
  const verifyBusiness = !!onApplyBusinessIdentity
  const working = busy || submission?.stage === 'reading' || submission?.stage === 'submitting'
  const compact = verifyBusiness && !!value
  const size = value
    ? value.size >= 1024 * 1024
      ? `${(value.size / (1024 * 1024)).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`
      : `${Math.max(1, value.size / 1024).toLocaleString(locale, { maximumFractionDigits: 0 })} KB`
    : ''

  async function submitBusinessDocument(file: SellerAttachment, extracted?: Partial<BusinessIdentity>) {
    if (!onSubmitBusinessDocument) return
    let identity = extracted
    if (!identity) {
      setSubmission({ file, stage: 'reading' })
      const report = await verificationApi.readBusinessDocument(file.id, false).catch(() => null)
      if (!active.current) return
      const parsed = report?.documentIdentity
      const taxId = (parsed?.taxId ?? report?.taxId ?? '').trim()
      const companyName = parsed?.companyName?.trim().slice(0, 200)
      const address = parsed?.address?.trim().slice(0, 500)
      identity = {
        taxId: /^(?:\d{10}|\d{13}|\d{10}-\d{3})$/.test(taxId) ? taxId : undefined,
        companyName: companyName && companyName.length >= 2 ? companyName : undefined,
        address: address && address.length >= 2 ? address : undefined,
      }
    }
    setSubmission({ file, stage: 'submitting', identity })
    try {
      await onSubmitBusinessDocument(file, identity)
      if (active.current) {
        setSubmission(undefined)
        setProcessOpen(false)
      }
    } catch (cause) {
      if (active.current)
        setSubmission({ file, stage: 'failed', identity, error: onboardingError(cause, locale === 'vi') })
    }
  }

  function closeReading() {
    if (onSubmitBusinessDocument && working) return
    if (submission?.stage === 'failed') void removeSellerFile(userId, submission.file)
    setSubmission(undefined)
    setProcessOpen(false)
  }

  return (
    <div
      className={`seller-file${image ? ' seller-file-image' : ''}${value ? ' has-file' : ''}${verifyBusiness ? ' seller-legal-file' : ''}${inline ? ' seller-file-inline' : ''}`}
    >
      {image &&
        (url ? (
          <img src={url} alt={value?.name ?? ''} />
        ) : (
          <span className="seller-image-placeholder">
            <OverviewIcon name="box" size={32} />
          </span>
        ))}
      {!image && !inline && (
        <span className="seller-file-symbol">
          {value ? (
            <>
              <OverviewIcon name="document" size={23} />
              <small>{value.type === 'application/pdf' ? 'PDF' : 'IMG'}</small>
            </>
          ) : (
            <OverviewIcon name="document" size={26} />
          )}
        </span>
      )}
      <div className="seller-file-content">
        <div className="seller-file-info">
          <strong title={value?.name}>
            {value?.name ??
              (inline ? copy.noFileSelected : image ? copy.productImage : (title ?? copy.certificateFile))}
          </strong>
          {!inline && (
            <div className="seller-file-meta">
              {!compact && (
                <p>
                  {value ? `${size}${image ? '' : ` · ${copy.pending}`}` : image ? copy.imageHint : copy.licenseHint}
                </p>
              )}
              {compact && (
                <button
                  type="button"
                  className="seller-file-replace"
                  disabled={working}
                  onClick={() => setProcessOpen(true)}
                >
                  {locale === 'vi' ? 'Đọc hoặc thay tệp' : 'Read or replace file'}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="seller-file-actions">
          {verifyBusiness ? (
            !value && (
              <button
                type="button"
                className="seller-file-button"
                disabled={working}
                onClick={() => setProcessOpen(true)}
              >
                {copy.selectFile}
              </button>
            )
          ) : inline ? (
            <button
              type="button"
              className="seller-file-button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              {busy ? copy.savingFile : value ? copy.replaceFile : copy.selectFile}
            </button>
          ) : (
            <label className="seller-file-button" htmlFor={id}>
              {busy ? copy.savingFile : value ? copy.replaceFile : copy.selectFile}
            </label>
          )}
          <input
            ref={inputRef}
            className="seller-visually-hidden"
            id={id}
            type="file"
            disabled={working}
            aria-label={image ? copy.productImage : copy.selectFile}
            accept={image ? 'image/png,image/jpeg,image/webp' : 'application/pdf,image/png,image/jpeg'}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file) return
              setSelectedName(file.name)
              const types = image
                ? ['image/png', 'image/jpeg', 'image/webp']
                : ['application/pdf', 'image/png', 'image/jpeg']
              if (!types.includes(file.type) || file.size === 0 || file.size > (image ? 5 : 15) * 1024 * 1024) {
                setError(copy.invalidFile)
                return
              }
              if (submission?.stage === 'failed') void removeSellerFile(userId, submission.file)
              setSubmission(undefined)
              if (verifyBusiness) setScanPreview({ url: URL.createObjectURL(file), type: file.type, fileId: null })
              setBusy(true)
              setError('')
              if (verifyBusiness) setProcessOpen(true)
              const finishUpload = startUpload(userId)
              void storeSellerFile(userId, file)
                .then((result) => {
                  if (!result.persisted) onStorageError()
                  if (verifyBusiness) {
                    setScanPreview((current) => (current ? { ...current, fileId: result.attachment.id } : null))
                  }
                  if (onSubmitBusinessDocument) {
                    if (active.current) void submitBusinessDocument(result.attachment)
                  } else {
                    onChange(result.attachment)
                  }
                })
                .catch((error) => setError(onboardingError(error, locale === 'vi')))
                .finally(() => {
                  setBusy(false)
                  finishUpload()
                })
            }}
          />
          {url && (
            <button
              type="button"
              className="seller-preview-button"
              onClick={() => setPreview(true)}
              aria-label={compact || inline ? `${copy.preview}: ${value?.name}` : undefined}
              title={compact || inline ? copy.preview : undefined}
            >
              <OverviewIcon name="eye" size={17} />
              {!compact && !inline && copy.preview}
            </button>
          )}
          {value && (
            <button
              type="button"
              className="seller-file-remove"
              disabled={working}
              onClick={() => {
                onChange(null)
                setError('')
                setScanPreview(null)
              }}
              aria-label={`${copy.remove}: ${value.name}`}
              title={compact || inline ? copy.remove : undefined}
            >
              <OverviewIcon name={compact ? 'trash' : 'close'} size={17} />
              {!compact && !inline && copy.remove}
            </button>
          )}
        </div>
        {(error || missing) && (
          <p className="seller-error" role="alert">
            {error || copy.fileMissing}
          </p>
        )}
      </div>
      {preview && url && (
        <DocumentPreview
          url={url}
          name={value?.name ?? ''}
          type={value?.type ?? ''}
          onClose={() => setPreview(false)}
        />
      )}
      {onApplyBusinessIdentity && (
        <BusinessDocumentCheck
          fileId={busy || (processOpen && error) ? null : (value?.id ?? null)}
          fileName={busy || error ? selectedName : (document?.name ?? '')}
          uploading={busy}
          uploadError={error}
          documentUrl={error ? '' : useLocalPreview ? scanPreview.url : url}
          documentType={useLocalPreview ? scanPreview.type : (document?.type ?? '')}
          open={processOpen}
          onClose={closeReading}
          onChoose={() => inputRef.current?.click()}
          onApply={onApplyBusinessIdentity}
          submissionStage={onSubmitBusinessDocument ? (submission?.stage ?? 'ready') : undefined}
          submissionError={submission?.error}
          onRetrySubmission={
            submission?.stage === 'failed'
              ? () => void submitBusinessDocument(submission.file, submission.identity)
              : undefined
          }
        />
      )}
    </div>
  )
}
