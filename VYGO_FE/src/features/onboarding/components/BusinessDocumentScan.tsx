import { lazy, Suspense, useCallback, useState } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'

// Load the PDF renderer only when a PDF is actually being previewed.
const PdfScanPage = lazy(() => import('./PdfScanPage'))

export type BusinessSubmissionStage = 'ready' | 'reading' | 'submitting' | 'failed'

export default function BusinessDocumentScan({
  url,
  type,
  name,
  uploading,
  reading,
  readText,
  uploadError,
  submissionStage,
  submissionError,
}: {
  url: string
  type: string
  name: string
  uploading: boolean
  reading: boolean
  readText: boolean
  uploadError: string
  submissionStage?: BusinessSubmissionStage
  submissionError?: string
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [preview, setPreview] = useState<{ url: string; ready: boolean } | null>(null)
  const onPreview = useCallback((ready: boolean) => setPreview({ url, ready }), [url])
  const ready = !!url && preview?.url === url && preview.ready
  const failed = !!url && preview?.url === url && !preview.ready
  const busy = uploading || reading || submissionStage === 'reading' || submissionStage === 'submitting'
  const stage = uploadError
    ? 'error'
    : uploading
      ? 'uploading'
      : (submissionStage ?? (reading ? 'reading' : readText ? 'read' : 'manual'))
  const titles = {
    error: vi ? 'Chưa tải được tài liệu' : 'Could not upload the document',
    uploading: vi ? 'Đang tải tài liệu lên…' : 'Uploading the document…',
    reading: vi ? 'Đang đọc giấy tờ…' : 'Reading the document…',
    read: vi ? 'Đã đọc tài liệu' : 'Document read',
    manual: vi ? 'Chưa đọc được nội dung' : 'Could not read the contents',
    ready: vi ? 'Tài liệu đã lưu' : 'Saved document',
    submitting: vi ? 'Đang gửi giấy tờ cho Admin…' : 'Submitting the document for review…',
    failed: vi ? 'Chưa gửi được giấy tờ' : 'Could not submit the document',
  }
  const details = {
    error: uploadError,
    uploading: '',
    reading: vi
      ? 'Đang tìm mã số thuế, tên và địa chỉ trên giấy tờ.'
      : 'Reading the tax ID, business name and address.',
    read: vi
      ? 'Bạn có thể sửa thông tin bên dưới trước khi điền vào hồ sơ.'
      : 'Review or edit the fields below before filling in your profile.',
    manual: vi
      ? 'Bạn có thể điền thông tin bên dưới hoặc đọc lại.'
      : 'You can enter details below or read the document again.',
    ready: '',
    submitting: '',
    failed: submissionError,
  }
  return (
    <section
      className={`business-scan-scene${busy ? ' is-working' : ''}${ready ? ' is-preview-ready' : ''}`}
      aria-label={vi ? 'Bản gốc và kết quả OCR' : 'Original document and OCR result'}
    >
      <div className="business-scan-scene-heading">
        <span>
          <i />
          {vi ? 'BẢN GỐC CỦA BẠN' : 'YOUR ORIGINAL'}
        </span>
        <small>
          {type === 'application/pdf'
            ? vi
              ? 'PDF · Trang 1'
              : 'PDF · Page 1'
            : vi
              ? 'Tài liệu đã chọn'
              : 'Selected document'}
        </small>
      </div>
      <div className="business-scan-document-wrap">
        <div className="business-scan-document">
          <div className="business-scan-document-content">
            {url &&
              (type === 'application/pdf' ? (
                <Suspense fallback={null}>
                  <PdfScanPage key={url} url={url} onPreview={onPreview} />
                </Suspense>
              ) : (
                <img key={url} src={url} alt={name} onLoad={() => onPreview(true)} onError={() => onPreview(false)} />
              ))}
          </div>
          {!ready && (
            <div className="business-scan-preview-placeholder">
              <OverviewIcon name="document" size={32} />
              <span>
                {failed
                  ? vi
                    ? 'Chưa thể mở bản xem trước'
                    : 'Preview unavailable'
                  : uploadError
                    ? vi
                      ? 'Chưa có bản xem trước'
                      : 'No preview available'
                    : vi
                      ? 'Đang mở bản gốc…'
                      : 'Opening your original…'}
              </span>
              <small>{name}</small>
            </div>
          )}
          {busy && ready && (
            <div className="business-scan-light" aria-hidden="true">
              <span />
            </div>
          )}
          <span className="business-scan-corner corner-tl" aria-hidden="true" />
          <span className="business-scan-corner corner-tr" aria-hidden="true" />
          <span className="business-scan-corner corner-bl" aria-hidden="true" />
          <span className="business-scan-corner corner-br" aria-hidden="true" />
        </div>
      </div>
      <div
        key={stage}
        className={`business-scan-glass${stage === 'error' || stage === 'manual' || stage === 'failed' ? ' is-attention' : ''}`}
        role={stage === 'error' || stage === 'failed' ? 'alert' : 'status'}
        aria-atomic="true"
      >
        <div className="business-scan-glass-top">
          <span className={`business-scan-glass-icon${busy ? ' is-spinning' : ''}`}>
            <OverviewIcon name={busy ? 'eye' : 'document'} size={21} />
          </span>
        </div>
        <h3>{titles[stage]}</h3>
        {details[stage] && <p>{details[stage]}</p>}
      </div>
    </section>
  )
}
