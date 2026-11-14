import { useEffect, useId, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { request } from '../../shared/api/client'
import { useLocale } from '../../shared/i18n/LocaleProvider'
import LocalizedDateInput from '../../shared/components/LocalizedDateInput'
import type { SellerAttachment, SellerCertificate } from './sellerOnboarding'
import type { VerificationCase } from './onboardingApi'
import type { CertificateSource } from './certificateVerification'
import { certificateError, certificateOutcome } from './certificateVerification'
import CertificateOcrCheck from './CertificateOcrCheck'
import SellerFilePicker from './SellerFilePicker'
import { usePendingUploads } from './uploadActivity'

export default function CertificateReviewPanel({ current, certificate, userId, admin, onSaved, evidenceButton }: {
  current: VerificationCase; certificate: SellerCertificate; userId: string; admin: boolean
  onSaved: (next: VerificationCase) => void; evidenceButton: (file: SellerAttachment) => ReactNode
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [now] = useState(Date.now)
  const [source, setSource] = useState<CertificateSource | null>(null)
  const [sourceError, setSourceError] = useState(false)
  const [sourceAttempt, setSourceAttempt] = useState(0)
  useEffect(() => {
    if (!admin) return
    const controller = new AbortController()
    void request<CertificateSource>(`/api/v1/onboarding/certificate-sources?name=${encodeURIComponent(certificate.name)}`, { signal: controller.signal })
      .then(value => { setSource(value); setSourceError(false) }).catch(() => { if (!controller.signal.aborted) setSourceError(true) })
    return () => controller.abort()
  }, [admin, certificate.name, sourceAttempt])
  const history = current.certificateReviews?.filter(r => r.certificateId === certificate.id) ?? []
  const latest = history.at(-1) ?? current.certificateStatuses?.find(r => r.certificateId === certificate.id)
  const stale = latest?.outcome === 'Verified' && (Date.parse(latest.checkedAt) < now - 30 * 86400_000
    || (!!latest.validUntil && Date.parse(latest.validUntil) < now))
  return <div className="certificate-review-panel">
    <p className={`certificate-review-status${latest?.outcome === 'Verified' && !stale ? ' is-verified' : ''}`} role="status">
      {stale ? (vi ? 'Cần kiểm tra lại hiệu lực / nguồn cấp' : 'Source / validity needs a new review') : certificateOutcome(latest?.outcome, vi)}
      {latest && <> · <time dateTime={latest.checkedAt}>{new Date(latest.checkedAt).toLocaleString(locale)}</time></>}
    </p>
    {admin && certificate.file && <CertificateOcrCheck fileId={certificate.file.id} />}
    {admin && source && <div className="certificate-source-guide"><strong>{source.name}</strong>
      {source.lookupUrl && <a href={source.lookupUrl} target="_blank" rel="noopener noreferrer">{vi ? 'Mở nguồn tra cứu chính thức' : 'Open official lookup'}</a>}
      <p>{source.registrationOnly ? (vi ? 'Đây là bằng chứng đăng ký cơ sở FDA; không đủ điều kiện làm chứng nhận cấp L2.' : 'FDA facility registration is not eligible as certification for L2.')
        : source.lookupUrl ? (vi ? 'Tra cứu số chứng chỉ, doanh nghiệp / cơ sở, đơn vị cấp, phạm vi và trạng thái. Lưu bản ghi nguồn hoặc ảnh chụp kết quả vào hồ sơ bên dưới.' : 'Check the certificate number, company / site, issuer, scope and status. Save the source record or screenshot below.')
          : (vi ? 'Tra cứu trực tiếp tại đơn vị cấp. Tên miền nguồn riêng phải có trong cấu hình nguồn tin cậy; lưu bằng chứng xác nhận của đơn vị cấp.' : 'Verify directly with the issuer. Its host must be configured as a trusted source. Save the issuer confirmation as evidence.')}</p>
      <small>{vi ? 'Bước tra cứu nguồn do Admin thực hiện. Kết quả không tìm thấy hoặc lỗi tra cứu chưa phải kết luận chứng chỉ giả.' : 'Source lookup is performed by Admin. A missing record or lookup failure does not establish fraud.'}</small>
    </div>}
    {admin && sourceError && <p role="alert">{vi ? 'Chưa tải được hướng dẫn nguồn.' : 'Could not load source guidance.'} <button type="button" onClick={() => setSourceAttempt(n => n + 1)}>{vi ? 'Thử lại' : 'Retry'}</button></p>}
    {admin && source && current.status === 'Submitted' && current.snapshot.license?.id.split('/')[0] !== userId && <CertificateSourceForm
      current={current} certificate={certificate} source={source} userId={userId} onSaved={onSaved} />}
    {admin && history.length > 0 && <details className="certificate-review-history"><summary>{vi ? 'Lịch sử đối chiếu và bằng chứng' : 'Source review history and evidence'} ({history.length})</summary>
      <ol>{history.map(r => <li key={r.id}>
        <strong>{certificateOutcome(r.outcome, vi)}</strong> · <time dateTime={r.checkedAt}>{new Date(r.checkedAt).toLocaleString(locale)}</time>
        <p>{vi ? 'Admin' : 'Reviewer'}: {r.reviewerId} · {vi ? 'Đối chiếu thủ công nguồn chính thức' : 'Manual official source review'}</p>
        <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">{r.sourceUrl}</a>
        <dl><div><dt>{vi ? 'Bản ghi / Số chứng chỉ' : 'Record / Number'}</dt><dd>{r.recordId} / {r.number}</dd></div>
          <div><dt>{vi ? 'Đơn vị cấp' : 'Issuer'}</dt><dd>{r.issuer}</dd></div>
          <div><dt>{vi ? 'Doanh nghiệp / Cơ sở' : 'Company / Site'}</dt><dd>{r.companyName} · {r.address}</dd></div>
          <div><dt>{vi ? 'Phạm vi' : 'Scope'}</dt><dd>{r.scope}</dd></div>
          <div><dt>{vi ? 'Trạng thái nguồn / Hiệu lực đến' : 'Source status / Valid until'}</dt><dd>{r.registryStatus} · {r.sourceHasNoExpiry ? (vi ? 'Không ghi ngày hết hạn · Kiểm tra lại trong 30 ngày' : 'No expiry date · Recheck within 30 days') : r.validUntil ? new Date(r.validUntil).toLocaleDateString(locale, { timeZone: 'UTC' }) : '—'}</dd></div></dl>
        <p>{r.notes}</p>{evidenceButton(r.evidenceFile)}
        <small className="certificate-hash">SHA-256: {r.fileSha256}<br />{vi ? 'Bằng chứng nguồn' : 'Source evidence'}: {r.evidenceSha256}</small>
      </li>)}</ol>
    </details>}
  </div>
}

function CertificateSourceForm({ current, certificate, source, userId, onSaved }: {
  current: VerificationCase; certificate: SellerCertificate; source: CertificateSource; userId: string; onSaved: (next: VerificationCase) => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const id = useId()
  const [form, setForm] = useState({ outcome: source.registrationOnly ? 'LookupUnavailable' : 'Verified', sourceUrl: '', recordId: '', number: '', issuer: '', companyName: '', address: '', scope: '', registryStatus: 'Unknown', validUntil: '', notes: '' })
  const [evidence, setEvidence] = useState<SellerAttachment | null>(null)
  const [checks, setChecks] = useState([false, false, false])
  const [sourceHasNoExpiry, setSourceHasNoExpiry] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pendingUploads = usePendingUploads(userId)
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  const verified = form.outcome === 'Verified'
  const labels: Record<string, string> = vi
    ? { sourceUrl: 'URL bản ghi nguồn', recordId: 'Mã bản ghi nguồn', number: 'Số trên nguồn', issuer: 'Đơn vị cấp trên nguồn', companyName: 'Doanh nghiệp / Cơ sở trên nguồn', address: 'Địa chỉ cơ sở trên nguồn', scope: 'Phạm vi trên nguồn', validUntil: 'Hiệu lực đến theo nguồn', notes: 'Ghi chú đối chiếu / Liên hệ cơ sở với người bán' }
    : { sourceUrl: 'Source record URL', recordId: 'Source record ID', number: 'Number in source', issuer: 'Issuer in source', companyName: 'Company / Site in source', address: 'Site address in source', scope: 'Scope in source', validUntil: 'Valid until in source', notes: 'Review notes / Relationship of site to seller' }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || pendingUploads) return
    if (!evidence || !form.sourceUrl.trim() || form.notes.trim().length < 10 || (verified && (checks.some(c => !c)
      || ['recordId', 'number', 'issuer', 'companyName', 'address', 'scope'].some(key => !form[key as keyof typeof form].trim()) || (!sourceHasNoExpiry && !form.validUntil) || form.registryStatus !== 'Active'))) {
      setError(vi ? 'Bổ sung URL nguồn, file bằng chứng và ghi chú ít nhất 10 ký tự. Kết quả đã xác minh cần đủ dữ liệu nguồn, hiệu lực và ba mục kiểm tra.' : 'Add the source URL, evidence file and at least 10 characters of notes. Verified results require complete source details, active validity and all three checks.'); return
    }
    setBusy(true); setError('')
    try {
      const next = await request<VerificationCase>(`/api/v1/onboarding/admin/verification/${current.id}/certificates`, { method: 'POST', signal: AbortSignal.timeout(90_000), body: {
        ...form, expectedVersion: current.version, certificateId: certificate.id, evidenceFileId: evidence.id,
        validUntil: !sourceHasNoExpiry && form.validUntil ? `${form.validUntil}T23:59:59+00:00` : null, sourceHasNoExpiry,
        sourceChecked: checks[0], identityChecked: checks[1], scopeChecked: checks[2],
      } })
      onSaved(next)
    } catch (error) { setError(certificateError(error, vi)) } finally { setBusy(false) }
  }
  return <details className="certificate-source-entry"><summary>{vi ? 'Ghi kết quả đối chiếu chứng chỉ này' : 'Record this certificate’s source review'}</summary>
    <form className="certificate-source-form" noValidate onSubmit={event => { void submit(event) }}><fieldset disabled={busy}>
      <label data-field-size="standard" htmlFor={`${id}-outcome`}>{vi ? 'Kết quả đối chiếu' : 'Review outcome'}<select id={`${id}-outcome`} value={form.outcome} onChange={e => setForm(v => ({ ...v, outcome: e.target.value }))}>
        {['Verified', 'Mismatch', 'NotFound', 'LookupUnavailable'].map(value => <option key={value} value={value} disabled={value === 'Verified' && source.registrationOnly}>{certificateOutcome(value, vi)}</option>)}
      </select></label>
      {(['sourceUrl', 'recordId', 'number', 'issuer', 'companyName', 'address', 'scope', 'validUntil', 'notes'] as const).filter(key => key !== 'validUntil' || !sourceHasNoExpiry).map(key => <label key={key} htmlFor={`${id}-${key}`} data-field-size={key === 'number' || key === 'recordId' ? 'code' : key === 'validUntil' ? 'short' : 'text'}>
        {labels[key]}{key === 'sourceUrl' || key === 'notes' || verified ? ' *' : ''}
        {key === 'validUntil' ? <LocalizedDateInput id={`${id}-${key}`} value={form[key]} min={today} required={verified} onChange={value => setForm(v => ({ ...v, [key]: value }))} />
          : key === 'scope' || key === 'notes' ? <textarea id={`${id}-${key}`} rows={3} maxLength={key === 'notes' ? 2000 : 1000} value={form[key]} onChange={e => setForm(v => ({ ...v, [key]: e.target.value }))} />
            : <input id={`${id}-${key}`} type={key === 'sourceUrl' ? 'url' : 'text'} maxLength={key === 'sourceUrl' ? 2000 : key === 'address' ? 500 : 200} value={form[key]} onChange={e => setForm(v => ({ ...v, [key]: e.target.value }))} />}
      </label>)}
      <label className="certificate-no-expiry"><input type="checkbox" checked={sourceHasNoExpiry} onChange={event => setSourceHasNoExpiry(event.target.checked)} />{vi ? 'Nguồn xác nhận không có ngày hết hạn · VYGO yêu cầu kiểm tra lại sau 30 ngày' : 'Source confirms no expiry date · VYGO requires a new review after 30 days'}</label>
      <label htmlFor={`${id}-status`} data-field-size="standard">{vi ? 'Trạng thái trên nguồn' : 'Status in source'}<select id={`${id}-status`} value={form.registryStatus} onChange={e => setForm(v => ({ ...v, registryStatus: e.target.value }))}>
        {(vi ? [['Unknown', 'Chưa xác định'], ['Active', 'Đang có hiệu lực'], ['Suspended', 'Tạm đình chỉ'], ['Revoked', 'Đã thu hồi'], ['Expired', 'Hết hạn']] : [['Unknown', 'Unknown'], ['Active', 'Active'], ['Suspended', 'Suspended'], ['Revoked', 'Revoked'], ['Expired', 'Expired']]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <div className="certificate-source-file" data-field-size="standard"><strong>{vi ? 'Bằng chứng từ nguồn tra cứu *' : 'Source lookup evidence *'}</strong>
        <SellerFilePicker userId={userId} value={evidence} inline onChange={setEvidence} onStorageError={() => setError(vi ? 'Chưa lưu được bằng chứng nguồn.' : 'Could not store source evidence.')} />
      </div>
      <div className="verification-checks">{(vi ? ['Đã xem bản gốc, kiểm tra số chứng chỉ và thẩm quyền đơn vị cấp trên nguồn chính thức', 'Đã kiểm tra đúng doanh nghiệp / cơ sở và quan hệ với hồ sơ người bán', 'Đã kiểm tra phạm vi phù hợp sản phẩm / thị trường và trạng thái còn hiệu lực']
        : ['Original, certificate number and issuer authority checked against official source', 'Company / site identity and relationship to seller checked', 'Scope fits products / markets and certification is currently active']).map((label, index) => <label key={label}><input type="checkbox" checked={checks[index]} onChange={e => setChecks(values => values.map((v, i) => i === index ? e.target.checked : v))} />{label}</label>)}</div>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy || pendingUploads > 0}>{busy || pendingUploads ? (vi ? 'Đang lưu…' : 'Saving…') : (vi ? 'Lưu kết quả và bằng chứng' : 'Save review and evidence')}</button>
    </fieldset></form>
  </details>
}
