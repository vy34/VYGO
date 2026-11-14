import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import SellerDocumentsEditor from './SellerDocumentsEditor'
import OverviewIcon from '../../shared/components/OverviewIcon'
import { ApiError, request } from '../../shared/api/client'
import { useLocale } from '../../shared/i18n/LocaleProvider'
import { useAuth } from '../auth/AuthProvider'
import { getSellerFile } from './sellerOnboarding'
import type { SellerAttachment } from './sellerOnboarding'
import type { VerificationCase } from './onboardingApi'
import DocumentPreview from './DocumentPreview'
import CertificateReviewPanel from './CertificateReviewPanel'
import { certificateError, readyForL2 } from './certificateVerification'

const statusText: Record<string, [string, string]> = {
  Submitted: ['Chờ Admin thẩm định', 'Awaiting Admin review'], Approved: ['Đã cấp', 'Granted'],
  Rejected: ['Đã từ chối', 'Rejected'], ChangesRequested: ['Cần bổ sung hồ sơ', 'Changes requested'],
  Superseded: ['Đã có hồ sơ thay thế', 'Replaced by a new submission'], Revoked: ['Đã thu hồi', 'Revoked'], Expired: ['Đã hết hiệu lực', 'Expired'],
}

function VerificationCover({ level, vi }: { level: number | null; vi: boolean }) {
  return <div className="verification-cover">
    <div className="verification-cover-copy">
      <h2 id="verification-heading">{vi ? 'Minh bạch hôm nay.' : 'Transparency today.'}<br /><em>{vi ? 'Tin cậy dài lâu.' : 'Lasting trust.'}</em></h2>
      <p>{vi ? 'Mỗi giấy tờ là một minh chứng. Mỗi minh chứng vun đắp một kết nối bền lâu.' : 'Every document adds evidence. Every piece of evidence builds a lasting connection.'}</p>
    </div>
    <svg className="verification-landscape" viewBox="0 0 480 260" fill="none" aria-hidden="true">
      <circle cx="310" cy="72" r="39" fill="currentColor" fillOpacity=".09" />
      <path d="M-50 230C90 66 230 102 530 187M-50 246C90 82 230 118 530 203M-50 262C90 98 230 134 530 219M-50 278C90 114 230 150 530 235M-50 294C90 130 230 166 530 251M-50 310C90 146 230 182 530 267" stroke="currentColor" strokeOpacity=".22" />
      <path d="M190 260C250 144 365 111 510 127M220 270C280 154 395 121 540 137M250 280C310 164 425 131 570 147" stroke="currentColor" strokeOpacity=".16" />
      <path d="M310 111V79m0 19c-17 0-23-10-23-22 16 0 23 8 23 22Zm0-9c0-17 10-24 23-24 0 17-9 24-23 24Z" stroke="currentColor" strokeWidth="1.5" />
    </svg>
    <div className="verification-cover-level">
      <div className="verification-trust-seal" aria-label={vi ? `Cấp hiện tại: ${level === null ? 'chưa tải' : `L${level}`}` : `Current level: ${level === null ? 'unavailable' : `L${level}`}`}>
        <OverviewIcon name="sprout" size={20} /><strong>{level === null ? '—' : `L${level}`}</strong><span>{vi ? 'CẤP HIỆN TẠI' : 'CURRENT LEVEL'}</span>
      </div>
      <div><strong>{level === null ? (vi ? 'Hồ sơ của bạn' : 'Your profile') : level === 0 ? (vi ? 'Thông tin tự khai' : 'Self-declared information') : level === 1 ? (vi ? 'Pháp lý đã xác minh' : 'Legal documents verified') : (vi ? 'Chứng nhận đã xác minh' : 'Certificates verified')}</strong>
        <p>{vi ? 'L1 · Giấy tờ pháp lý' : 'L1 · Legal documents'}<br />{vi ? 'L2 · Chứng nhận chuyên ngành' : 'L2 · Industry certificates'}</p>
      </div>
    </div>
  </div>
}

