import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useId, useImperativeHandle, useRef, useState } from 'react'
import type { FormEvent, Ref } from 'react'
import { verificationApi } from '../api/verificationApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import type { SellerAttachment, SellerCertificate } from '../model/sellerOnboarding'
import type { VerificationCase } from '../api/onboardingApi'
import type { CertificateSource } from '../model/certificateVerification'
import { certificateError, certificateOutcome } from '../model/certificateVerification'
import CertificateOcrCheck from './CertificateOcrCheck'
import SellerFilePicker from './SellerFilePicker'
import { usePendingUploads } from '../model/uploadActivity'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../styles/certificate-review.css'

type SourceFormHandle = { applyOcr: (fields: Record<string, string>) => void }

export default function CertificateReviewPanel({
  current,
  certificate,
  userId,
  admin,
  onSaved,
}: {
  current: VerificationCase
  certificate: SellerCertificate
  userId: string
  admin: boolean
  onSaved: (next: VerificationCase) => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [now] = useState(Date.now)
  const [source, setSource] = useState<CertificateSource | null>(null)
  const [sourceError, setSourceError] = useState(false)
  const [sourceAttempt, setSourceAttempt] = useState(0)
  const sourceForm = useRef<SourceFormHandle>(null)
  const canReview = admin && current.status === 'Submitted' && current.snapshot.license?.id.split('/')[0] !== userId
  const editable = canReview && !!source
  useEffect(() => {
    if (!canReview) return
    const controller = new AbortController()
    void verificationApi
      .certificateSource(certificate.name, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return
        setSource(value)
        setSourceError(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setSourceError(true)
      })
    return () => controller.abort()
  }, [canReview, certificate.name, sourceAttempt])
  const latest =
    current.certificateReviews?.filter((r) => r.certificateId === certificate.id).at(-1) ??
    current.certificateStatuses?.find((r) => r.certificateId === certificate.id)
  const stale =
    latest?.outcome === 'Verified' &&
    (Date.parse(latest.checkedAt) < now - 30 * 86400_000 ||
      (!!latest.validUntil && Date.parse(latest.validUntil) < now))
  return (
    <div className="certificate-review-panel">
      <p
        className={`certificate-review-status${latest?.outcome === 'Verified' && !stale ? ' is-verified' : ''}`}
        role="status"
      >
        {stale
          ? vi
            ? 'Cần kiểm tra lại hiệu lực / nguồn cấp'
            : 'Source / validity needs a new review'
          : certificateOutcome(latest?.outcome, vi)}
        {latest && (
          <>
            {' '}
            · <time dateTime={latest.checkedAt}>{new Date(latest.checkedAt).toLocaleString(locale)}</time>
          </>
        )}
      </p>
      {admin && certificate.file && (
        <CertificateOcrCheck
          fileId={certificate.file.id}
          onApply={editable ? (fields) => sourceForm.current?.applyOcr(fields) : undefined}
        />
      )}
      {canReview && sourceError && (
        <ToastNotice variant="error">
          {vi
            ? 'Chưa tải được thông tin để mở biểu mẫu đối chiếu.'
            : 'Could not load the information needed for the review form.'}{' '}
          <button type="button" onClick={() => setSourceAttempt((n) => n + 1)}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </ToastNotice>
      )}
      {editable && source && (
        <CertificateSourceForm
          ref={sourceForm}
          current={current}
          certificate={certificate}
          source={source}
          userId={userId}
          onSaved={onSaved}
        />
      )}
    </div>
  )
}

function CertificateSourceForm({
  current,
  certificate,
  source,
  userId,
  onSaved,
  ref,
}: {
  current: VerificationCase
  certificate: SellerCertificate
  source: CertificateSource
  userId: string
  onSaved: (next: VerificationCase) => void
  ref: Ref<SourceFormHandle>
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const id = useId()
  const [form, setForm] = useState({
    outcome: source.registrationOnly ? 'LookupUnavailable' : 'Verified',
    recordId: '',
    number: '',
    issuer: '',
    companyName: '',
    address: '',
    scope: '',
    registryStatus: 'Unknown',
    validUntil: '',
    notes: '',
  })
  const [evidence, setEvidence] = useState<SellerAttachment | null>(null)
  const [checks, setChecks] = useState([false, false, false])
  const [sourceHasNoExpiry, setSourceHasNoExpiry] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const entry = useRef<HTMLElement>(null)
  const [ocrApplied, setOcrApplied] = useState(false)
  const pendingUploads = usePendingUploads(userId)
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  const verified = form.outcome === 'Verified'
  useImperativeHandle(ref, () => ({
    applyOcr(fields) {
      if (busy || pendingUploads) return
      setForm((previous) => {
        const next = { ...previous }
        for (const [key, maxLength] of [
          ['number', 200],
          ['issuer', 200],
          ['companyName', 200],
          ['address', 500],
          ['scope', 1000],
        ] as const) {
          if (!previous[key].trim() && fields[key]?.trim()) next[key] = fields[key].trim().slice(0, maxLength)
        }
        // OCR dates are suggestions; do not infer validity or expiry-free status.
        const expiry = fields.expiry?.trim() ?? ''
        if (
          !previous.validUntil &&
          !sourceHasNoExpiry &&
          /^\d{4}-\d{2}-\d{2}$/.test(expiry) &&
          Number.isFinite(Date.parse(`${expiry}T00:00:00Z`)) &&
          new Date(`${expiry}T00:00:00Z`).toISOString().slice(0, 10) === expiry
        )
          next.validUntil = expiry
        return next
      })
      setOcrApplied(true)
      if (entry.current) {
        entry.current.scrollIntoView({ block: 'start', behavior: 'instant' })
        entry.current.querySelector<HTMLSelectElement>('select')?.focus({ preventScroll: true })
      }
    },
  }))
  const labels: Record<string, string> = vi
    ? {
        recordId: 'Mã bản ghi (nếu có)',
        number: 'Số chứng chỉ',
        issuer: 'Đơn vị cấp',
        companyName: 'Doanh nghiệp / Cơ sở',
        address: 'Địa chỉ cơ sở',
        scope: 'Phạm vi chứng nhận',
        validUntil: 'Hiệu lực đến',
        notes: 'Ghi chú đối chiếu',
      }
    : {
        recordId: 'Record ID (if available)',
        number: 'Number in source',
        issuer: 'Issuer in source',
        companyName: 'Company / Site in source',
        address: 'Site address in source',
        scope: 'Scope in source',
        validUntil: 'Valid until in source',
        notes: 'Review notes / Relationship of site to seller',
      }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || pendingUploads) return
    const notes = form.notes.trim()
    if (notes.length > 0 && notes.length < 10) {
      setError(vi ? 'Nếu nhập ghi chú, hãy viết ít nhất 10 ký tự.' : 'If you enter notes, use at least 10 characters.')
      return
    }
    if (verified) {
      const incomplete = (['number', 'issuer', 'companyName', 'address', 'scope'] as const).filter(
        (field) => form[field].trim().length < (field === 'number' ? 1 : 2),
      )
      const issues: string[] = []
      if (incomplete.length) {
        const fields = incomplete.map((field) => labels[field]).join(', ')
        issues.push(vi ? `Bổ sung thông tin ở các ô ${fields}.` : `Complete these fields: ${fields}.`)
      }
      if (form.registryStatus !== 'Active') {
        issues.push(vi ? 'Chọn “Đang có hiệu lực” ở ô Trạng thái trên nguồn.' : 'Select Active as the source status.')
      }
      if (!sourceHasNoExpiry && (!form.validUntil || form.validUntil < today)) {
        issues.push(
          vi
            ? 'Nhập ngày Hiệu lực đến hợp lệ, hoặc đánh dấu không có ngày hết hạn nếu nguồn xác nhận điều đó.'
            : 'Enter a valid expiry date, or select no expiry if the source confirms it.',
        )
      }
      if (checks.some((checked) => !checked)) {
        issues.push(vi ? 'Hoàn thành cả ba mục kiểm tra.' : 'Complete all three checks.')
      }
      if (issues.length) {
        setError(issues.join(' '))
        return
      }
    }
    setBusy(true)
    setError('')
    try {
      const next = await verificationApi.reviewCertificate(current.id, {
        ...form,
        notes,
        expectedVersion: current.version,
        certificateId: certificate.id,
        evidenceFileId: evidence?.id,
        validUntil: !sourceHasNoExpiry && form.validUntil ? `${form.validUntil}T23:59:59+00:00` : null,
        sourceHasNoExpiry,
        sourceChecked: checks[0],
        identityChecked: checks[1],
        scopeChecked: checks[2],
      })
      onSaved(next)
    } catch (error) {
      setError(certificateError(error, vi))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="certificate-source-entry" ref={entry} aria-labelledby={`${id}-heading`}>
      <header className="certificate-source-heading">
        <OverviewIcon name="edit" size={17} />
        <h5 id={`${id}-heading`}>{vi ? 'Kết quả đối chiếu chứng nhận' : 'Certificate source review'}</h5>
      </header>
      {ocrApplied && (
        <p className="certificate-ocr-applied" role="status">
          <OverviewIcon name="check" size={16} />
          <span>
            {vi
              ? 'Đã điền gợi ý OCR vào các ô trống. Kiểm tra lại với nguồn cấp trước khi lưu.'
              : 'OCR suggestions filled empty fields. Check the issuer source before saving.'}
          </span>
        </p>
      )}
      <form
        className="certificate-source-form"
        noValidate
        onSubmit={(event) => {
          void submit(event)
        }}
      >
        <fieldset disabled={busy}>
          <div className="certificate-source-field" data-field-size="standard">
            <label htmlFor={`${id}-outcome`}>{vi ? 'Kết quả đối chiếu' : 'Review outcome'}</label>
            <select
              id={`${id}-outcome`}
              value={form.outcome}
              onChange={(e) => setForm((v) => ({ ...v, outcome: e.target.value }))}
            >
              {['Pending', 'Verified', 'Mismatch', 'NotFound', 'LookupUnavailable'].map((value) => (
                <option key={value} value={value} disabled={value === 'Verified' && source.registrationOnly}>
                  {certificateOutcome(value, vi)}
                </option>
              ))}
            </select>
          </div>
          {(['recordId', 'number', 'issuer', 'companyName', 'address', 'scope', 'validUntil', 'notes'] as const)
            .filter((key) => key !== 'validUntil' || !sourceHasNoExpiry)
            .map((key) => (
              <div
                className="certificate-source-field"
                key={key}
                data-field-size={
                  key === 'number' || key === 'recordId' ? 'code' : key === 'validUntil' ? 'short' : 'text'
                }
              >
                <label htmlFor={`${id}-${key}`}>
                  {labels[key]}
                  {verified && key !== 'recordId' && key !== 'notes' && (
                    <span className="form-required" aria-hidden="true">
                      {' '}
                      *
                    </span>
                  )}
                </label>
                {key === 'validUntil' ? (
                  <LocalizedDateInput
                    id={`${id}-${key}`}
                    value={form[key]}
                    min={today}
                    required={verified}
                    onChange={(value) => setForm((v) => ({ ...v, [key]: value }))}
                  />
                ) : key === 'scope' || key === 'notes' ? (
                  <textarea
                    id={`${id}-${key}`}
                    rows={3}
                    maxLength={key === 'notes' ? 2000 : 1000}
                    value={form[key]}
                    onChange={(e) => setForm((v) => ({ ...v, [key]: e.target.value }))}
                  />
                ) : (
                  <input
                    id={`${id}-${key}`}
                    maxLength={key === 'address' ? 500 : 200}
                    value={form[key]}
                    onChange={(e) => setForm((v) => ({ ...v, [key]: e.target.value }))}
                  />
                )}
              </div>
            ))}
          <label className="certificate-no-expiry">
            <input
              type="checkbox"
              checked={sourceHasNoExpiry}
              onChange={(event) => setSourceHasNoExpiry(event.target.checked)}
            />
            <span>
              {vi
                ? 'Nguồn xác nhận không có ngày hết hạn · Kiểm tra lại sau 30 ngày'
                : 'Source confirms no expiry date · Recheck after 30 days'}
            </span>
          </label>
          <div className="certificate-source-field" data-field-size="standard">
            <label htmlFor={`${id}-status`}>{vi ? 'Trạng thái trên nguồn' : 'Status in source'}</label>
            <select
              id={`${id}-status`}
              value={form.registryStatus}
              onChange={(e) => setForm((v) => ({ ...v, registryStatus: e.target.value }))}
            >
              {(vi
                ? [
                    ['Unknown', 'Chưa xác định'],
                    ['Active', 'Đang có hiệu lực'],
                    ['Suspended', 'Tạm đình chỉ'],
                    ['Revoked', 'Đã thu hồi'],
                    ['Expired', 'Hết hạn'],
                  ]
                : [
                    ['Unknown', 'Unknown'],
                    ['Active', 'Active'],
                    ['Suspended', 'Suspended'],
                    ['Revoked', 'Revoked'],
                    ['Expired', 'Expired'],
                  ]
              ).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="certificate-source-file" data-field-size="standard">
            <strong>{vi ? 'Bằng chứng nguồn' : 'Source evidence'}</strong>
            <div className="certificate-source-file-picker">
              <SellerFilePicker
                userId={userId}
                value={evidence}
                inline
                onChange={setEvidence}
                onStorageError={() =>
                  setError(vi ? 'Chưa lưu được bằng chứng nguồn.' : 'Could not store source evidence.')
                }
              />
            </div>
          </div>
          <div className="verification-checks">
            {(vi
              ? [
                  'Đã xem bản gốc, kiểm tra số chứng chỉ và thẩm quyền đơn vị cấp trên nguồn chính thức',
                  'Đã kiểm tra đúng doanh nghiệp / cơ sở và quan hệ với hồ sơ người bán',
                  'Đã kiểm tra phạm vi phù hợp sản phẩm / thị trường và trạng thái còn hiệu lực',
                ]
              : [
                  'Original, certificate number and issuer authority checked against official source',
                  'Company / site identity and relationship to seller checked',
                  'Scope fits products / markets and certification is currently active',
                ]
            ).map((label, index) => (
              <label key={label}>
                <input
                  type="checkbox"
                  checked={checks[index]}
                  onChange={(e) => setChecks((values) => values.map((v, i) => (i === index ? e.target.checked : v)))}
                />
                {label}
              </label>
            ))}
          </div>
          {error && (
            <p className="onboarding-submit-error" role="alert">
              {error}
            </p>
          )}
          <div className="certificate-source-actions">
            <button type="submit" disabled={busy || pendingUploads > 0}>
              {busy || pendingUploads ? (vi ? 'Đang lưu…' : 'Saving…') : vi ? 'Lưu kết quả' : 'Save review'}
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  )
}
