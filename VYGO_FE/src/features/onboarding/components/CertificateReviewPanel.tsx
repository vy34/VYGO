import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useId, useImperativeHandle, useRef, useState } from 'react'
import type { FormEvent, ReactNode, Ref } from 'react'
import { request } from '../../../shared/api/client'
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
import { Link } from 'react-router'
import '../styles/certificate-review.css'

type SourceFormHandle = { applyOcr: (fields: Record<string, string>) => void }

export default function CertificateReviewPanel({
  current,
  certificate,
  userId,
  admin,
  onSaved,
  evidenceButton,
}: {
  current: VerificationCase
  certificate: SellerCertificate
  userId: string
  admin: boolean
  onSaved: (next: VerificationCase) => void
  evidenceButton: (file: SellerAttachment) => ReactNode
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [now] = useState(Date.now)
  const [source, setSource] = useState<CertificateSource | null>(null)
  const [sourceError, setSourceError] = useState(false)
  const [sourceAttempt, setSourceAttempt] = useState(0)
  const sourceForm = useRef<SourceFormHandle>(null)
  const editable =
    admin && !!source && current.status === 'Submitted' && current.snapshot.license?.id.split('/')[0] !== userId
  useEffect(() => {
    if (!admin) return
    const controller = new AbortController()
    void request<CertificateSource>(
      `/api/v1/onboarding/certificate-sources?name=${encodeURIComponent(certificate.name)}`,
      { signal: controller.signal },
    )
      .then((value) => {
        setSource(value)
        setSourceError(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setSourceError(true)
      })
    return () => controller.abort()
  }, [admin, certificate.name, sourceAttempt])
  const history = current.certificateReviews?.filter((r) => r.certificateId === certificate.id) ?? []
  const latest = history.at(-1) ?? current.certificateStatuses?.find((r) => r.certificateId === certificate.id)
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
      {admin && source && (
        <div className="certificate-source-guide">
          <header>
            <OverviewIcon name="search" size={18} />
            <h5>{vi ? 'Đối chiếu nguồn cấp' : 'Check the issuer source'}</h5>
          </header>
          <strong>{vi && source.name === 'Issuing certification body' ? 'Đơn vị cấp chứng nhận' : source.name}</strong>
          {source.lookupUrl && (
            <a href={source.lookupUrl} target="_blank" rel="noopener noreferrer">
              {vi ? 'Mở nguồn tra cứu chính thức' : 'Open official lookup'}
              <OverviewIcon name="arrow" size={14} />
            </a>
          )}
          <p>
            {source.registrationOnly
              ? vi
                ? 'Đây là bằng chứng đăng ký cơ sở FDA; không đủ điều kiện làm chứng nhận cấp L2.'
                : 'FDA facility registration is not eligible as certification for L2.'
              : source.lookupUrl
                ? vi
                  ? 'Tra cứu số chứng chỉ, doanh nghiệp / cơ sở, đơn vị cấp, phạm vi và trạng thái. Lưu bản ghi nguồn hoặc ảnh chụp kết quả vào hồ sơ bên dưới.'
                  : 'Check the certificate number, company / site, issuer, scope and status. Save the source record or screenshot below.'
                : vi
                  ? 'Tra cứu trực tiếp tại đơn vị cấp và lưu bằng chứng xác nhận vào hồ sơ bên dưới.'
                  : 'Verify directly with the issuer and save its confirmation below.'}
          </p>
          <details className="certificate-source-help">
            <summary>{vi ? 'Lưu ý khi tra cứu' : 'Lookup guidance'}</summary>
            <small>
              {!source.lookupUrl &&
                (vi
                  ? 'Tên miền nguồn riêng phải có trong cấu hình nguồn tin cậy. '
                  : 'The issuer host must be configured as a trusted source. ')}
              {vi
                ? 'Admin thực hiện đối chiếu thủ công. Không tìm thấy hoặc lỗi tra cứu chưa phải kết luận chứng chỉ giả.'
                : 'Admin performs the source review manually. A missing record or lookup failure does not establish fraud.'}
            </small>
          </details>
          <Link to="/admin/verification-sources" target="_blank" rel="noopener noreferrer">
            {vi ? 'Quản lý nguồn xác minh' : 'Manage verification sources'}
            <OverviewIcon name="arrow" size={14} />
          </Link>
        </div>
      )}
      {admin && sourceError && (
        <ToastNotice variant="error">
          {vi ? 'Chưa tải được hướng dẫn nguồn.' : 'Could not load source guidance.'}{' '}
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
      {admin && history.length > 0 && (
        <details className="certificate-review-history">
          <summary>
            {vi ? 'Lịch sử đối chiếu và bằng chứng' : 'Source review history and evidence'} ({history.length})
          </summary>
          <ol>
            {history.map((r) => (
              <li key={r.id}>
                <strong>{certificateOutcome(r.outcome, vi)}</strong> ·{' '}
                <time dateTime={r.checkedAt}>{new Date(r.checkedAt).toLocaleString(locale)}</time>
                <p>
                  {vi ? 'Admin' : 'Reviewer'}: {r.reviewerId} ·{' '}
                  {vi ? 'Đối chiếu thủ công nguồn chính thức' : 'Manual official source review'}
                </p>
                <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">
                  {r.sourceUrl}
                </a>
                <dl>
                  <div>
                    <dt>{vi ? 'Bản ghi / Số chứng chỉ' : 'Record / Number'}</dt>
                    <dd>
                      {r.recordId || (vi ? 'Không có mã riêng' : 'No separate record ID')} / {r.number}
                    </dd>
                  </div>
                  <div>
                    <dt>{vi ? 'Đơn vị cấp' : 'Issuer'}</dt>
                    <dd>{r.issuer}</dd>
                  </div>
                  <div>
                    <dt>{vi ? 'Doanh nghiệp / Cơ sở' : 'Company / Site'}</dt>
                    <dd>
                      {r.companyName} · {r.address}
                    </dd>
                  </div>
                  <div>
                    <dt>{vi ? 'Phạm vi' : 'Scope'}</dt>
                    <dd>{r.scope}</dd>
                  </div>
                  <div>
                    <dt>{vi ? 'Trạng thái nguồn / Hiệu lực đến' : 'Source status / Valid until'}</dt>
                    <dd>
                      {r.registryStatus} ·{' '}
                      {r.sourceHasNoExpiry
                        ? vi
                          ? 'Không ghi ngày hết hạn · Kiểm tra lại trong 30 ngày'
                          : 'No expiry date · Recheck within 30 days'
                        : r.validUntil
                          ? new Date(r.validUntil).toLocaleDateString(locale, { timeZone: 'UTC' })
                          : '—'}
                    </dd>
                  </div>
                </dl>
                <p>{r.notes}</p>
                {evidenceButton(r.evidenceFile)}
                <small className="certificate-hash">
                  SHA-256: {r.fileSha256}
                  <br />
                  {vi ? 'Bằng chứng nguồn' : 'Source evidence'}: {r.evidenceSha256}
                </small>
              </li>
            ))}
          </ol>
        </details>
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
    sourceUrl: '',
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
        sourceUrl: 'Link nguồn xác nhận',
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
        sourceUrl: 'Verification source link',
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
    if (
      !evidence ||
      !form.sourceUrl.trim() ||
      form.notes.trim().length < 10 ||
      (verified &&
        (checks.some((c) => !c) ||
          ['number', 'issuer', 'companyName', 'address', 'scope'].some(
            (key) => !form[key as keyof typeof form].trim(),
          ) ||
          (!sourceHasNoExpiry && !form.validUntil) ||
          form.registryStatus !== 'Active'))
    ) {
      setError(
        vi
          ? 'Bổ sung URL nguồn, file bằng chứng và ghi chú ít nhất 10 ký tự. Kết quả đã xác minh cần đủ dữ liệu nguồn, hiệu lực và ba mục kiểm tra.'
          : 'Add the source URL, evidence file and at least 10 characters of notes. Verified results require complete source details, active validity and all three checks.',
      )
      return
    }
    setBusy(true)
    setError('')
    try {
      const next = await request<VerificationCase>(`/api/v1/onboarding/admin/verification/${current.id}/certificates`, {
        method: 'POST',
        signal: AbortSignal.timeout(90_000),
        body: {
          ...form,
          expectedVersion: current.version,
          certificateId: certificate.id,
          evidenceFileId: evidence.id,
          validUntil: !sourceHasNoExpiry && form.validUntil ? `${form.validUntil}T23:59:59+00:00` : null,
          sourceHasNoExpiry,
          sourceChecked: checks[0],
          identityChecked: checks[1],
          scopeChecked: checks[2],
        },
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
              ? 'Đã điền gợi ý OCR vào các ô trống; giữ nguyên nội dung đã nhập. Kiểm tra lại với nguồn cấp, bổ sung URL và bằng chứng trước khi lưu.'
              : 'OCR suggestions filled empty fields; existing entries were preserved. Check the issuer source and add its URL and evidence before saving.'}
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
              {['Verified', 'Mismatch', 'NotFound', 'LookupUnavailable'].map((value) => (
                <option key={value} value={value} disabled={value === 'Verified' && source.registrationOnly}>
                  {certificateOutcome(value, vi)}
                </option>
              ))}
            </select>
          </div>
          {(
            [
              'sourceUrl',
              'recordId',
              'number',
              'issuer',
              'companyName',
              'address',
              'scope',
              'validUntil',
              'notes',
            ] as const
          )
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
                  {key !== 'recordId' && (key === 'sourceUrl' || key === 'notes' || verified) && (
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
                    type={key === 'sourceUrl' ? 'url' : 'text'}
                    aria-describedby={key === 'sourceUrl' ? `${id}-${key}-hint` : undefined}
                    maxLength={key === 'sourceUrl' ? 2000 : key === 'address' ? 500 : 200}
                    value={form[key]}
                    onChange={(e) => setForm((v) => ({ ...v, [key]: e.target.value }))}
                  />
                )}
                {key === 'sourceUrl' && (
                  <small className="certificate-source-field-hint" id={`${id}-${key}-hint`}>
                    {vi
                      ? 'Link kết quả tra cứu; nếu không có, dùng website chính thức của đơn vị cấp và đính kèm bằng chứng xác nhận.'
                      : 'Link to the lookup result; if unavailable, use the issuer’s official website and attach its confirmation.'}
                  </small>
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
            <strong>
              {vi ? 'Bằng chứng nguồn' : 'Source evidence'}
              <span className="form-required" aria-hidden="true">
                {' '}
                *
              </span>
            </strong>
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
          {error && <ToastNotice variant="error">{error}</ToastNotice>}
          <div className="certificate-source-actions">
            <button type="submit" disabled={busy || pendingUploads > 0}>
              {busy || pendingUploads
                ? vi
                  ? 'Đang lưu…'
                  : 'Saving…'
                : vi
                  ? 'Lưu kết quả và bằng chứng'
                  : 'Save review and evidence'}
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  )
}
