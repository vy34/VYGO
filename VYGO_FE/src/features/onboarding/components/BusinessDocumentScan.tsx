import { lazy, Suspense, useCallback, useState } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'

// Load the PDF renderer only when a PDF is actually being previewed.
const PdfScanPage = lazy(() => import('./PdfScanPage'))

export default function BusinessDocumentScan({
  url,
  type,
  name,
  busy,
  settled,
  matched,
  activeStep,
  stage,
  uploading,
  uploadError,
  resultText,
}: {
  url: string
  type: string
  name: string
  busy: boolean
  settled: boolean
  matched: boolean
  activeStep: number
  stage: string
  uploading: boolean
  uploadError: string
  resultText: string
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [preview, setPreview] = useState<{ url: string; ready: boolean } | null>(null)
  const onPreview = useCallback((ready: boolean) => setPreview({ url, ready }), [url])
  const ready = !!url && preview?.url === url && preview.ready
  const failed = !!url && preview?.url === url && !preview.ready
  const titles = vi
    ? ['Đang tiếp nhận tài liệu', 'Đang đọc từng chi tiết', 'Đang tra cứu doanh nghiệp', 'Đang đối chiếu dữ liệu']
    : ['Receiving your document', 'Reading every detail', 'Looking up the business', 'Comparing the details']
  const details = vi
    ? [
        'Bản gốc đang được tải vào hồ sơ của bạn.',
        'Nhận diện mã số thuế, tên và địa chỉ trên giấy tờ.',
        'Tìm bản ghi trên Cổng thông tin Quốc gia.',
        'So sánh thông tin trên giấy tờ với dữ liệu tra cứu.',
      ]
    : [
        'Your original is being added to your profile.',
        'Reading the tax ID, business name and address.',
        'Finding the record on the National Portal.',
        'Checking document fields against the registry.',
      ]
  const queued = busy && !uploading && stage === 'Queued'
  const title = settled
    ? matched
      ? vi
        ? 'Thông tin đã trùng khớp'
        : 'Your details match'
      : vi
        ? 'Có thông tin cần xem lại'
        : 'A closer look is needed'
    : queued
      ? vi
        ? 'Đang chờ đọc tài liệu'
        : 'Waiting to read your document'
      : titles[activeStep]
  const detail =
    uploadError ||
    (settled
      ? resultText
      : queued
        ? vi
          ? 'Tài liệu đã tải lên. Hệ thống đang chuẩn bị đọc nội dung.'
          : 'Document uploaded. Preparing to read its contents.'
        : details[activeStep])
  const icons = ['document', 'eye', 'globe', 'shield'] as const
  const messageKey = settled ? (matched ? 'matched' : 'attention') : uploading ? 'uploading' : stage
  return (
    <section
      className={`business-scan-scene${busy ? ' is-working' : ''}${ready ? ' is-preview-ready' : ''}${matched ? ' is-verified' : ''}`}
      aria-label={vi ? 'Quét trên bản gốc tài liệu' : 'Scanning your original document'}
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
              <small>
                {failed ? (vi ? 'Quá trình kiểm tra vẫn tiếp tục.' : 'Verification continues independently.') : name}
              </small>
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
        key={messageKey}
        className={`business-scan-glass${settled && !matched ? ' is-attention' : ''}`}
        role={uploadError ? 'alert' : 'status'}
        aria-atomic="true"
      >
        <div className="business-scan-glass-top">
          <span className={`business-scan-glass-icon${busy ? ' is-spinning' : ''}`}>
            <OverviewIcon name={settled ? (matched ? 'check' : 'search') : icons[activeStep]} size={21} />
          </span>
          <span>
            {settled
              ? vi
                ? 'KẾT QUẢ ĐỐI CHIẾU'
                : 'COMPARISON RESULT'
              : vi
                ? `BƯỚC 0${activeStep + 1} / 04`
                : `STEP 0${activeStep + 1} / 04`}
          </span>
        </div>
        <h3>{title}</h3>
        <p>{detail}</p>
      </div>
    </section>
  )
}