function SubmissionCertificates({ submission, vi }: { submission: VerificationCase; vi: boolean }) {
  if (submission.requestedLevel < 2) return null
  const certificates = submission.snapshot.certificates
  const name = (value: string) => value.trim() || (vi ? 'Chứng nhận chưa có tên' : 'Unnamed certificate')
  return <strong title={certificates.map(certificate => `${name(certificate.name)} · ${vi ? 'Số' : 'No.'}: ${certificate.number.trim() || '—'}`).join('\n')}>
    {certificates.length ? certificates.map(certificate => name(certificate.name)).join(' · ') : (vi ? 'Xác minh chứng nhận' : 'Certificate verification')}
  </strong>
}

function EvidenceButton({ file, title }: { file: SellerAttachment | null; title?: string }) {
  const { locale } = useLocale()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  if (!file) return null
  async function open() {
    if (!file) return
    setBusy(true); setError(false)
    try {
      const original = await getSellerFile(file.id.split('/')[0], file)
      if (!original) throw new Error('Missing original')
      setUrl(URL.createObjectURL(original))
    } catch { setError(true) } finally { setBusy(false) }
  }
  return <><button className="verification-file-button" type="button" onClick={() => { void open() }} disabled={busy}><OverviewIcon name="document" size={21} /><span><strong>{title || (locale === 'vi' ? 'Tài liệu đính kèm' : 'Attached document')}</strong><small title={file.name}>{file.name}</small></span><span className="verification-file-action">{busy ? (locale === 'vi' ? 'Đang mở…' : 'Opening…') : (locale === 'vi' ? 'Xem tài liệu' : 'View document')}<OverviewIcon name="arrow" size={16} /></span></button>{error && <p role="alert">{locale === 'vi' ? 'Chưa mở được tệp. Vui lòng thử lại.' : 'Could not open the file. Please retry.'}</p>}{url && <DocumentPreview url={url} type={file.type} name={file.name} onClose={() => setUrl('')} />}</>
}

