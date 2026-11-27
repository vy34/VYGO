import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ApiError, request } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import BusinessDocumentScan from './BusinessDocumentScan'

type Report = {
  status: string
  taxId: string | null
  matchPercent: number | null
  checkedAt: string
  sourceUrl: string | null
  fields: { field: string; documentValue: string | null; registryValue: string | null; matches: boolean | null }[]
  identity?: {
    status: string
    fields: { field: string; declaredValue: string | null; documentValue: string | null; matches: boolean | null }[]
  } | null
}
export type BusinessIdentity = { taxId: string; companyName: string; address: string }
export type BusinessDocumentResult = {
  fileId: string
  status: string
  matchPercent: number | null
  identityStatus?: string
}
const pending = new Map<string, Promise<Report>>()
function check(owner: string, id: string, identity: string) {
  const key = `${owner}:${id}:${identity}`
  const existing = pending.get(key)
  if (existing) return existing
  const result = request<Report>(
    `/api/v1/onboarding/files/${encodeURIComponent(id.split('/').pop() ?? '')}/business-check`,
    {
      method: 'POST',
      body: identity ? JSON.parse(identity) : undefined,
      signal: AbortSignal.timeout(90_000),
    },
  )
  pending.set(key, result)
  void result
    .finally(() => {
      if (pending.get(key) === result) pending.delete(key)
    })
    .catch(() => {})
  return result
}

