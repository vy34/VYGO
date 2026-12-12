import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { verificationApi } from '../api/verificationApi'
import type { BusinessReadReport } from '../api/verificationApi'
import type { SellerCompany } from '../model/sellerOnboarding'
import BusinessDocumentScan from './BusinessDocumentScan'
import type { BusinessSubmissionStage } from './BusinessDocumentScan'
import '../styles/certificate-review.css'

const identityFields = ['taxId', 'companyName', 'address'] as const
export type BusinessIdentity = Pick<SellerCompany, (typeof identityFields)[number]>

const pending = new Map<string, Promise<BusinessReadReport>>()
function read(fileId: string, rescan: boolean) {
  const key = `${fileId}:${rescan}`
  const existing = pending.get(key)
  if (existing) return existing
  const request = verificationApi.readBusinessDocument(fileId, rescan)
  pending.set(key, request)
  const clear = () => pending.delete(key)
  void request.then(clear, clear)
  return request
}

export default function BusinessDocumentCheck({
  fileId,
  fileName,
  uploading,
  uploadError,
  open,
  documentUrl,
  documentType,
  onClose,
  onChoose,
  onApply,
  submissionStage,
  submissionError,
  onRetrySubmission,
}: {
  fileId: string | null
  fileName: string
  uploading: boolean
  uploadError: string
  open: boolean
  documentUrl: string
  documentType: string
  onClose: () => void
  onChoose: () => void
  onApply: (identity: Partial<BusinessIdentity>) => void
  submissionStage?: BusinessSubmissionStage
  submissionError?: string
  onRetrySubmission?: () => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const formId = useId()
  const automatic = submissionStage !== undefined
  const [retry, setRetry] = useState<{ fileId: string; count: number }>()
  const attempt = retry?.fileId === fileId ? retry.count : 0
  const resultKey = `${fileId}:${attempt}`
  const [loaded, setLoaded] = useState<{ key: string; report: BusinessReadReport | null }>()
  useEffect(() => {
    if (automatic || !fileId || !open || loaded?.key === resultKey) return
    let active = true
    void read(fileId, attempt > 0).then(
      (report) => {
        if (active) setLoaded({ key: resultKey, report })
      },
      () => {
        if (active) setLoaded({ key: resultKey, report: null })
      },
    )
    return () => {
      active = false
    }
  }, [automatic, fileId, open, attempt, resultKey, loaded?.key])

  const reading = !automatic && !!fileId && loaded?.key !== resultKey
  const busy = uploading || reading || submissionStage === 'reading' || submissionStage === 'submitting'
  const report = loaded?.key === resultKey ? loaded.report : null
  const canApply = !automatic && !!fileId && !busy && !uploadError
  const fieldLabels = vi
    ? { taxId: 'Mã số thuế', companyName: 'Tên doanh nghiệp', address: 'Địa chỉ trụ sở' }
    : { taxId: 'Tax ID', companyName: 'Company name', address: 'Registered address' }
  const fieldLimits = { taxId: 14, companyName: 200, address: 500 }
  const readText = !!report?.extractedText || !!report?.documentIdentity

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    event.stopPropagation()
    const data = new FormData(event.currentTarget)
    const identity: Partial<BusinessIdentity> = {}
    for (const field of identityFields) {
      const value = String(data.get(field) ?? '').trim()
      if (value) identity[field] = value
    }
    onApply(identity)
    onClose()
  }

  if (!open) return null
  return (
    <BusinessDocumentDialog
      title={vi ? 'Đọc thông tin từ giấy tờ' : 'Read details from a document'}
      closeDisabled={automatic && busy}
      onClose={onClose}
    >
      {fileName && (
        <div className="business-verification-workspace has-document">
          <BusinessDocumentScan
            url={documentUrl}
            type={documentType}
            name={fileName}
            uploading={uploading}
            reading={reading}
            readText={readText}
            uploadError={uploadError}
            submissionStage={submissionStage}
            submissionError={submissionError}
          />
        </div>
      )}
      <div className="business-process-file">
        <span className="business-process-file-icon">
          <OverviewIcon name="document" size={26} />
        </span>
        <div>
          <strong>{fileName || (vi ? 'Chọn tài liệu' : 'Choose document')}</strong>
          <p>
            {vi ? 'PDF, PNG, JPG · Tối đa 15 MB · Đọc tối đa 5 trang' : 'PDF, PNG, JPG · Up to 15 MB · Up to 5 pages'}
          </p>
        </div>
        <button type="button" disabled={busy} onClick={onChoose}>
          {fileName ? (vi ? 'Chọn tệp khác' : 'Replace file') : vi ? 'Chọn tệp' : 'Choose file'}
          <OverviewIcon name="arrow" size={16} />
        </button>
      </div>
      {!uploadError && onRetrySubmission && (
        <button type="button" className="business-document-retry" onClick={onRetrySubmission}>
          {vi ? 'Thử lại' : 'Try again'}
        </button>
      )}
      {canApply && (
        <div className="business-process-result">
          <form id={formId} key={resultKey} className="business-ocr-form" onSubmit={apply}>
            <h3>{vi ? 'Thông tin đưa vào hồ sơ' : 'Details to add to your profile'}</h3>
            {identityFields.map((field) => (
              <label key={field} data-field-size={field === 'taxId' ? 'code' : 'text'}>
                <span>{fieldLabels[field]}</span>
                <input
                  name={field}
                  maxLength={fieldLimits[field]}
                  pattern={field === 'taxId' ? '[0-9]{10}(-?[0-9]{3})?' : undefined}
                  defaultValue={(report?.documentIdentity?.[field] || (field === 'taxId' ? report?.taxId : '') || '')
                    .trim()
                    .slice(0, fieldLimits[field])}
                />
              </label>
            ))}
          </form>
          <button
            type="button"
            className="business-document-retry"
            onClick={() => setRetry({ fileId, count: attempt + 1 })}
          >
            {vi ? 'Đọc lại tài liệu' : 'Read document again'}
          </button>
          {report?.extractedText && (
            <details className="certificate-ocr-transcript">
              <summary>
                <OverviewIcon name="list" size={15} />
                <span>{vi ? 'Xem văn bản OCR' : 'View OCR text'}</span>
                <OverviewIcon name="down" size={14} />
              </summary>
              <pre tabIndex={0} aria-label={vi ? 'Văn bản OCR' : 'OCR text'}>
                {report.extractedText}
              </pre>
            </details>
          )}
        </div>
      )}
      <footer className="business-process-footer">
        <span>
          {automatic
            ? vi
              ? 'Giấy tờ mới được gửi Admin sau khi đọc.'
              : 'New documents are sent for admin review after reading.'
            : vi
              ? 'Admin sẽ xác nhận giấy tờ khi thẩm định.'
              : 'An admin will confirm the document during review.'}
        </span>
        {canApply ? (
          <button type="submit" form={formId}>
            {vi ? 'Điền vào hồ sơ' : 'Fill in profile'}
          </button>
        ) : (
          <button type="button" disabled={automatic && busy} onClick={onClose}>
            {vi ? 'Đóng' : 'Close'}
          </button>
        )}
      </footer>
    </BusinessDocumentDialog>
  )
}

function BusinessDocumentDialog({
  title,
  closeDisabled,
  onClose,
  children,
}: {
  title: string
  closeDisabled: boolean
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const { locale } = useLocale()
  useEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog?.showModal()
    return () => {
      dialog?.close()
      if (document.body.style.overflow === 'hidden') document.body.style.overflow = overflow
      previous?.focus()
    }
  }, [])
  return createPortal(
    <dialog
      ref={ref}
      className="business-process-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!closeDisabled) onClose()
      }}
    >
      <header>
        <span className="business-process-header-icon">
          <OverviewIcon name="document" size={23} />
        </span>
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          disabled={closeDisabled}
          onClick={onClose}
          aria-label={locale === 'vi' ? 'Đóng' : 'Close'}
        >
          <OverviewIcon name="close" size={20} />
        </button>
      </header>
      <div className="business-process-body">{children}</div>
    </dialog>,
    document.body,
  )
}