export default function VerificationWorkspace({ admin = false, showUpdateAction = true, documentsOpen = false, onDocumentsClose }: { admin?: boolean; showUpdateAction?: boolean; documentsOpen?: boolean; onDocumentsClose?: () => void }) {
  const { locale } = useLocale()
  const { user } = useAuth()
  const vi = locale === 'vi'
  const [editingDocuments, setEditingDocuments] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [cases, setCases] = useState<VerificationCase[]>([])
  const [trustLevel, setTrustLevel] = useState(0)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState('')
  const [filter, setFilter] = useState(admin ? 'Submitted' : 'all')
  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    void Promise.all([request<VerificationCase[]>(`/api/v1/onboarding/${admin ? 'admin/' : ''}verification`, { signal: controller.signal }), admin ? Promise.resolve(null) : request<{ profile: { trustLevel: number } }>('/api/v1/seller/profile', { signal: controller.signal })])
      .then(([data, own]) => { setCases([...data].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))); setTrustLevel(own?.profile?.trustLevel ?? 0); setState('ready') })
      .catch(() => { if (!controller.signal.aborted) setState('error') })
    return () => controller.abort()
  }, [admin, attempt])
  const visible = cases.filter(c => filter === 'all' || c.status === filter)
  const current = visible.find(c => c.id === selected) ?? visible[0]
  const label = (status: string) => statusText[status]?.[vi ? 0 : 1] ?? status
  const actionLabel = (action: string, system: boolean) => ({ Approve: vi ? (system ? 'Cấp tự động' : 'Duyệt') : (system ? 'Automatic grant' : 'Approved'), Reject: vi ? 'Từ chối' : 'Rejected', RequestChanges: vi ? 'Yêu cầu bổ sung' : 'Changes requested', Revoke: vi ? 'Thu hồi' : 'Revoked', Expire: vi ? 'Hết hiệu lực' : 'Expired' })[action] ?? action
  return <section className="verification-workspace" aria-labelledby="verification-heading">{admin ? <div className="verification-intro"><h2 id="verification-heading">{vi ? 'Thẩm định hồ sơ người bán' : 'Seller verification reviews'}</h2><p>{vi ? 'Đối chiếu bản gốc và ghi rõ nguồn kiểm tra trước khi duyệt L1. Chỉ duyệt L2 sau khi L1 của cùng bộ giấy tờ được duyệt và chứng nhận đã được kiểm tra.' : 'Review originals and record your sources before approving L1. L2 requires approval of the same L1 evidence and certificate reviews.'}</p></div> : <VerificationCover level={state === 'ready' ? trustLevel : null} vi={vi} />}
    {!admin && user && (documentsOpen || editingDocuments) && <SellerDocumentsEditor key={user.id} user={user}
      onClose={() => { setEditingDocuments(false); onDocumentsClose?.() }}
      onSubmitted={() => { setEditingDocuments(false); onDocumentsClose?.(); setSubmitted(true); setFilter('all'); setSelected(''); setAttempt(value => value + 1) }} />}
    {submitted && <p className="verification-submit-success" role="status"><OverviewIcon name="check" size={18} /><span>{vi ? 'Đã gửi hồ sơ xét duyệt.' : 'Documents submitted for review.'}</span></p>}
    <div className="verification-toolbar"><div className="setup-summary-actions">
      <label><OverviewIcon name="filter" size={15} /><span className="verification-filter-label">{vi ? 'Trạng thái' : 'Status'}</span><select aria-label={vi ? 'Lọc theo trạng thái' : 'Filter by status'} value={filter} onChange={e => setFilter(e.target.value)}><option value="all">{vi ? 'Tất cả trạng thái' : 'All statuses'}</option>{Object.keys(statusText).map(status => <option key={status} value={status}>{label(status)}</option>)}</select></label>
      <button className="verification-refresh" type="button" aria-label={vi ? 'Làm mới hồ sơ' : 'Refresh submissions'} title={vi ? 'Làm mới hồ sơ' : 'Refresh submissions'} disabled={state === 'loading'} onClick={() => setAttempt(v => v + 1)}><OverviewIcon name="refresh" size={17} /></button>
      {!admin && showUpdateAction && <button type="button" className="verification-update-button" aria-expanded={documentsOpen || editingDocuments} aria-controls="verification-document-editor" onClick={() => { setSubmitted(false); setEditingDocuments(true) }}><OverviewIcon name="edit" size={16} />{vi ? 'Cập nhật giấy tờ' : 'Update documents'}</button>}
    </div></div>

    {state === 'loading' && <p className="verification-message" role="status">{vi ? 'Đang tải hồ sơ…' : 'Loading submissions…'}</p>}
    {state === 'error' && <p className="onboarding-submit-error" role="alert">{vi ? 'Không tải được hồ sơ. Dùng nút Làm mới để thử lại.' : 'Could not load submissions. Use Refresh to retry.'}</p>}
    {state === 'ready' && !visible.length && <div className="verification-empty"><OverviewIcon name="document" size={30} /><h3>{vi ? 'Chưa có hồ sơ ở trạng thái này' : 'No submissions with this status'}</h3><p>{vi ? 'Chọn trạng thái khác hoặc cập nhật giấy tờ để gửi hồ sơ xác minh.' : 'Choose another status or update your documents to submit for verification.'}</p></div>}
    {state === 'ready' && current && <div className="verification-layout"><aside className="verification-sidebar"><div className="verification-list" aria-label={vi ? 'Danh sách hồ sơ' : 'Submissions'}>{visible.map(c => <button key={c.id} type="button" className={c.id === current.id ? 'is-selected' : ''} aria-pressed={c.id === current.id} onClick={() => setSelected(c.id)}><span className="verification-entry-date"><time dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleDateString(locale)}</time></span>{admin && <strong>{c.companyName}</strong>}{c.requestedLevel >= 2 ? <SubmissionCertificates submission={c} vi={vi} /> : !admin && <strong>{vi ? 'Xác minh pháp lý' : 'Legal verification'}</strong>}<span className="verification-list-level"><span className="verification-entry-level">L{c.requestedLevel}</span><span className={`verification-status is-${c.status.toLowerCase()}`}>{label(c.status)}</span></span></button>)}</div></aside><article className="verification-detail" key={current.id + current.version}>
      <header className="verification-detail-heading"><div><p className="verification-case-id">{vi ? 'Hồ sơ' : 'Case'} #{current.id.slice(0, 8).toUpperCase()}<span className="verification-requested-level">{vi ? 'Đề nghị cấp' : 'Requested'} L{current.requestedLevel}</span></p><h3>{admin ? current.companyName : current.requestedLevel >= 2 ? (current.snapshot.certificates.map(c => c.name.trim()).filter(Boolean).join(' · ') || (vi ? 'Xác minh chứng nhận' : 'Certificate verification')) : (vi ? 'Xác minh pháp lý' : 'Legal verification')}</h3><p className="verification-submitted-at">{vi ? 'Gửi ngày ' : 'Submitted '}{new Date(current.createdAt).toLocaleString(locale)}</p>
      <div className={`verification-case-state is-${current.status.toLowerCase()}`}><strong>{label(current.status)}</strong></div>
      {current.status === 'ChangesRequested' && <p className="verification-change-note">{vi ? 'Xem yêu cầu trong lịch sử xử lý và cập nhật giấy tờ để gửi lại.' : 'Read the feedback in the decision history and update your documents to resubmit.'}</p>}
      </div></header>
      <section className="verification-detail-section verification-business-section">
      <h4 className="verification-section-title"><span className="verification-section-number" aria-hidden="true">01</span>{vi ? 'Thông tin doanh nghiệp' : 'Business details'}<OverviewIcon name="briefcase" size={20} /></h4>
      <dl className="verification-meta verification-facts"><div data-field-size="text"><dt>{vi ? 'Doanh nghiệp' : 'Business'}</dt><dd>{current.companyName}</dd></div><div data-field-size="code"><dt>{vi ? 'Mã số thuế' : 'Tax ID'}</dt><dd>{current.snapshot.company.taxId || '—'}</dd></div><div data-field-size="text"><dt>{vi ? 'Địa chỉ' : 'Address'}</dt><dd>{current.snapshot.company.address || '—'}</dd></div>{current.requestedLevel === 1 && current.validUntil && <div data-field-size="short"><dt>{vi ? 'Hiệu lực đến' : 'Evidence valid until'}</dt><dd>{new Date(current.validUntil).toLocaleDateString(locale, { timeZone: 'UTC' })}</dd></div>}</dl>
      </section>
      <section className="verification-detail-section">
      <h4 className="verification-section-title"><span className="verification-section-number" aria-hidden="true">02</span>{vi ? current.requestedLevel >= 2 ? 'Chứng nhận & tài liệu' : 'Tài liệu pháp lý' : current.requestedLevel >= 2 ? 'Certificates & documents' : 'Legal documents'}<OverviewIcon name={current.requestedLevel >= 2 ? 'award' : 'document'} size={20} /></h4>
      <div className="verification-evidence-list">
      {current.requestedLevel === 1 && <div className="verification-evidence verification-evidence-card"><div className="verification-attachment-row"><span>{vi ? 'Giấy tờ pháp lý' : 'Legal document'}</span><div>{current.snapshot.license ? <EvidenceButton file={current.snapshot.license} title={vi ? 'Giấy tờ pháp lý doanh nghiệp' : 'Business legal document'} /> : <p>{vi ? 'Chưa có tài liệu đính kèm.' : 'No document attached.'}</p>}</div></div></div>}
      {current.requestedLevel >= 2 && current.snapshot.certificates.map(c => <div className="verification-evidence verification-evidence-card" key={c.id}>{(admin || current.snapshot.certificates.length > 1) && <h4><OverviewIcon name="award" size={17} />{c.name || (vi ? 'Chứng nhận chưa có tên' : 'Unnamed certificate')}</h4>}
        <dl className="verification-facts"><div data-field-size="code"><dt>{vi ? 'Số khai báo' : 'Declared number'}</dt><dd>{c.number || '—'}</dd></div><div data-field-size="text"><dt>{vi ? 'Đơn vị cấp' : 'Issuer'}</dt><dd>{c.issuer || '—'}</dd></div><div data-field-size="text"><dt>{vi ? 'Phạm vi khai báo' : 'Declared scope'}</dt><dd>{c.scope || '—'}</dd></div><div data-field-size="short"><dt>{vi ? 'Hạn khai báo' : 'Declared expiry'}</dt><dd>{c.noExpiry ? (vi ? 'Không ghi ngày hết hạn' : 'No expiry date') : c.expiry ? new Date(c.expiry).toLocaleDateString(locale, { timeZone: 'UTC' }) : '—'}</dd></div></dl>
        <div className="verification-attachment-row"><span>{vi ? 'Tệp chứng nhận' : 'Certificate file'}</span><div>{c.file ? <EvidenceButton file={c.file} title={c.name || (vi ? 'Chứng nhận' : 'Certificate')} /> : <p>{vi ? 'Chưa có tài liệu đính kèm.' : 'No document attached.'}</p>}</div></div>
        <CertificateReviewPanel current={current} certificate={c} userId={user?.id ?? ''} admin={admin}
          evidenceButton={file => <EvidenceButton file={file} />} onSaved={next => setCases(values => values.map(value => value.id === next.id ? next : value))} />
      </div>)}
      </div></section>
      {admin && (current.status === 'Submitted' || current.status === 'Approved') && current.snapshot.license?.id.split('/')[0] !== user?.id && <ReviewForm current={current} onSaved={() => setAttempt(v => v + 1)} />}
      {!!current.decisions.length && <><h4 className="verification-section-title">{vi ? 'Lịch sử xử lý' : 'Decision history'}</h4><ol className="verification-history">{current.decisions.map((d, index) => <li key={index}><strong>{d.actorType === 'System' ? (vi ? 'Hệ thống' : 'System') : 'Admin'} · {actionLabel(d.action, d.actorType === 'System')} · L{d.previousLevel} → L{d.resultingLevel}</strong><p>{d.actorType === 'System' && d.action === 'Approve' ? (vi ? 'Đã nhận đủ giấy tờ cơ bản, hệ thống tự động cấp L1.' : 'Basic documents received; L1 granted automatically.') : d.actorType === 'System' && d.action === 'Expire' ? (vi ? 'Chứng nhận đã hết hạn; cấp hiện tại được tính lại theo bằng chứng còn hiệu lực.' : 'A certificate expired. The current level was recalculated from remaining valid evidence.') : d.reason}</p>{admin && d.sourceNotes && <p>{d.sourceNotes}</p>}<time>{new Date(d.createdAt).toLocaleString(locale)}</time></li>)}</ol></>}
    </article></div>}
  </section>
}