export default function BusinessDocumentCheck({
  owner,
  fileId,
  fileName,
  uploading,
  uploadError,
  open,
  documentUrl,
  documentType,
  onClose,
  onChoose,
  onResult,
  identity,
}: {
  owner: string
  fileId: string | null
  fileName: string
  uploading: boolean
  uploadError: string
  open: boolean
  onClose: () => void
  onChoose: () => void
  onResult: (result: BusinessDocumentResult) => void
  documentUrl: string
  documentType: string
  identity?: BusinessIdentity
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const identityJson = identity
    ? JSON.stringify({ taxId: identity.taxId, companyName: identity.companyName, address: identity.address })
    : ''
  const resultKey = `${fileId}:${identityJson}`
  const [loaded, setLoaded] = useState<{ id: string; report: Report | null } | null>(null)
  const [progress, setProgress] = useState<{ id: string; stage: string } | null>(null)
  useEffect(() => {
    if (!fileId) return
    let active = true
    let finished = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const controller = new AbortController()
    const poll = async () => {
      try {
        const result = await request<{ stage: string }>(
          `/api/v1/onboarding/files/${encodeURIComponent(fileId.split('/').pop() ?? '')}/business-check/progress`,
          { signal: controller.signal },
        )
        if (active && !finished) setProgress({ id: fileId, stage: result.stage })
      } catch {
        /* The final check remains authoritative if progress cannot be fetched. */
      }
      if (active && !finished)
        timer = setTimeout(() => {
          void poll()
        }, 800)
    }
    const start = setTimeout(() => {
      void check(owner, fileId, identityJson)
        .then((report) => {
          if (!active) return
          setLoaded({ id: resultKey, report })
          onResult({
            fileId,
            status: report.status,
            matchPercent: report.matchPercent,
            identityStatus: report.identity?.status,
          })
        })
        .catch((error) => {
          if (!active) return
          const status =
            error instanceof ApiError && error.status >= 500
              ? 'ServiceError'
              : error instanceof ApiError && error.status === 403
                ? 'AccessDenied'
                : error instanceof ApiError && error.status === 400
                  ? 'InvalidIdentity'
                  : 'Unavailable'
          setLoaded({
            id: resultKey,
            report: { status, taxId: null, matchPercent: null, checkedAt: '', sourceUrl: null, fields: [] },
          })
          onResult({ fileId, status, matchPercent: null })
        })
        .finally(() => {
          finished = true
          clearTimeout(timer)
          controller.abort()
        })
      void poll()
    }, 400)
    return () => {
      active = false
      clearTimeout(start)
      clearTimeout(timer)
      controller.abort()
    }
  }, [owner, fileId, onResult, identityJson, resultKey])
  const loading = !!fileId && loaded?.id !== resultKey
  const report = fileId && loaded?.id === resultKey ? loaded.report : null
  const labels: Record<string, string> = vi
    ? {
        ServiceError: 'Dịch vụ kiểm tra đang gặp lỗi. Giấy tờ đã được lưu; vui lòng thử lại sau.',
        AccessDenied: 'Tài khoản hiện tại chưa có quyền kiểm tra tài liệu này.',
        InvalidIdentity: 'Thông tin doanh nghiệp gửi để đối chiếu chưa hợp lệ. Kiểm tra lại MST, tên và địa chỉ.',
        Unavailable: 'Chưa kết nối được dịch vụ kiểm tra. Giấy tờ đã được lưu; vui lòng thử lại sau.',
        OcrUnavailable: 'Chưa thể đọc giấy tờ tự động. Hồ sơ vẫn được lưu.',
        Unreadable: 'Chưa đọc rõ giấy tờ. Hãy dùng ảnh rõ nét hoặc PDF không khóa, tối đa 5 trang.',
        NoTaxId: 'Chưa đọc được MST trên giấy tờ.',
        AmbiguousTaxId: 'Giấy tờ có nhiều MST, chưa xác định được doanh nghiệp.',
        LookupUnavailable: 'Đã đọc MST; Cổng Quốc gia chưa phản hồi kết quả đối chiếu.',
        NotFound: 'Chưa tìm thấy MST này trên nguồn tra cứu Cổng Quốc gia.',
        PartialMatch: 'Đã tìm thấy doanh nghiệp; còn trường chưa đọc được để đối chiếu đầy đủ.',
        Mismatch: 'Có thông tin trên giấy tờ khác với dữ liệu tra cứu Cổng Quốc gia.',
      }
    : {
        ServiceError: 'The checking service encountered an error. Your document is saved; please try again later.',
        AccessDenied: 'This account does not have permission to check this document.',
        InvalidIdentity: 'The declared business information is invalid. Review the tax ID, company name and address.',
        Unavailable: 'Could not connect to the checking service. Your document is saved; please try again later.',
        OcrUnavailable: 'Automatic reading is unavailable. Your document is saved.',
        Unreadable: 'Could not read the document. Use a clear image or unlocked PDF, up to 5 pages.',
        NoTaxId: 'Could not extract a tax ID.',
        AmbiguousTaxId: 'Multiple tax IDs found; the business could not be identified.',
        LookupUnavailable: 'Tax ID read; the National Portal lookup is currently unavailable.',
        NotFound: 'This tax ID was not found in the National Portal search.',
        PartialMatch: 'Business found; some fields could not be read for a complete comparison.',
        Mismatch: 'Some document fields differ from the National Portal record.',
      }
  const matched = report?.status === 'Matched' && report.matchPercent === 100
  const stage = progress?.id === fileId ? progress?.stage : 'Queued'
  const stageIndex = uploading || !fileId ? 0 : stage === 'Lookup' ? 2 : stage === 'Comparing' ? 3 : 1
  const stoppedAt = !fileId
    ? 0
    : ['OcrUnavailable', 'Unreadable', 'NoTaxId', 'AmbiguousTaxId'].includes(report?.status ?? 'OcrUnavailable')
      ? 1
      : ['LookupUnavailable', 'NotFound'].includes(report?.status ?? '')
        ? 2
        : 3
  const steps = vi
    ? ['Tải tài liệu', 'Đọc OCR', 'Tra cứu doanh nghiệp', 'Đối chiếu dữ liệu']
    : ['Upload document', 'Read with OCR', 'Look up business', 'Compare fields']
  const descriptions = vi
    ? [
        'Lưu bản gốc an toàn vào hồ sơ.',
        'Đọc MST, tên doanh nghiệp và địa chỉ từ giấy tờ.',
        'Tìm doanh nghiệp trên Cổng thông tin Quốc gia.',
        'So sánh thông tin giấy tờ với bản ghi tra cứu.',
      ]
    : [
        'Save the original securely.',
        'Extract the tax ID, business name and address.',
        'Find the business on the National Portal.',
        'Compare document fields against the registry.',
      ]
  const settled = !uploading && !loading && (!!fileId || !!uploadError)
  const activeStep = settled ? stoppedAt : stageIndex
  const busy = uploading || loading
  const visualState =
    uploadError || (settled && !matched) ? 'attention' : matched ? 'matched' : busy ? 'scanning' : 'ready'
  const headline = vi
    ? matched
      ? 'Một tài liệu.\nThêm niềm tin.'
      : settled
        ? 'Cùng kiểm tra\nthêm một chút.'
        : busy
          ? 'Từng bước rõ ràng.\nTừng chi tiết tin cậy.'
          : 'Khởi đầu tin cậy,\ntừ một tài liệu.'
    : matched
      ? 'One document.\nMore confidence.'
      : settled
        ? 'A closer look,\na clearer picture.'
        : busy
          ? 'Every step clear.\nEvery detail matters.'
          : 'Trust starts with\none document.'
  const text = loading
    ? vi
      ? stage === 'Lookup'
        ? 'Đang tra cứu doanh nghiệp trên Cổng Quốc gia…'
        : stage === 'Comparing'
          ? 'Đang đối chiếu thông tin giấy tờ…'
          : stage === 'Ocr'
            ? 'Đang đọc OCR từ giấy tờ…'
            : 'Đang chờ xử lý OCR và tra cứu doanh nghiệp…'
      : stage === 'Lookup'
        ? 'Looking up the business on the National Portal…'
        : stage === 'Comparing'
          ? 'Comparing document fields…'
          : 'Reading document and looking up the business…'
    : matched
      ? vi
        ? `100% thông tin khớp với Cổng Quốc gia (MST: ${report.taxId})`
        : `100% of information matches the National Portal (Tax ID: ${report.taxId})`
      : (labels[report?.status ?? 'OcrUnavailable'] ?? labels.OcrUnavailable)
  const names: Record<string, string> = vi
    ? { taxId: 'Mã số thuế', companyName: 'Tên doanh nghiệp', address: 'Địa chỉ trụ sở' }
    : { taxId: 'Tax ID', companyName: 'Company name', address: 'Registered address' }
  const source =
    report?.sourceUrl && /^https:\/\/dichvuthongtin\.dkkd\.gov\.vn\//.test(report.sourceUrl) ? report.sourceUrl : null
  const fields = report?.fields?.map((field) => (
    <div key={field.field} className="business-document-field">
      <strong>
        {names[field.field] ?? field.field}
        <em className={field.matches === true ? 'is-match' : 'is-attention'}>
          {field.matches === true && <OverviewIcon name="check" size={12} />}
          {field.matches === true
            ? vi
              ? 'Khớp'
              : 'Match'
            : field.matches === false
              ? vi
                ? 'Khác biệt'
                : 'Mismatch'
              : vi
                ? 'Chưa đủ dữ liệu'
                : 'Missing data'}
        </em>
      </strong>
      <span>
        <small>{vi ? 'Trên giấy tờ' : 'Document'}</small>
        {field.documentValue ?? (vi ? 'Chưa đọc được' : 'Not extracted')}
      </span>
      <span>
        <small>{vi ? 'Cổng Quốc gia' : 'National Portal'}</small>
        {field.registryValue ?? '—'}
      </span>
    </div>
  ))
  const status = (
    <p className="business-document-check-status" role="status">
      <OverviewIcon name={matched ? 'check' : 'document'} size={16} />
      <span>{text}</span>
    </p>
  )
  const attribution = source && (
    <p className="business-document-check-source">
      <a href={source} target="_blank" rel="noopener noreferrer">
        {vi ? 'Nguồn: Cổng thông tin Quốc gia' : 'Source: National Portal'}
      </a>
      {report?.checkedAt && <span> · {new Date(report.checkedAt).toLocaleString(locale)}</span>}
    </p>
  )
  const content = () => (
    <>
      {report?.taxId && !matched && (
        <p className="business-document-check-tax">
          {vi ? 'MST đọc từ giấy tờ' : 'Tax ID read from document'}: <strong>{report.taxId}</strong>
        </p>
      )}
      {!!fields?.length && (
        <section className="business-document-comparison">
          <div className="business-comparison-heading">
            <h3>{vi ? 'Chi tiết đối chiếu' : 'Comparison details'}</h3>
            <span>
              {report?.fields.filter((field) => field.matches === true).length} / {report?.fields.length}{' '}
              {vi ? 'thông tin khớp' : 'fields match'}
            </span>
          </div>
          <div className="business-document-check-fields">{fields}</div>
        </section>
      )}
      {attribution}
      {report?.identity && (
        <section className="business-document-comparison">
          <h3>{vi ? 'Hồ sơ khai báo ↔ Giấy tờ' : 'Declared profile ↔ Document'}</h3>
          <p role="status">
            {report.identity.status === 'Matched'
              ? vi
                ? 'Ba trường khai báo khớp giấy tờ.'
                : 'All three declared fields match the document.'
              : report.identity.status === 'Mismatch'
                ? vi
                  ? 'Có thông tin khai báo khác giấy tờ. Kiểm tra lại chủ thể, MST và địa chỉ trước khi gửi.'
                  : 'Declared information differs from the document. Review the business, tax ID and address before submitting.'
                : vi
                  ? 'Chưa đủ dữ liệu để xác nhận chủ thể khai báo khớp giấy tờ.'
                  : 'There is insufficient data to compare the declared business with the document.'}
          </p>
          <div className="business-document-check-fields">
            {report.identity.fields.map((field) => (
              <div key={field.field} className="business-document-field">
                <strong>
                  {names[field.field]}
                  <em>
                    {field.matches === true
                      ? vi
                        ? 'Khớp'
                        : 'Match'
                      : field.matches === false
                        ? vi
                          ? 'Khác biệt'
                          : 'Mismatch'
                        : vi
                          ? 'Thiếu dữ liệu'
                          : 'Missing data'}
                  </em>
                </strong>
                <span>
                  <small>{vi ? 'Khai báo' : 'Declared'}</small>
                  {field.declaredValue || '—'}
                </span>
                <span>
                  <small>{vi ? 'Giấy tờ' : 'Document'}</small>
                  {field.documentValue || '—'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      <p>
        {vi
          ? 'Đối chiếu tự động chỉ hỗ trợ kiểm tra dữ liệu. L1 chỉ được cấp sau khi Admin đối chiếu giấy tờ và phê duyệt.'
          : 'Automatic comparison assists data checks. L1 requires Admin document review and approval.'}
      </p>
    </>
  )
  return (
    <>
      {!!fileId && (
        <div
          className={`business-document-check${matched ? ' is-matched' : ''}${loading ? ' is-loading' : ''}`}
          aria-busy={loading}
        >
          {status}
          {report && (!!report.fields.length || report.taxId) && (
            <dl
              className="business-document-extracted"
              aria-label={vi ? 'Thông tin đọc từ giấy tờ' : 'Information extracted from document'}
            >
              {(['taxId', 'companyName', 'address'] as const).map((key) => {
                const field = report.fields.find((item) => item.field === key)
                const value = field?.documentValue || (key === 'taxId' ? report.taxId : null)
                return (
                  <div key={key}>
                    <dt>{names[key]}</dt>
                    <dd className={!value ? 'is-empty' : undefined} title={value || undefined}>
                      {value || (vi ? 'Chưa đọc được' : 'Not extracted')}
                    </dd>
                  </div>
                )
              })}
            </dl>
          )}
        </div>
      )}
      {open && (
        <BusinessDocumentDialog title={vi ? 'Kiểm tra tài liệu pháp lý' : 'Check legal document'} onClose={onClose}>
          <div
            className={`business-verification-workspace is-${visualState}${settled ? ' is-settled' : ''}${fileName ? ' has-document' : ''}`}
          >
            {fileName ? (
              <BusinessDocumentScan
                url={documentUrl}
                type={documentType}
                name={fileName}
                busy={busy}
                settled={settled}
                matched={matched}
                activeStep={activeStep}
                stage={stage}
                uploading={uploading}
                uploadError={uploadError}
                resultText={text}
              />
            ) : (
              <section
                className="business-verification-art"
                aria-label={vi ? 'Trạng thái tài liệu' : 'Document status'}
              >
                <span className="business-verification-eyebrow">
                  <span />
                  {vi ? 'TỪ TÀI LIỆU ĐẾN NIỀM TIN' : 'FROM DOCUMENT TO CONFIDENCE'}
                </span>
                <h3 key={visualState}>{headline}</h3>
                <div className="business-scanner" aria-hidden="true">
                  <div className="business-scanner-orbit" />
                  <span className="business-scanner-spark spark-one">✦</span>
                  <span className="business-scanner-spark spark-two">+</span>
                  <div className="business-scanner-paper">
                    <div className="business-scanner-paper-heading">
                      <OverviewIcon name="briefcase" size={20} />
                      <span>
                        VYGO<span>DOCUMENT CHECK</span>
                      </span>
                    </div>
                    <div className="business-scanner-paper-rule" />
                    <div className="business-scanner-lines">
                      <i />
                      <i />
                      <i />
                    </div>
                    <div className="business-scanner-data">
                      <small>{vi ? 'MÃ SỐ THUẾ' : 'TAX ID'}</small>
                      {report?.taxId ? <b>{report.taxId}</b> : <i />}
                    </div>
                    <div className="business-scanner-lines">
                      <i />
                      <i />
                    </div>
                    <div className="business-scanner-paper-bottom">
                      <span />
                      <OverviewIcon name="shield" size={22} />
                    </div>
                    <div className="business-scanner-beam" />
                    {matched && (
                      <span className="business-scanner-seal">
                        <OverviewIcon name="check" size={30} />
                      </span>
                    )}
                  </div>
                  <span className="business-scanner-tag">
                    <OverviewIcon
                      name={matched ? 'shield' : visualState === 'attention' ? 'search' : 'document'}
                      size={15}
                    />
                    {matched
                      ? vi
                        ? 'Dữ liệu trùng khớp'
                        : 'Data matched'
                      : visualState === 'attention'
                        ? vi
                          ? 'Cần xem lại thông tin'
                          : 'Review needed'
                        : busy
                          ? steps[activeStep]
                          : vi
                            ? 'Sẵn sàng tiếp nhận'
                            : 'Ready for your document'}
                  </span>
                </div>
                <div className="business-verification-art-caption">
                  <OverviewIcon name="shield" size={17} />
                  <p>
                    {vi
                      ? 'Giấy tờ của bạn. Nền tảng cho một kết nối tin cậy.'
                      : 'Your document. The foundation of a trusted connection.'}
                  </p>
                </div>
              </section>
            )}
          </div>
          <div className="business-process-file">
            <span className="business-process-file-icon">
              <OverviewIcon name="document" size={26} />
            </span>
            <div>
              <strong>
                {fileName || (vi ? 'Chọn giấy đăng ký doanh nghiệp' : 'Select a business registration document')}
              </strong>
              <p>
                {vi
                  ? 'PDF, PNG, JPG · Tối đa 15 MB · Đọc tối đa 5 trang'
                  : 'PDF, PNG, JPG · Up to 15 MB · Up to 5 pages'}
              </p>
            </div>
            <button type="button" disabled={busy} onClick={onChoose}>
              {fileName ? (vi ? 'Chọn tệp khác' : 'Replace file') : vi ? 'Chọn tài liệu' : 'Choose document'}
              <OverviewIcon name="arrow" size={16} />
            </button>
          </div>
          {uploadError ? (
            !fileName && <ToastNotice variant="error">{uploadError}</ToastNotice>
          ) : settled ? (
            <div className={`business-process-result${matched ? ' is-matched' : ' is-attention'}`}>{content()}</div>
          ) : (
            !fileName && (
              <div className="business-process-notice" role="status">
                {(uploading || loading) && <span className="business-process-spinner" aria-hidden="true" />}
                <div>
                  <strong>
                    {uploading
                      ? vi
                        ? 'Đang tải tài liệu lên…'
                        : 'Uploading document…'
                      : loading
                        ? text
                        : vi
                          ? 'Sẵn sàng kiểm tra tự động'
                          : 'Ready for automatic checking'}
                  </strong>
                  <p>
                    {uploading || loading
                      ? descriptions[activeStep]
                      : vi
                        ? 'Chọn một tài liệu. Hệ thống sẽ tự đọc OCR, tra cứu và hiển thị kết quả tại đây.'
                        : 'Choose a document. OCR, lookup and comparison will start automatically.'}
                  </p>
                </div>
              </div>
            )
          )}
          <footer className="business-process-footer">
            <span>
              <OverviewIcon name="shield" size={15} />
              {vi ? 'Bản gốc được lưu riêng trong hồ sơ của bạn.' : 'The original is stored privately in your profile.'}
            </span>
            <button type="button" onClick={onClose}>
              {busy ? (vi ? 'Ẩn cửa sổ' : 'Hide window') : matched ? (vi ? 'Hoàn tất' : 'Done') : vi ? 'Đóng' : 'Close'}
              <OverviewIcon name="arrow" size={16} />
            </button>
          </footer>
        </BusinessDocumentDialog>
      )}
    </>
  )
}

function BusinessDocumentDialog({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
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
      document.body.style.overflow = overflow
      previous?.focus()
    }
  }, [])
  return createPortal(
    <dialog ref={ref} className="business-process-dialog" aria-labelledby={titleId} onCancel={onClose}>
      <header>
        <span className="business-process-header-icon">
          <OverviewIcon name="shield" size={23} />
        </span>
        <div>
          <span className="business-process-header-label">
            VYGO <span>/</span> {locale === 'vi' ? 'HỒ SƠ DOANH NGHIỆP' : 'BUSINESS PROFILE'}
          </span>
          <h2 id={titleId}>{title}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label={locale === 'vi' ? 'Đóng' : 'Close'}>
          <OverviewIcon name="close" size={20} />
        </button>
      </header>
      <div className="business-process-body">{children}</div>
    </dialog>,
    document.body,
  )
}
