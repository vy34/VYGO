import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { ApiError } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import DocumentPreview from './DocumentPreview'
import L3MfaPanel from './L3MfaPanel'
import { l3Api, l3Error, l3States } from '../api/l3Api'
import type { L3Detail, L3Draft, L3Eligibility, L3Evidence, L3MfaStatus, L3Page, L3Review, L3Row } from '../api/l3Api'
import '../styles/l3-workspace.css'
import { countries } from '../../../shared/data/countries'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import type { L3OrderPage } from '../api/l3Api'

const emptyReview: L3Review = { verifiedCategory: '', verifiedCountry: '', verifiedScope: '', independentSource: '', contactChannel: '', confirmedBy: '', method: '', findings: '', checkedOn: null, evidenceId: null, identityChecked: false, tradeChecked: false, scopeChecked: false }

export default function L3Workspace({ admin = false }: { admin?: boolean }) {
  const { locale } = useLocale(); const vi = locale === 'vi'; const { user } = useAuth()
  const [orders, setOrders] = useState<L3OrderPage | null>(null); const [orderPage, setOrderPage] = useState(1)
  const [list, setList] = useState<L3Page | null>(null); const [page, setPage] = useState(1)
  const [eligibility, setEligibility] = useState<L3Eligibility | null>(null)
  const [detail, setDetail] = useState<L3Detail | null>(null); const [draft, setDraft] = useState<L3Draft | null>(null)
  const [review, setReview] = useState<L3Review>(emptyReview); const [reason, setReason] = useState(''); const [until, setUntil] = useState('')
  const [mfa, setMfa] = useState<L3MfaStatus | null>(null); const mfaStatus = useCallback((value: L3MfaStatus) => setMfa(value), [])
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [success, setSuccess] = useState('')
  const [attempt, setAttempt] = useState(0); const [preview, setPreview] = useState<{ url: string; file: L3Evidence } | null>(null)
  const keys = useRef(new Map<string, string>())
  const dirty = detail?.state === 'Draft' && draft !== null && JSON.stringify(draft) !== JSON.stringify(detail.draft)
  const reviewDirty = admin && detail?.state === 'UnderReview' && JSON.stringify(review) !== JSON.stringify(detail.review ?? emptyReview)
  const unsaved = dirty || reviewDirty
  const stateText = (state: string) => l3States[state]?.[vi ? 0 : 1] ?? state
  const eventText = (action: string) => ({ Create: vi ? 'Tạo hồ sơ' : 'Created', Save: vi ? 'Lưu nháp' : 'Draft saved', Upload: vi ? 'Tải bằng chứng' : 'Evidence uploaded', Submit: vi ? 'Gửi thẩm định' : 'Submitted', Claim: vi ? 'Nhận thẩm định' : 'Review claimed', Review: vi ? 'Hoàn tất thẩm định' : 'Review completed', Approve: vi ? 'Phê duyệt L3' : 'L3 approved', Revoke: vi ? 'Thu hồi L3' : 'L3 revoked', RequestChanges: vi ? 'Yêu cầu bổ sung' : 'Changes requested', Reject: vi ? 'Từ chối' : 'Rejected', Revise: vi ? 'Tạo bản bổ sung / gia hạn' : 'Revision created', Withdraw: vi ? 'Rút hồ sơ' : 'Withdrawn', Supersede: vi ? 'Thay thế bằng hồ sơ mới' : 'Superseded', Rescan: vi ? 'Quét lại tệp' : 'File rescanned' } as Record<string,string>)[action] ?? action
  const codeError = (e: unknown) => l3Error(e instanceof ApiError ? e.code : '', vi)
  useEffect(() => {
    const controller = new AbortController(); setLoading(true)
    void Promise.all([l3Api.list(page, controller.signal), admin ? Promise.resolve(null) : l3Api.eligibility(controller.signal)])
      .then(([rows, condition]) => { setList(rows); setEligibility(condition) })
      .catch(e => { if (!controller.signal.aborted) setError(codeError(e)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
    // Locale is included so errors follow the selected language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, attempt, admin, locale, user?.id])
  useEffect(() => {
    if (admin || draft?.source !== 'VYGO') return
    const controller = new AbortController()
    void l3Api.orders(orderPage, controller.signal).then(setOrders).catch(e => { if (!controller.signal.aborted) setError(codeError(e)) })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin, draft?.source, orderPage, user?.id, attempt, locale])
  useEffect(() => {
    if (!unsaved) return
    const listener = (e: BeforeUnloadEvent) => { e.preventDefault() }
    const click = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('a[href], [data-l3-navigation] button')) return
      if (!window.confirm(vi ? 'Bạn có nội dung chưa lưu. Rời màn hình này?' : 'You have unsaved entries. Leave this screen?')) { e.preventDefault(); e.stopPropagation() }
    }
    window.addEventListener('beforeunload', listener)
    document.addEventListener('click', click, true)
    return () => { window.removeEventListener('beforeunload', listener); document.removeEventListener('click', click, true) }
  }, [unsaved, vi])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url) }, [preview])
  const canLeave = () => !unsaved || window.confirm(vi ? 'Bạn có nội dung chưa lưu. Bỏ nội dung này để mở hồ sơ khác?' : 'You have unsaved entries. Discard them to open another application?')
  function accept(value: L3Detail) { setDetail(value); setDraft({ ...value.draft, category: value.draft.category ?? '', tradeType: value.draft.tradeType ?? 'Export', source: value.draft.source ?? 'External', orderId: value.draft.orderId ?? null, agreementId: value.draft.agreementId ?? null, deliveryProofId: value.draft.deliveryProofId ?? null }); setReview({ ...emptyReview, ...value.review }); setReason(''); setUntil('') }
  function keyFor(value: unknown) { const fingerprint = JSON.stringify(value); let key = keys.current.get(fingerprint); if (!key) { key = randomUuid(); keys.current.set(fingerprint, key) } return key }
  async function act(action: string, row?: L3Row) {
    if (busy) return
    if ((action === 'Create' || row) && !canLeave()) return
    if (['Approve', 'Reject', 'Revoke', 'Withdraw', 'RequestChanges'].includes(action) && !window.confirm(vi ? 'Xác nhận thực hiện thao tác trên hồ sơ này?' : 'Confirm this action on the application?')) return
    setBusy(true); setError(''); setSuccess('')
    try {
      let current = detail
      if (action === 'Submit' && current && dirty) {
        const save = { expectedVersion: current.version, draft }
        current = await l3Api.act(current.id, 'Save', { ...save, requestKey: keyFor({ id: current.id, action: 'Save', ...save }) }); accept(current)
      }
      const id = row?.id ?? (action === 'Create' ? null : current?.id ?? null)
      const payload = { expectedVersion: row?.version ?? (action === 'Create' ? '' : current?.version ?? ''),
        draft: action === 'Save' ? draft : undefined, review: action === 'Review' ? review : undefined,
        reason: ['Approve', 'Reject', 'Revoke', 'RequestChanges'].includes(action) ? reason : '', validUntil: action === 'Approve' ? until || null : null }
      const result = await l3Api.act(id, action, { ...payload, requestKey: keyFor({ id, action, ...payload }) })
      accept(result); setAttempt(v => v + 1); setSuccess(vi ? 'Đã lưu thao tác trên hồ sơ.' : 'Application updated.')
    } catch (e) { setError(codeError(e)) }
    finally { setBusy(false) }
  }
  async function open(id: string) {
    if (!canLeave()) return
    setBusy(true); setError(''); setSuccess('')
    try { accept(await l3Api.detail(id)) } catch (e) { setError(codeError(e)) }
    finally { setBusy(false) }
  }
  async function upload(event: ChangeEvent<HTMLInputElement>, kind: string) {
    const file = event.target.files?.[0]; event.target.value = ''
    if (!file || !detail) return
    if (file.size > 15 * 1024 * 1024) { setError(l3Error('L3_FILE_INVALID', vi)); return }
    setBusy(true); setError('')
    try {
      const evidence = await l3Api.upload(detail.id, kind, file)
      setDetail(current => current ? { ...current, evidence: [...current.evidence, evidence] } : current)
      if (kind === 'ReferenceCheck') setReview(current => ({ ...current, evidenceId: evidence.id }))
      else setDraft(current => current ? { ...current, [({ BillOfLading: 'billOfLadingId', CertificateOfOrigin: 'certificateOfOriginId', Agreement: 'agreementId', DeliveryProof: 'deliveryProofId' } as const)[kind as 'BillOfLading' | 'CertificateOfOrigin' | 'Agreement' | 'DeliveryProof']]: evidence.id } : current)
    } catch (e) { setError(codeError(e)) }
    finally { setBusy(false) }
  }
  async function view(file: L3Evidence) {
    setBusy(true); setError('')
    try { setPreview({ url: URL.createObjectURL(await l3Api.file(file.id)), file }) } catch (e) { setError(codeError(e)) }
    finally { setBusy(false) }
  }
  async function rescan(file: L3Evidence) {
    setBusy(true); setError('')
    try { const updated = await l3Api.rescan(file.id); setDetail(current => current ? { ...current, evidence: current.evidence.map(f => f.id === updated.id ? updated : f) } : current) }
    catch (e) { setError(codeError(e)) } finally { setBusy(false) }
  }
  const allow = (action: string) => detail?.allowedActions.includes(action) ?? false
  const field = (name: keyof L3Draft, label: string, size = 'text', type = 'text', maxLength = 200) => draft && <label data-field-size={size}>{label}<input type={type} maxLength={maxLength} value={typeof draft[name] === 'string' ? draft[name] as string : ''} disabled={busy || !allow('Save')} onChange={e => setDraft({ ...draft, [name]: e.target.value || (type === 'date' ? null : '') })} /></label>
  const reviewField = (name: keyof L3Review, label: string, size = 'text', type = 'text', maxLength = 1000) => <label data-field-size={size}>{label}<input type={type} maxLength={maxLength} value={typeof review[name] === 'string' ? review[name] as string : ''} disabled={busy || !allow('Review')} onChange={e => setReview({ ...review, [name]: e.target.value || (type === 'date' ? null : '') })} /></label>
  function evidenceSelect(kind: string, value: string | null, update: (id: string | null) => void, editable: boolean) {
    return <div className="l3-evidence-select"><select aria-label={kind} data-field-size="standard" value={value ?? ''} disabled={busy || !editable} onChange={e => update(e.target.value || null)}><option value="">{vi ? 'Chọn bằng chứng' : 'Select evidence'}</option>{detail?.evidence.filter(f => f.kind === kind).map(f => <option key={f.id} value={f.id}>{f.name} · {f.scanState === 'Clean' ? (vi ? 'Đã quét sạch' : 'Scan passed') : f.scanState === 'Pending' ? (vi ? 'Chờ quét' : 'Pending scan') : (vi ? 'Không an toàn' : 'Unsafe')}</option>)}</select>
      {editable && <label className="l3-upload">{vi ? 'Tải tệp mới (PDF/PNG/JPEG, ≤15 MB)' : 'Upload new file (PDF/PNG/JPEG, ≤15 MB)'}<input type="file" accept="application/pdf,image/png,image/jpeg" disabled={busy} onChange={e => { void upload(e, kind) }} /></label>}</div>
  }
  return <section className="l3-workspace" aria-labelledby="l3-title">
    <header className="l3-introduction">
      <span className="l3-level-mark" aria-hidden="true">L3</span>
      <div><span className="l3-eyebrow">{vi ? 'Xác minh nâng cao' : 'Advanced verification'}</span><h2 id="l3-title">{vi ? 'Thẩm định giao dịch và tham chiếu' : 'Trade and partner verification'}</h2><p>{vi ? 'Thẩm định giao dịch và tham chiếu đối tác theo nhóm hàng, quốc gia cụ thể. Cấp xác minh phản ánh phạm vi bằng chứng được kiểm tra, không bảo lãnh giao dịch hoặc chất lượng mọi lô hàng.' : 'Review of trade evidence and direct partner references for a specific category and country. Verification reflects the evidence reviewed, not a transaction guarantee or a guarantee of every shipment’s quality.'}</p></div>
    </header>
    {admin && <L3MfaPanel onStatus={mfaStatus} />}
    {eligibility && <aside className="l3-eligibility">
      <div className="l3-section-heading"><h3>{vi ? 'Điều kiện và trạng thái triển khai' : 'Eligibility and availability'}</h3><span className={`l3-availability${eligibility.enabled ? ' is-enabled' : ''}`}>{eligibility.enabled ? (vi ? 'Đang tiếp nhận hồ sơ' : 'Applications open') : (vi ? 'Chưa mở tiếp nhận' : 'Applications closed')}</span></div>
      <dl className="l3-policy-metrics">
        <div><dt>{vi ? 'Tuổi giao dịch tối đa' : 'Maximum trade age'}</dt><dd>{eligibility.policy.tradeAgeMonths} <span>{vi ? 'tháng' : 'months'}</span></dd></div>
        <div><dt>{vi ? 'Tuổi tham chiếu tối đa' : 'Maximum reference age'}</dt><dd>{eligibility.policy.referenceAgeDays} <span>{vi ? 'ngày' : 'days'}</span></dd></div>
        <div><dt>{vi ? 'Hiệu lực L3 tối đa' : 'Maximum L3 validity'}</dt><dd>{eligibility.policy.grantMonths} <span>{vi ? 'tháng' : 'months'}</span></dd></div>
      </dl>
      <p className="l3-policy-note">{vi ? 'Hiệu lực L3 không vượt quá thời hạn L1/L2.' : 'L3 validity is capped by L1/L2 validity.'} {!eligibility.policyApproved && (vi ? 'Các ngưỡng trên là đề xuất, chưa phải chính sách đã được bật.' : 'These thresholds are proposed; the policy is not yet enabled.')}</p>
      <div className="l3-readiness"><h4>{vi ? 'Điều kiện tiếp nhận hồ sơ' : 'Submission requirements'}</h4>{eligibility.blockers.length ? <ul>{eligibility.blockers.map(code => <li key={code}>{l3Error(code, vi)}</li>)}</ul> : <p>{vi ? 'Có thể gửi hồ sơ để thẩm định.' : 'You may submit an application for review.'}</p>}</div>
      <details className="l3-policy-details"><summary>{vi ? 'Thông tin chính sách' : 'Policy information'}</summary><p>{eligibility.policy.version}</p></details>
    </aside>}
    {error && <ToastNotice variant="error">{error}</ToastNotice>}{success && <ToastNotice variant="success">{success}</ToastNotice>}
    <div className="l3-application-toolbar"><h3>{vi ? 'Hồ sơ L3' : 'L3 applications'}</h3><div className="l3-actions"><button type="button" disabled={loading || busy} onClick={() => { if (canLeave()) { if (detail) void open(detail.id); setAttempt(v => v + 1) } }}>{vi ? 'Tải lại' : 'Refresh'}</button>{!admin && <button type="button" className="l3-create-action" disabled={busy || !eligibility?.enabled} onClick={() => { void act('Create') }}>{vi ? 'Tạo hồ sơ L3' : 'New L3 application'}</button>}</div></div>
    {loading && <p role="status">{vi ? 'Đang tải hồ sơ…' : 'Loading applications…'}</p>}
    {list && !list.items.length && <div className="l3-empty"><strong>{vi ? 'Chưa có hồ sơ L3.' : 'No L3 applications yet.'}</strong><p>{vi ? 'Hồ sơ và tiến độ thẩm định sẽ hiển thị tại đây sau khi được tạo.' : 'Your applications and review progress will appear here once created.'}</p></div>}
    <ul className="l3-list">{list?.items.map(row => <li key={row.id}><div><strong>{row.companyName}</strong><span>{stateText(row.state)} · {vi ? 'Bản' : 'Revision'} {row.revision}</span></div><div className="l3-actions">{admin && row.state === 'Submitted' && mfa?.reviewer && <button disabled={busy || !mfa.recent} onClick={() => { void act('Claim', row) }}>{vi ? 'Nhận thẩm định' : 'Claim review'}</button>}<button disabled={busy} onClick={() => { void open(row.id) }}>{vi ? 'Xem hồ sơ' : 'Open application'}</button></div></li>)}</ul>
    {list && list.totalCount > list.pageSize && <nav className="l3-actions" aria-label={vi ? 'Phân trang hồ sơ L3' : 'L3 application pages'}><button disabled={page === 1 || busy || loading} onClick={() => { if (canLeave()) setPage(p => p - 1) }}>{vi ? 'Trước' : 'Previous'}</button><span>{page} / {Math.ceil(list.totalCount / list.pageSize)}</span><button disabled={page * list.pageSize >= list.totalCount || busy || loading} onClick={() => { if (canLeave()) setPage(p => p + 1) }}>{vi ? 'Sau' : 'Next'}</button></nav>}
    {detail && draft && <article className="l3-detail" aria-label={vi ? 'Chi tiết hồ sơ L3' : 'L3 application details'}><h3>{detail.companyName} · {stateText(detail.state)}</h3>{detail.validUntil && <p>{vi ? 'Hiệu lực đến' : 'Valid until'}: {new Date(detail.validUntil).toLocaleDateString(locale, { timeZone: 'UTC' })}</p>}
      {detail.grantedScope && <p><strong>{vi ? 'Phạm vi đã cấp' : 'Granted scope'}:</strong> {detail.grantedScope}</p>}
      {admin && detail.state === 'ReadyForApproval' && !detail.issuanceReady && <p role="status">{l3Error('L3_ISSUANCE_NOT_READY', vi)}</p>}
      {detail.legalIdentity && <p><strong>{vi ? 'Chủ thể theo hồ sơ pháp lý đã duyệt' : 'Entity in the approved legal documents'}:</strong> {detail.legalIdentity.companyName} · {detail.legalIdentity.taxId} · {detail.legalIdentity.address}</p>}
      <fieldset disabled={busy}><legend>{vi ? 'Giao dịch và đối tác tham chiếu' : 'Trade and partner reference'}</legend>
        <label data-field-size="standard">{vi ? 'Nhóm hàng đề nghị *' : 'Requested category *'}<select value={draft.category} disabled={!allow('Save')} onChange={e => setDraft({ ...draft, category: e.target.value })}>{onboardingMessages[locale].choices.category.map(([code, label]) => <option key={code} value={code}>{label}</option>)}<option value="other">{vi ? 'Nông sản khác' : 'Other agricultural products'}</option></select></label>
        <label data-field-size="standard">{vi ? 'Loại giao dịch *' : 'Trade type *'}<select value={draft.tradeType} disabled={!allow('Save')} onChange={e => setDraft({ ...draft, tradeType: e.target.value, country: e.target.value === 'Domestic' ? 'VN' : draft.country })}><option value="Export">{vi ? 'Xuất khẩu' : 'Export'}</option><option value="Domestic">{vi ? 'Trong nước' : 'Domestic'}</option></select></label>
        <label data-field-size="standard">{vi ? 'Nguồn giao dịch *' : 'Trade source *'}<select value={draft.source} disabled={!allow('Save')} onChange={e => setDraft({ ...draft, source: e.target.value, orderId: null })}><option value="External">{vi ? 'Ngoài VYGO' : 'Outside VYGO'}</option><option value="VYGO">{vi ? 'Đơn hàng trên VYGO' : 'VYGO order'}</option></select></label>
        {draft.source === 'VYGO' && <div><label data-field-size="text">{vi ? 'Đơn VYGO đã hoàn tất *' : 'Completed VYGO order *'}<select value={draft.orderId ?? ''} disabled={!allow('Save')} onChange={e => { const order = orders?.items.find(o => o.id === e.target.value); setDraft({ ...draft, orderId: e.target.value || null, tradeReference: order?.number ?? draft.tradeReference }) }}><option value="">{vi ? 'Chọn đơn hàng' : 'Select an order'}</option>{draft.orderId && !orders?.items.some(o => o.id === draft.orderId) && <option value={draft.orderId}>{draft.tradeReference}</option>}{orders?.items.map(o => <option key={o.id} value={o.id}>{o.number} · {o.buyerName} · {o.destination}</option>)}</select></label>{orders && <nav className="l3-actions"><button type="button" disabled={orderPage <= 1 || busy} onClick={() => setOrderPage(p => p - 1)}>{vi ? 'Trước' : 'Previous'}</button><span>{orderPage} / {Math.max(1, Math.ceil(orders.totalCount / orders.pageSize))}</span><button type="button" disabled={orderPage * orders.pageSize >= orders.totalCount || busy} onClick={() => setOrderPage(p => p + 1)}>{vi ? 'Sau' : 'Next'}</button></nav>}</div>}
        {detail.orderEvidence && <aside><strong>{vi ? 'Đơn được đối chiếu khi nộp' : 'Order evidence at submission'}: {detail.orderEvidence.number}</strong><p>{detail.orderEvidence.buyerName} · {detail.orderEvidence.destination} · {detail.orderEvidence.items.join(', ')}</p><p>{vi ? 'Số lần giao đã xác nhận nhận hàng' : 'Confirmed goods receipts'}: {detail.orderEvidence.confirmedDeliveries}</p></aside>}
        {field('partnerCompany', vi ? 'Tên pháp nhân đối tác *' : 'Partner legal name *')}
        <label data-field-size="standard">{vi ? 'Quốc gia giao dịch *' : 'Trade country *'}<select value={draft.country} disabled={!allow('Save') || draft.tradeType === 'Domestic'} onChange={e => setDraft({ ...draft, country: e.target.value })}><option value="">{vi ? 'Chọn quốc gia' : 'Select country'}</option>{countries.map(country => <option key={country.code} value={country.code}>{country[locale]}</option>)}</select></label>
        {field('partnerWebsite', vi ? 'Website đối tác' : 'Partner website', 'text', 'url', 500)}
        {field('tradeReference', vi ? 'Số tham chiếu giao dịch *' : 'Trade reference *', 'code')}
        {field('tradeDate', vi ? 'Ngày giao dịch *' : 'Trade date *', 'short', 'date')}
        {field('scope', vi ? 'Ngành hàng / phạm vi đề nghị *' : 'Product / requested scope *', 'text', 'text', 1000)}
        {field('contactName', vi ? 'Người liên hệ đối tác *' : 'Partner contact name *')}
        {field('contactRole', vi ? 'Chức vụ / vai trò *' : 'Position / role *')}
        {field('contactEmail', vi ? 'Email công việc *' : 'Business email *', 'standard', 'email', 254)}
        {draft.tradeType === 'Domestic' ? <>
          <div><h4>{vi ? 'Hợp đồng / đơn mua hàng *' : 'Agreement / purchase order *'}</h4>{evidenceSelect('Agreement', draft.agreementId, id => setDraft({ ...draft, agreementId: id }), allow('Save'))}</div>
          <div><h4>{vi ? 'Bằng chứng giao nhận *' : 'Delivery evidence *'}</h4>{evidenceSelect('DeliveryProof', draft.deliveryProofId, id => setDraft({ ...draft, deliveryProofId: id }), allow('Save'))}</div>
        </> : <>
          <div><h4>Bill of Lading *</h4>{evidenceSelect('BillOfLading', draft.billOfLadingId, id => setDraft({ ...draft, billOfLadingId: id }), allow('Save'))}</div>
          <div><h4>C/O *</h4>{evidenceSelect('CertificateOfOrigin', draft.certificateOfOriginId, id => setDraft({ ...draft, certificateOfOriginId: id }), allow('Save'))}</div>
        </>}
        <p>{vi ? 'Cung cấp hai bằng chứng khác nội dung. Có thể che giá; giữ đủ chủ thể, số/ngày và thông tin giao dịch để đối chiếu. Đơn VYGO không tự động được cấp L3.' : 'Provide two distinct documents. Prices may be redacted; retain the entity, document number/date and trade details. VYGO orders do not automatically receive L3.'}</p>
        <label className="l3-check"><input type="checkbox" checked={draft.consent} disabled={!allow('Save')} onChange={e => setDraft({ ...draft, consent: e.target.checked })} />{vi ? 'Tôi có quyền cung cấp các bằng chứng và thông tin liên hệ này để VYGO thẩm định. *' : 'I am authorized to provide this evidence and contact information for VYGO’s review. *'}</label>
      </fieldset>
      <ul className="l3-files">{detail.evidence.map(file => <li key={file.id}><span>{file.name} · {file.scanState === 'Clean' ? (vi ? 'Đã quét sạch' : 'Scan passed') : file.scanState === 'Pending' ? (vi ? 'Chờ quét' : 'Pending scan') : (vi ? 'Không an toàn' : 'Unsafe')}</span><button type="button" disabled={busy || file.scanState !== 'Clean'} onClick={() => { void view(file) }}>{vi ? 'Xem tệp' : 'View file'}</button>{file.scanState === 'Pending' && (allow('Save') || allow('Review')) && <button disabled={busy} onClick={() => { void rescan(file) }}>{vi ? 'Quét lại' : 'Retry scan'}</button>}</li>)}</ul>
      {admin && (allow('Review') || detail.review) && <fieldset disabled={busy}><legend>{vi ? 'Xác minh trực tiếp đối tác — chỉ nội bộ' : 'Direct reference check — internal only'}</legend>
        <label data-field-size="standard">{vi ? 'Nhóm hàng đã xác minh *' : 'Verified category *'}<select value={review.verifiedCategory} disabled={!allow('Review')} onChange={e => setReview({ ...review, verifiedCategory: e.target.value })}>{onboardingMessages[locale].choices.category.map(([code, label]) => <option key={code} value={code}>{label}</option>)}<option value="other">{vi ? 'Nông sản khác' : 'Other agricultural products'}</option></select></label>
        <label data-field-size="standard">{vi ? 'Quốc gia đã xác minh *' : 'Verified country *'}<select value={review.verifiedCountry} disabled={!allow('Review')} onChange={e => setReview({ ...review, verifiedCountry: e.target.value })}><option value="">{vi ? 'Chọn quốc gia' : 'Select country'}</option>{countries.map(c => <option key={c.code} value={c.code}>{c[locale]}</option>)}</select></label>
        {reviewField('independentSource', vi ? 'Nguồn tìm thông tin liên hệ độc lập *' : 'Independent contact source *')}
        {reviewField('contactChannel', vi ? 'Kênh liên hệ đã xác minh *' : 'Verified contact channel *', 'text', 'text', 500)}
        {reviewField('confirmedBy', vi ? 'Người xác nhận và vai trò *' : 'Confirming person and role *', 'text', 'text', 200)}
        {reviewField('method', vi ? 'Phương thức xác minh *' : 'Verification method *', 'standard', 'text', 100)}
        {reviewField('checkedOn', vi ? 'Ngày xác minh *' : 'Verification date *', 'short', 'date')}
        {reviewField('verifiedScope', vi ? 'Phạm vi đã xác minh (được công khai) *' : 'Verified scope (public) *')}
        <label data-field-size="text">{vi ? 'Kết quả kiểm tra nội bộ *' : 'Internal findings *'}<textarea value={review.findings} maxLength={2000} disabled={!allow('Review')} onChange={e => setReview({ ...review, findings: e.target.value })} /></label>
        {evidenceSelect('ReferenceCheck', review.evidenceId, id => setReview({ ...review, evidenceId: id }), allow('Review'))}
        {(['identityChecked', 'tradeChecked', 'scopeChecked'] as const).map((name, i) => <label className="l3-check" key={name}><input type="checkbox" disabled={!allow('Review')} checked={review[name]} onChange={e => setReview({ ...review, [name]: e.target.checked })} />{(vi ? ['Đã đối chiếu danh tính / thẩm quyền người xác nhận', 'Đã đối chiếu giao dịch với chứng từ', 'Đã xác minh phạm vi và nguồn tham chiếu độc lập'] : ['Identity and authority checked', 'Trade checked against documents', 'Scope and independent reference checked'])[i]}</label>)}
      </fieldset>}
      {admin && ['Approve', 'Reject', 'RequestChanges', 'Revoke'].some(allow) && <fieldset disabled={busy}><legend>{vi ? 'Quyết định' : 'Decision'}</legend><label data-field-size="text">{vi ? 'Lý do / yêu cầu bổ sung (tối thiểu 10 ký tự)' : 'Reason / requested changes (at least 10 characters)'}<textarea maxLength={2000} value={reason} onChange={e => setReason(e.target.value)} /></label>{allow('Approve') && <label data-field-size="short">{vi ? 'Ngày hết hạn L3 (UTC)' : 'L3 expiry date (UTC)'}<input type="date" max={detail.maximumValidUntil ?? undefined} value={until} onChange={e => setUntil(e.target.value)} /></label>}</fieldset>}
      {unsaved && <p role="status">{vi ? 'Có nội dung chưa lưu.' : 'There are unsaved entries.'}</p>}
      <div className="l3-actions">{detail.allowedActions.filter(action => action !== 'Claim').map(action => <button type="button" key={action} disabled={busy || (admin && !mfa?.recent) || (action === 'Submit' && !eligibility?.policyApproved)} onClick={() => { void act(action) }}>{({ Save: vi ? 'Lưu nháp' : 'Save draft', Submit: vi ? 'Gửi thẩm định' : 'Submit for review', Revise: vi ? 'Tạo bản bổ sung / gia hạn' : 'Create revision / renewal', Withdraw: vi ? 'Rút hồ sơ' : 'Withdraw', Review: vi ? 'Hoàn tất thẩm định, chuyển phê duyệt' : 'Complete review, request approval', Approve: vi ? 'Phê duyệt L3' : 'Approve L3', RequestChanges: vi ? 'Yêu cầu bổ sung' : 'Request changes', Reject: vi ? 'Từ chối' : 'Reject', Revoke: vi ? 'Thu hồi L3' : 'Revoke L3' } as Record<string, string>)[action] ?? action}</button>)}</div>
      <h4>{vi ? 'Lịch sử hồ sơ' : 'Application history'}</h4><ol className="l3-history">{detail.events.map((event, i) => <li key={`${event.createdAt}-${i}`}>{new Date(event.createdAt).toLocaleString(locale)} · {eventText(event.action)}{event.details && <p>{event.details}</p>}</li>)}</ol>
    </article>}
    {preview && <DocumentPreview url={preview.url} name={preview.file.name} type={preview.file.type} onClose={() => setPreview(null)} />}
  </section>
}