function ReviewForm({ current, onSaved }: { current: VerificationCase; onSaved: () => void }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [action, setAction] = useState(current.status === 'Approved' ? 'Revoke' : 'Approve')
  const [reason, setReason] = useState('')
  const [sources, setSources] = useState('')
  const [checks, setChecks] = useState([false, false, false])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now] = useState(Date.now)
  const certificatesReady = current.requestedLevel === 1 || readyForL2(current, now)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError('')
    if (action === 'Approve' && !certificatesReady) {
      setError(vi ? 'Hoàn thành đối chiếu nguồn và lưu bằng chứng cho từng chứng chỉ trước khi duyệt L2.' : 'Verify the source and save evidence for every certificate before approving L2.'); return
    }
    if (reason.trim().length < 10 || (action === 'Approve' && (checks.some(v => !v) || sources.trim().length < 10))) {
      setError(vi ? 'Ghi lý do ít nhất 10 ký tự. Khi duyệt, hoàn thành đủ kiểm tra và ghi nguồn đối chiếu ít nhất 10 ký tự.' : 'Enter a reason of at least 10 characters. Approval also requires every check and at least 10 characters of source notes.'); return
    }
    setBusy(true)
    try {
      await request(`/api/v1/onboarding/admin/verification/${current.id}/decisions`, { method: 'POST', body: { action, reason, sourceNotes: sources, expectedVersion: current.version, documentsChecked: checks[0], identityChecked: checks[1], scopeChecked: checks[2] } })
      onSaved()
    } catch (error) { setError(error instanceof ApiError && error.status === 409 ? (vi ? 'Hồ sơ đã thay đổi. Làm mới để kiểm tra quyết định mới nhất.' : 'This submission changed. Refresh before making a decision.') : certificateError(error, vi)) }
    finally { setBusy(false) }
  }
  return <form className="verification-review" noValidate onSubmit={event => { void submit(event) }}><fieldset className="onboarding-form-fields" disabled={busy}><label>{vi ? 'Quyết định' : 'Decision'}<select value={action} onChange={e => setAction(e.target.value)}>{(current.status === 'Approved' ? [['Revoke', vi ? 'Thu hồi cấp xác minh' : 'Revoke verification']] : [['Approve', vi ? `Duyệt L${current.requestedLevel}` : `Approve L${current.requestedLevel}`], ['RequestChanges', vi ? 'Yêu cầu bổ sung' : 'Request changes'], ['Reject', vi ? 'Từ chối' : 'Reject']]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    {action === 'Approve' && <div className="verification-checks">{(vi ? ['Đã xem tài liệu gốc và đối chiếu nguồn cấp', 'Chủ thể trên giấy tờ khớp hồ sơ người bán', current.requestedLevel === 1 ? 'Giấy tờ còn hiệu lực, phù hợp loại hình người bán' : 'Chứng nhận còn hiệu lực, phù hợp sản phẩm / thị trường'] : ['Originals and issuer sources checked', 'Document identity matches the seller', current.requestedLevel === 1 ? 'Legal documents are current and appropriate for the seller type' : 'Certificates are current and relevant to the product / market']).map((label, index) => <label key={label}><input type="checkbox" checked={checks[index]} onChange={e => setChecks(v => v.map((value, i) => i === index ? e.target.checked : value))} />{label}</label>)}</div>}
    <label>{vi ? 'Lý do / Nội dung gửi người bán *' : 'Reason / Feedback for the seller *'}<textarea value={reason} maxLength={2000} required minLength={10} rows={3} onChange={e => setReason(e.target.value)} /></label>
    {action === 'Approve' && <label>{vi ? 'Nguồn kiểm tra và ghi chú nội bộ *' : 'Verification sources and internal notes *'}<textarea value={sources} maxLength={4000} required minLength={10} rows={3} onChange={e => setSources(e.target.value)} /></label>}
    {action === 'Approve' && !certificatesReady && <p role="status">{vi ? 'L2 chờ kết quả đối chiếu có bằng chứng cho tất cả chứng chỉ. Kết quả kiểm tra cần được ghi trong 30 ngày gần nhất và còn hiệu lực.' : 'L2 requires evidence-backed source reviews for all certificates, checked within the last 30 days and still valid.'}</p>}
    {error && <p role="alert" className="onboarding-submit-error">{error}</p>}<button className="verification-decision-button" type="submit" disabled={busy || (action === 'Approve' && !certificatesReady)}>{busy ? (vi ? 'Đang ghi nhận…' : 'Saving…') : (vi ? 'Ghi nhận quyết định' : 'Record decision')}</button></fieldset></form>
}
