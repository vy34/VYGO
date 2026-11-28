import VerificationApprovalStamp from './VerificationApprovalStamp'
import L3ReviewPanel from './L3ReviewPanel'
import { suggestedReview, firstReviewIssue, reviewFindings } from '../model/l3Review'
import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import ConfirmDialog from '../../../shared/components/dialogs/ConfirmDialog'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import { ApiError } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'
import { useAuth } from '../../auth/providers/AuthProvider'
import DocumentPreview from './DocumentPreview'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import L3MfaPanel from './L3MfaPanel'
import { l3Api, l3Error, l3States } from '../api/l3Api'
import type { L3Detail, L3Draft, L3Eligibility, L3Evidence, L3MfaStatus, L3Page, L3Review, L3Row } from '../api/l3Api'
import '../styles/l3-workspace.css'
import { countries } from '../../../shared/data/countries'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import type { L3OrderPage } from '../api/l3Api'
import { normalizeTableSearch } from '../../../shared/components/tables/tableSearch'

const emptyReview: L3Review = {
  verifiedCategory: '',
  verifiedCountry: '',
  verifiedScope: '',
  independentSource: '',
  contactChannel: '',
  confirmedBy: '',
  method: '',
  findings: '',
  checkedOn: null,
  evidenceId: null,
  identityChecked: false,
  tradeChecked: false,
  scopeChecked: false,
}

export type IntegratedL3Workspace = {
  items: L3Row[]
  selectedId: string
  loading: boolean
  busy: boolean
  select: (id: string) => Promise<boolean>
  canLeave: () => boolean
  leave: () => boolean
  refresh: () => void
  toolbar: ReactNode
  notices: ReactNode
  detail: ReactNode
  pagination: ReactNode
}

export default function L3Workspace({
  admin = false,
  renderIntegrated,
}: {
  admin?: boolean
  renderIntegrated?: (workspace: IntegratedL3Workspace) => ReactNode
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const { user } = useAuth()
  const expiryDateId = useId()
  const [orders, setOrders] = useState<L3OrderPage | null>(null)
  const [orderPage, setOrderPage] = useState(1)
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [orderLoadAttempt, setOrderLoadAttempt] = useState(0)
  const [list, setList] = useState<L3Page | null>(null)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [eligibility, setEligibility] = useState<L3Eligibility | null>(null)
  const [observedAt, setObservedAt] = useState(() => Date.now())
  const [detail, setDetail] = useState<L3Detail | null>(null)
  const [draft, setDraft] = useState<L3Draft | null>(null)
  const [review, setReview] = useState<L3Review>(emptyReview)
  const [reason, setReason] = useState('')
  const [until, setUntil] = useState('')
  const [reviewIssueField, setReviewIssueField] = useState<string | null>(null)
  const [mfa, setMfa] = useState<L3MfaStatus | null>(null)
  const mfaStatus = useCallback((value: L3MfaStatus) => setMfa(value), [])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [preview, setPreview] = useState<{ url: string; file: L3Evidence } | null>(null)
  const [pendingAction, setPendingAction] = useState<{ action: string; row?: L3Row } | null>(null)
  const [approvalPreview, setApprovalPreview] = useState(false)
  const canPreviewApproval =
    import.meta.env.DEV &&
    ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) &&
    admin &&
    mfa?.approver &&
    detail?.state === 'ReadyForApproval' &&
    detail.issuanceReady === false
  const confirmationLabels: Record<string, string> = {
    Approve: vi ? 'Phê duyệt L3' : 'Approve L3',
    PreviewApproval: vi ? 'Phê duyệt L3 (thử)' : 'Approve L3 (test)',
    Reject: vi ? 'Từ chối hồ sơ' : 'Reject application',
    Revoke: vi ? 'Thu hồi L3' : 'Revoke L3',
    Withdraw: vi ? 'Rút hồ sơ' : 'Withdraw application',
    RequestChanges: vi ? 'Yêu cầu bổ sung' : 'Request changes',
  }
  const keys = useRef(new Map<string, string>())
  useEffect(() => {
    if (admin && detail?.id)
      document.getElementById('l3-application-detail')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [admin, detail?.id])
  const dirty = detail?.state === 'Draft' && draft !== null && JSON.stringify(draft) !== JSON.stringify(detail.draft)
  const reviewDirty =
    admin && detail?.state === 'UnderReview' && JSON.stringify(review) !== JSON.stringify(suggestedReview(detail, vi))
  const unsaved = dirty || reviewDirty
  const stateText = (state: string) => l3States[state]?.[vi ? 0 : 1] ?? state
  const expiryLabel = vi ? 'Ngày hết hạn' : 'Expiry date'
  const previewStateText = vi ? 'Đã cấp L3 (mô phỏng)' : 'L3 granted (simulation)'
  const scanText = (state: string) =>
    state === 'Clean'
      ? vi
        ? 'Đã quét sạch'
        : 'Scan passed'
      : state === 'Skipped'
        ? vi
          ? 'Chưa quét'
          : 'Not scanned'
        : state === 'Pending'
          ? vi
            ? 'Chờ quét'
            : 'Pending scan'
          : vi
            ? 'Không an toàn'
            : 'Unsafe'
  const visibleRows =
    list?.items
      .map((row) =>
        approvalPreview && row.id === detail?.id
          ? { ...row, state: 'Approved', simulated: true }
          : { ...row, simulated: false },
      )
      .filter(
        (row) =>
          (statusFilter === 'all' || row.state === statusFilter) &&
          normalizeTableSearch(row.companyName).includes(normalizeTableSearch(search)),
      ) ?? []
  const codeError = (e: unknown) => l3Error(e instanceof ApiError ? e.code : '', vi)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    void Promise.all([
      l3Api.list(page, controller.signal),
      admin ? Promise.resolve(null) : l3Api.eligibility(controller.signal),
    ])
      .then(([rows, condition]) => {
        setList(rows)
        setEligibility(condition)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(codeError(e))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
    // Locale is included so errors follow the selected language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, attempt, admin, locale, user?.id])
  useEffect(() => {
    setOrderPage(1)
    setOrders(null)
  }, [draft?.source, user?.id])
  useEffect(() => {
    if (admin || draft?.source !== 'VYGO') return
    const controller = new AbortController()
    setOrdersLoading(true)
    void l3Api
      .orders(orderPage, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setOrders((current) =>
          result.page === 1 || !current
            ? result
            : {
                ...result,
                items: [...new Map([...current.items, ...result.items].map((order) => [order.id, order])).values()],
              },
        )
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(codeError(e))
      })
      .finally(() => {
        if (!controller.signal.aborted) setOrdersLoading(false)
      })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin, draft?.source, orderPage, orderLoadAttempt, user?.id, attempt, locale])
  useEffect(() => {
    if (!unsaved) return
    const listener = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    const click = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('a[href], [data-l3-navigation] button')) return
      if (
        !window.confirm(
          vi ? 'Bạn có nội dung chưa lưu. Rời màn hình này?' : 'You have unsaved entries. Leave this screen?',
        )
      ) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', listener)
    document.addEventListener('click', click, true)
    return () => {
      window.removeEventListener('beforeunload', listener)
      document.removeEventListener('click', click, true)
    }
  }, [unsaved, vi])
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url)
    },
    [preview],
  )
  const canLeave = () =>
    !unsaved ||
    window.confirm(
      vi
        ? 'Bạn có nội dung chưa lưu. Bỏ nội dung này để mở hồ sơ khác?'
        : 'You have unsaved entries. Discard them to open another application?',
    )
  const reviewIssue = admin && detail ? firstReviewIssue(review, detail, vi) : undefined
  function accept(value: L3Detail) {
    setObservedAt(Date.now())
    setDetail(value)
    setDraft({
      ...value.draft,
      category: value.draft.category ?? '',
      tradeType: value.draft.tradeType ?? 'Export',
      source: value.draft.source ?? 'External',
      orderId: value.draft.orderId ?? null,
      agreementId: value.draft.agreementId ?? null,
      deliveryProofId: value.draft.deliveryProofId ?? null,
    })
    setReview(suggestedReview(value, vi))
    setReviewIssueField(null)
    setApprovalPreview(false)
    setReason('')
    setUntil(value.maximumValidUntil ?? '')
  }
  function keyFor(value: unknown) {
    const fingerprint = JSON.stringify(value)
    let key = keys.current.get(fingerprint)
    if (!key) {
      key = randomUuid()
      keys.current.set(fingerprint, key)
    }
    return key
  }
  async function act(action: string, row?: L3Row, confirmed = false) {
    if (busy) return
    if (action === 'PreviewApproval') {
      if (!canPreviewApproval || !mfa?.recent || !detail) return
      setError('')
      setSuccess('')
      if (
        !until ||
        until < new Date().toISOString().slice(0, 10) ||
        (detail.maximumValidUntil && until > detail.maximumValidUntil)
      ) {
        setError(l3Error('L3_VALIDITY_INVALID', vi))
        return
      }
      if (!confirmed) {
        setPendingAction({ action })
        return
      }
      setApprovalPreview(true)
      setSuccess(previewStateText)
      return
    }
    if ((action === 'Create' || row) && !canLeave()) return
    if (action === 'Review' && detail) {
      const issue = firstReviewIssue(review, detail, vi)
      if (issue) {
        setReviewIssueField(issue.field)
        const field = document.querySelector<HTMLElement>(`#l3-application-detail [data-review-field="${issue.field}"]`)
        const control = field?.querySelector<HTMLElement>('input, select, textarea') ?? field
        control?.focus({ preventScroll: true })
        field?.scrollIntoView({ block: 'center' })
        return
      }
      setReviewIssueField(null)
    }
    if (
      ['Reject', 'RequestChanges'].includes(action) &&
      detail?.state === 'UnderReview' &&
      (reason || review.discrepancyNotes || '').trim().length < 10
    ) {
      const notes = document.querySelector<HTMLElement>('.l3-review-notes')
      if (notes) {
        notes.querySelector('textarea')?.focus()
        notes.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
      setError(
        vi
          ? 'Nhập nội dung cần bổ sung hoặc lý do từ chối (tối thiểu 10 ký tự).'
          : 'Enter the requested changes or rejection reason (at least 10 characters).',
      )
      return
    }
    if (['Approve', 'Reject', 'Revoke', 'Withdraw', 'RequestChanges'].includes(action) && !confirmed) {
      setPendingAction({ action, row })
      return
    }
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      let current = detail
      if (action === 'Submit' && current && dirty) {
        const save = { expectedVersion: current.version, draft }
        current = await l3Api.act(current.id, 'Save', {
          ...save,
          requestKey: keyFor({ id: current.id, action: 'Save', ...save }),
        })
        accept(current)
      }
      const id = row?.id ?? (action === 'Create' ? null : (current?.id ?? null))
      const payload = {
        expectedVersion: row?.version ?? (action === 'Create' ? '' : (current?.version ?? '')),
        draft: action === 'Save' ? draft : undefined,
        review:
          ['SaveReview', 'Review', 'RequestChanges', 'Reject'].includes(action) && current?.state === 'UnderReview'
            ? review
            : undefined,
        reason: ['Approve', 'Reject', 'Revoke', 'RequestChanges'].includes(action)
          ? reason ||
            (action === 'Approve'
              ? vi
                ? 'Phê duyệt theo kết quả đối chiếu giao dịch và bằng chứng xác nhận đã lưu.'
                : 'Approved based on the recorded trade assessment and confirmation evidence.'
              : (review.discrepancyNotes ?? ''))
          : '',
        validUntil: action === 'Approve' ? until || null : null,
      }
      const result = await l3Api.act(id, action, { ...payload, requestKey: keyFor({ id, action, ...payload }) })
      accept(result)
      setAttempt((v) => v + 1)
      setSuccess(vi ? 'Đã lưu thao tác trên hồ sơ.' : 'Application updated.')
    } catch (e) {
      setError(codeError(e))
    } finally {
      setBusy(false)
    }
  }
  async function open(id: string) {
    if (busy || !canLeave()) return false
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      accept(await l3Api.detail(id))
      return true
    } catch (e) {
      setError(codeError(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  async function upload(event: ChangeEvent<HTMLInputElement>, kind: string) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !detail) return
    if (file.size > 15 * 1024 * 1024) {
      setError(l3Error('L3_FILE_INVALID', vi))
      return
    }
    setBusy(true)
    setError('')
    try {
      const evidence = await l3Api.upload(detail.id, kind, file)
      setDetail((current) => (current ? { ...current, evidence: [...current.evidence, evidence] } : current))
      if (kind === 'ReferenceCheck') setReview((current) => ({ ...current, evidenceId: evidence.id }))
      else
        setDraft((current) =>
          current
            ? {
                ...current,
                [(
                  {
                    BillOfLading: 'billOfLadingId',
                    CertificateOfOrigin: 'certificateOfOriginId',
                    Agreement: 'agreementId',
                    DeliveryProof: 'deliveryProofId',
                  } as const
                )[kind as 'BillOfLading' | 'CertificateOfOrigin' | 'Agreement' | 'DeliveryProof']]: evidence.id,
              }
            : current,
        )
    } catch (e) {
      setError(codeError(e))
    } finally {
      setBusy(false)
    }
  }
  async function view(file: L3Evidence) {
    setBusy(true)
    setError('')
    try {
      setPreview({ url: URL.createObjectURL(await l3Api.file(file.id)), file })
    } catch (e) {
      setError(codeError(e))
    } finally {
      setBusy(false)
    }
  }
  async function rescan(file: L3Evidence) {
    setBusy(true)
    setError('')
    try {
      const updated = await l3Api.rescan(file.id)
      setDetail((current) =>
        current ? { ...current, evidence: current.evidence.map((f) => (f.id === updated.id ? updated : f)) } : current,
      )
    } catch (e) {
      setError(codeError(e))
    } finally {
      setBusy(false)
    }
  }
  const allow = (action: string) => detail?.allowedActions.includes(action) ?? false
  const fieldLabel = (label: string) => (
    <span className="l3-field-label">
      {label.endsWith(' *') ? label.slice(0, -2) + String.fromCharCode(160) + '*' : label}
    </span>
  )
  const field = (name: keyof L3Draft, label: string, size = 'text', type = 'text', maxLength = 200) =>
    draft && (
      <label data-field-size={size}>
        {fieldLabel(label)}
        <input
          type={type}
          maxLength={maxLength}
          value={typeof draft[name] === 'string' ? (draft[name] as string) : ''}
          disabled={busy || !allow('Save')}
          onChange={(e) => setDraft({ ...draft, [name]: e.target.value || (type === 'date' ? null : '') })}
        />
      </label>
    )

  function evidenceSelect(
    kind: string,
    value: string | null,
    update: (id: string | null) => void,
    editable: boolean,
    preview?: ReactNode,
  ) {
    const select = (
      <select
        aria-label={kind === 'ReferenceCheck' ? (vi ? 'Bằng chứng xác nhận' : 'Confirmation evidence') : kind}
        data-field-size="standard"
        value={value ?? ''}
        disabled={busy || !editable}
        onChange={(e) => update(e.target.value || null)}
      >
        <option value="">{vi ? 'Chọn bằng chứng' : 'Select evidence'}</option>
        {detail?.evidence
          .filter((f) => f.kind === kind)
          .map((f) => (
            <option key={f.id} value={f.id}>
              {f.name} · {scanText(f.scanState)}
            </option>
          ))}
      </select>
    )
    return (
      <div className="l3-evidence-field">
        <div className="l3-evidence-select">
          {preview ? (
            <div className="l3-review-evidence-choice">
              {select}
              {preview}
            </div>
          ) : (
            select
          )}
          {editable && (
            <label className="l3-upload">
              <OverviewIcon name="up" size={16} />
              <span>{vi ? 'Tải tệp mới' : 'Upload file'}</span>
              <input
                type="file"
                aria-label={`${vi ? 'Tải tệp mới' : 'Upload file'}: ${kind}`}
                accept="application/pdf,image/png,image/jpeg"
                disabled={busy}
                onChange={(e) => {
                  void upload(e, kind)
                }}
              />
            </label>
          )}
        </div>
        {editable && <small className="l3-upload-hint">PDF / PNG / JPEG · {vi ? 'Tối đa 15 MB' : 'Up to 15 MB'}</small>}
      </div>
    )
  }
  const actionControls = approvalPreview ? (
    <footer className="l3-detail-footer">
      <div className="l3-actions l3-detail-actions">
        <button
          type="button"
          onClick={() => {
            setApprovalPreview(false)
            setSuccess('')
          }}
        >
          {vi ? 'Kết thúc mô phỏng' : 'End simulation'}
        </button>
      </div>
    </footer>
  ) : (
    detail &&
    (unsaved || canPreviewApproval || detail.allowedActions.some((action) => action !== 'Claim')) && (
      <footer className="l3-detail-footer">
        {unsaved && (
          <p className="l3-unsaved-note" role="status">
            <OverviewIcon name="info" size={15} />
            {vi ? 'Có nội dung chưa lưu.' : 'There are unsaved entries.'}
          </p>
        )}
        <div className="l3-actions l3-detail-actions">
          {canPreviewApproval && (
            <button
              type="button"
              data-action="PreviewApproval"
              disabled={busy || !mfa?.recent}
              onClick={() => {
                void act('PreviewApproval')
              }}
            >
              {confirmationLabels.PreviewApproval}
            </button>
          )}
          {detail.allowedActions
            .filter((action) => action !== 'Claim')
            .map((action) => (
              <button
                type="button"
                key={action}
                data-action={action}
                disabled={busy || (admin && !mfa?.recent) || (action === 'Submit' && !eligibility?.policyApproved)}
                onClick={() => {
                  void act(action)
                }}
              >
                {action === 'Save' && <OverviewIcon name="edit" size={15} />}
                {action === 'Submit' && <OverviewIcon name="send" size={15} />}
                {(
                  {
                    SaveReview: vi ? 'Lưu tiến độ' : 'Save progress',
                    Save: vi ? 'Lưu nháp' : 'Save draft',
                    Submit: vi ? 'Gửi thẩm định' : 'Submit for review',
                    Revise: vi ? 'Tạo bản bổ sung / gia hạn' : 'Create revision / renewal',
                    Withdraw: vi ? 'Rút hồ sơ' : 'Withdraw',
                    Review: vi ? 'Chuyển phê duyệt' : 'Request approval',
                    Approve: vi ? 'Phê duyệt L3' : 'Approve L3',
                    RequestChanges: vi ? 'Yêu cầu bổ sung' : 'Request changes',
                    Reject: vi ? 'Từ chối' : 'Reject',
                    Revoke: vi ? 'Thu hồi L3' : 'Revoke L3',
                  } as Record<string, string>
                )[action] ?? action}
              </button>
            ))}
        </div>
      </footer>
    )
  )
  const canEnterApprovalExpiry = allow('Approve') || canPreviewApproval
  const decisionFields = detail &&
    admin &&
    !allow('Review') &&
    (canEnterApprovalExpiry || ['Reject', 'RequestChanges', 'Revoke'].some(allow)) && (
      <fieldset disabled={busy}>
        <legend>{vi ? 'Quyết định' : 'Decision'}</legend>
        <label data-field-size="text">
          {fieldLabel(
            vi ? 'Lý do / yêu cầu bổ sung (tối thiểu 10 ký tự)' : 'Reason / requested changes (at least 10 characters)',
          )}
          <textarea
            maxLength={2000}
            value={reason || review.discrepancyNotes || ''}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {canEnterApprovalExpiry && (
          <label data-field-size="short" htmlFor={expiryDateId}>
            {fieldLabel(vi ? 'Ngày hết hạn L3 (UTC)' : 'L3 expiry date (UTC)')}
            <LocalizedDateInput
              id={expiryDateId}
              dayFirst
              max={detail.maximumValidUntil ?? undefined}
              value={until}
              onChange={setUntil}
            />
          </label>
        )}
      </fieldset>
    )
  const updatedAt = detail?.updatedAt && Number.isFinite(Date.parse(detail.updatedAt)) ? detail.updatedAt : undefined
  const detailContent = (
    <>
      {pendingAction && (
        <ConfirmDialog
          title={confirmationLabels[pendingAction.action]}
          message={
            pendingAction.action === 'PreviewApproval'
              ? vi
                ? 'Xác nhận thử thao tác phê duyệt L3 trên giao diện. Kết quả thử chỉ hiển thị trong phiên này.'
                : 'Confirm the L3 approval test. The test result is shown only in this session.'
              : vi
                ? `Bạn có chắc muốn thực hiện thao tác này trên hồ sơ của ${detail?.companyName ?? ''}?`
                : `Confirm “${confirmationLabels[pendingAction.action]}” for ${detail?.companyName ?? 'this application'}?`
          }
          confirmLabel={confirmationLabels[pendingAction.action]}
          cancelLabel={vi ? 'Quay lại' : 'Back'}
          onCancel={() => setPendingAction(null)}
          onConfirm={() => {
            setPendingAction(null)
            void act(pendingAction.action, pendingAction.row, true)
          }}
        />
      )}
      {detail && draft && (
        <article
          id="l3-application-detail"
          className={`l3-detail verification-detail${admin ? ' l3-admin-detail' : ''}`}
          aria-label={vi ? 'Chi tiết hồ sơ L3' : 'L3 application details'}
        >
          <header
            className={`verification-detail-heading${detail.state === 'Approved' ? ' verification-detail-heading--approved' : ''}`}
          >
            <div>
              <p className="verification-case-id">
                {vi ? 'Hồ sơ' : 'Case'} #{detail.id.slice(0, 8).toUpperCase()}
                <span className="verification-requested-level">{vi ? 'Đề nghị cấp L3' : 'Requested L3'}</span>
              </p>
              <h3>{vi ? 'Xác minh giao dịch' : 'Trade verification'}</h3>
              {updatedAt && (
                <p className="verification-submitted-at">
                  {vi ? 'Cập nhật ' : 'Updated '}
                  <time dateTime={updatedAt}>{new Date(updatedAt).toLocaleString(locale)}</time>
                </p>
              )}
              <div
                className={`verification-case-state is-${approvalPreview ? 'approved' : detail.state.toLowerCase()}`}
              >
                <strong>{approvalPreview ? previewStateText : stateText(detail.state)}</strong>
              </div>
              {detail.state === 'Approved' && <VerificationApprovalStamp level={3} vi={vi} />}
            </div>
          </header>
          {!admin && (
            <section className="verification-detail-section verification-business-section">
              <h4 className="verification-section-title">
                <span className="verification-section-number" aria-hidden="true">
                  01
                </span>
                {vi ? 'Thông tin doanh nghiệp' : 'Business details'}
                <OverviewIcon name="briefcase" size={20} />
              </h4>
              <dl className="verification-facts">
                <div data-field-size="text">
                  <dt>{vi ? 'Doanh nghiệp' : 'Business'}</dt>
                  <dd>{detail.legalIdentity?.companyName || detail.companyName}</dd>
                </div>
                {detail.legalIdentity && (
                  <>
                    <div data-field-size="code">
                      <dt>{vi ? 'Mã số thuế' : 'Tax ID'}</dt>
                      <dd>{detail.legalIdentity.taxId}</dd>
                    </div>
                    <div data-field-size="text">
                      <dt>{vi ? 'Địa chỉ' : 'Address'}</dt>
                      <dd>{detail.legalIdentity.address}</dd>
                    </div>
                  </>
                )}
                {detail.validUntil && (
                  <div data-field-size="short">
                    <dt>{vi ? 'Hiệu lực đến' : 'Valid until'}</dt>
                    <dd>{new Date(detail.validUntil).toLocaleDateString(locale, { timeZone: 'UTC' })}</dd>
                  </div>
                )}
                {detail.grantedScope && (
                  <div data-field-size="text">
                    <dt>{vi ? 'Phạm vi đã cấp' : 'Granted scope'}</dt>
                    <dd>{detail.grantedScope}</dd>
                  </div>
                )}
              </dl>
            </section>
          )}
          {!admin &&
            detail.state === 'Approved' &&
            detail.validUntil &&
            Date.parse(detail.validUntil) > observedAt &&
            Date.parse(detail.validUntil) - observedAt <= 60 * 86400000 && (
              <p className="l3-submission-status" role="status">
                {vi
                  ? 'Phạm vi này sắp hết hiệu lực. Tạo bản gia hạn và cung cấp bằng chứng giao dịch cập nhật; các phạm vi khác giữ thời hạn riêng.'
                  : 'This scope expires soon. Create a renewal with updated trade evidence; other scopes retain their own expiry dates.'}
              </p>
            )}
          {!admin && (
            <>
              <fieldset
                className="verification-detail-section l3-document-section"
                disabled={busy}
                aria-labelledby="l3-section-02"
              >
                <h4 id="l3-section-02" className="verification-section-title">
                  <span className="verification-section-number" aria-hidden="true">
                    02
                  </span>
                  {vi ? 'Thông tin giao dịch' : 'Trade details'}
                  <OverviewIcon name="handshake" size={20} />
                </h4>
                <label data-field-size="standard">
                  {fieldLabel(vi ? 'Nhóm hàng đề nghị *' : 'Requested category *')}
                  <select
                    value={draft.category}
                    disabled={!allow('Save')}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                  >
                    {onboardingMessages[locale].choices.category.map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                    <option value="other">{vi ? 'Nông sản khác' : 'Other agricultural products'}</option>
                  </select>
                </label>
                <label data-field-size="standard">
                  {fieldLabel(vi ? 'Loại giao dịch *' : 'Trade type *')}
                  <select
                    value={draft.tradeType}
                    disabled={!allow('Save')}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        tradeType: e.target.value,
                        country: e.target.value === 'Domestic' ? 'VN' : draft.country,
                      })
                    }
                  >
                    <option value="Export">{vi ? 'Xuất khẩu' : 'Export'}</option>
                    <option value="Domestic">{vi ? 'Trong nước' : 'Domestic'}</option>
                  </select>
                </label>
                <label data-field-size="standard">
                  {fieldLabel(vi ? 'Nguồn giao dịch *' : 'Trade source *')}
                  <select
                    value={draft.source}
                    disabled={!allow('Save')}
                    onChange={(e) => setDraft({ ...draft, source: e.target.value, orderId: null, tradeDate: null })}
                  >
                    <option value="External">{vi ? 'Ngoài VYGO' : 'Outside VYGO'}</option>
                    <option value="VYGO">{vi ? 'Đơn hàng trên VYGO' : 'VYGO order'}</option>
                  </select>
                </label>
                {draft.source === 'VYGO' && (
                  <div>
                    <label data-field-size="text">
                      {fieldLabel(vi ? 'Đơn VYGO đã hoàn tất *' : 'Completed VYGO order *')}
                      <select
                        value={draft.orderId ?? ''}
                        disabled={!allow('Save')}
                        onChange={(e) => {
                          const order = orders?.items.find((o) => o.id === e.target.value)
                          setDraft({
                            ...draft,
                            orderId: e.target.value || null,
                            tradeReference: order?.number ?? draft.tradeReference,
                            tradeDate: order ? new Date(order.completedAt).toISOString().slice(0, 10) : null,
                          })
                        }}
                      >
                        <option value="">{vi ? 'Chọn đơn hàng' : 'Select an order'}</option>
                        {draft.orderId && !orders?.items.some((o) => o.id === draft.orderId) && (
                          <option value={draft.orderId}>{draft.tradeReference}</option>
                        )}
                        {orders?.items.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.number} · {o.buyerName} · {o.destination}
                          </option>
                        ))}
                      </select>
                    </label>
                    {orders && orders.page * orders.pageSize < orders.totalCount && (
                      <div className="l3-actions">
                        <button
                          type="button"
                          disabled={ordersLoading || busy}
                          onClick={() => {
                            setOrderPage(orders.page + 1)
                            setOrderLoadAttempt((value) => value + 1)
                          }}
                        >
                          {ordersLoading
                            ? vi
                              ? 'Đang tải…'
                              : 'Loading…'
                            : vi
                              ? 'Xem thêm đơn hàng'
                              : 'Load more orders'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {detail.orderEvidence && (
                  <aside
                    className="l3-order-summary"
                    aria-label={vi ? 'Đơn được đối chiếu khi nộp' : 'Order evidence at submission'}
                  >
                    <div className="l3-order-summary-heading">
                      <span>{vi ? 'Đơn đối chiếu khi nộp' : 'Order at submission'}</span>
                      <strong>{detail.orderEvidence.number}</strong>
                    </div>
                    <dl>
                      <div>
                        <dt>{vi ? 'Người mua' : 'Buyer'}</dt>
                        <dd>{detail.orderEvidence.buyerName}</dd>
                      </div>
                      <div>
                        <dt>{vi ? 'Nơi giao hàng' : 'Delivery destination'}</dt>
                        <dd>{detail.orderEvidence.destination}</dd>
                      </div>
                      <div>
                        <dt>{vi ? 'Mặt hàng' : 'Products'}</dt>
                        <dd>{detail.orderEvidence.items.join(', ')}</dd>
                      </div>
                      <div>
                        <dt>{vi ? 'Lần nhận hàng đã xác nhận' : 'Confirmed goods receipts'}</dt>
                        <dd>{detail.orderEvidence.confirmedDeliveries}</dd>
                      </div>
                    </dl>
                  </aside>
                )}
                <label data-field-size="standard">
                  {fieldLabel(vi ? 'Quốc gia giao dịch *' : 'Trade country *')}
                  <select
                    value={draft.country}
                    disabled={!allow('Save') || draft.tradeType === 'Domestic'}
                    onChange={(e) => setDraft({ ...draft, country: e.target.value })}
                  >
                    <option value="">{vi ? 'Chọn quốc gia' : 'Select country'}</option>
                    {countries.map((country) => (
                      <option key={country.code} value={country.code}>
                        {country[locale]}
                      </option>
                    ))}
                  </select>
                </label>
                {field('tradeReference', vi ? 'Số tham chiếu giao dịch *' : 'Trade reference *', 'code')}
                {draft.source === 'VYGO' ? (
                  <label data-field-size="short">
                    {fieldLabel(vi ? 'Ngày hoàn tất đơn' : 'Order completion date')}
                    <input
                      id="l3-trade-date"
                      type="text"
                      readOnly
                      value={draft.tradeDate?.split('-').reverse().join('/') ?? ''}
                    />
                  </label>
                ) : (
                  field('tradeDate', vi ? 'Ngày giao dịch *' : 'Trade date *', 'short', 'date')
                )}
                {field(
                  'scope',
                  vi ? 'Ngành hàng / phạm vi đề nghị *' : 'Product / requested scope *',
                  'text',
                  'text',
                  1000,
                )}
              </fieldset>
              <fieldset
                className="verification-detail-section l3-document-section"
                disabled={busy}
                aria-labelledby="l3-section-03"
              >
                <h4 id="l3-section-03" className="verification-section-title">
                  <span className="verification-section-number" aria-hidden="true">
                    03
                  </span>
                  {vi ? 'Đối tác tham chiếu' : 'Partner reference'}
                  <OverviewIcon name="briefcase" size={20} />
                </h4>
                {field('partnerCompany', vi ? 'Tên pháp nhân đối tác *' : 'Partner legal name *')}
                {field('partnerWebsite', vi ? 'Website đối tác' : 'Partner website', 'text', 'url', 500)}
                {field('contactName', vi ? 'Người liên hệ đối tác *' : 'Partner contact name *')}
                {field('contactRole', vi ? 'Chức vụ / vai trò *' : 'Position / role *')}
                {field('contactEmail', vi ? 'Email công việc *' : 'Business email *', 'standard', 'email', 254)}
              </fieldset>
              <fieldset
                className="verification-detail-section l3-document-section"
                disabled={busy}
                aria-labelledby="l3-section-04"
              >
                <h4 id="l3-section-04" className="verification-section-title">
                  <span className="verification-section-number" aria-hidden="true">
                    04
                  </span>
                  {vi ? 'Chứng từ & tài liệu' : 'Evidence & documents'}
                  <OverviewIcon name="document" size={20} />
                </h4>
                {draft.tradeType === 'Domestic' ? (
                  <>
                    <div className="verification-attachment-row">
                      <span>{vi ? 'Hợp đồng / đơn mua hàng *' : 'Agreement / purchase order *'}</span>
                      <div>
                        {evidenceSelect(
                          'Agreement',
                          draft.agreementId,
                          (id) => setDraft({ ...draft, agreementId: id }),
                          allow('Save'),
                        )}
                      </div>
                    </div>
                    <div className="verification-attachment-row">
                      <span>{vi ? 'Bằng chứng giao nhận *' : 'Delivery evidence *'}</span>
                      <div>
                        {evidenceSelect(
                          'DeliveryProof',
                          draft.deliveryProofId,
                          (id) => setDraft({ ...draft, deliveryProofId: id }),
                          allow('Save'),
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="verification-attachment-row">
                      <span>Bill of Lading *</span>
                      <div>
                        {evidenceSelect(
                          'BillOfLading',
                          draft.billOfLadingId,
                          (id) => setDraft({ ...draft, billOfLadingId: id }),
                          allow('Save'),
                        )}
                      </div>
                    </div>
                    <div className="verification-attachment-row">
                      <span>C/O *</span>
                      <div>
                        {evidenceSelect(
                          'CertificateOfOrigin',
                          draft.certificateOfOriginId,
                          (id) => setDraft({ ...draft, certificateOfOriginId: id }),
                          allow('Save'),
                        )}
                      </div>
                    </div>
                  </>
                )}
                <p>
                  {vi
                    ? 'Cung cấp hai bằng chứng khác nội dung. Có thể che giá; giữ đủ chủ thể, số/ngày và thông tin giao dịch để đối chiếu. Đơn VYGO không tự động được cấp L3.'
                    : 'Provide two distinct documents. Prices may be redacted; retain the entity, document number/date and trade details. VYGO orders do not automatically receive L3.'}
                </p>
                <label className="l3-check">
                  <input
                    type="checkbox"
                    checked={draft.consent}
                    disabled={!allow('Save')}
                    onChange={(e) => setDraft({ ...draft, consent: e.target.checked })}
                  />
                  {vi
                    ? 'Tôi có quyền cung cấp các bằng chứng và thông tin liên hệ này để VYGO thẩm định. *'
                    : 'I am authorized to provide this evidence and contact information for VYGO’s review. *'}
                </label>
              </fieldset>
              <ul className="l3-files">
                {detail.evidence.map((file) => (
                  <li key={file.id}>
                    <span>
                      {file.name} · {scanText(file.scanState)}
                    </span>
                    <button
                      type="button"
                      disabled={busy || !['Clean', 'Skipped'].includes(file.scanState)}
                      onClick={() => {
                        void view(file)
                      }}
                    >
                      {vi ? 'Xem tệp' : 'View file'}
                    </button>
                    {file.scanState === 'Pending' && (allow('Save') || allow('Review')) && (
                      <button
                        disabled={busy}
                        onClick={() => {
                          void rescan(file)
                        }}
                      >
                        {vi ? 'Quét lại' : 'Retry scan'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          {admin && (
            <L3ReviewPanel
              detail={detail}
              review={review}
              vi={vi}
              editable={allow('Review')}
              busy={busy}
              actions={actionControls}
              decisionFields={!approvalPreview && decisionFields}
              approvalPreview={approvalPreview}
              ready={!reviewIssue}
              issue={reviewIssue?.field === reviewIssueField ? reviewIssue : undefined}
              onView={(file) => {
                void view(file)
              }}
              onChange={(value) => {
                const autoFindings = !review.findings || review.findings === reviewFindings(review)
                setReview({
                  ...value,
                  findings: autoFindings && value.findings === review.findings ? reviewFindings(value) : value.findings,
                })
              }}
              evidenceControl={(preview) =>
                evidenceSelect(
                  'ReferenceCheck',
                  review.evidenceId,
                  (id) => setReview({ ...review, evidenceId: id }),
                  allow('Review'),
                  preview,
                )
              }
            />
          )}

          {!admin && actionControls}
        </article>
      )}
      {preview && (
        <DocumentPreview
          url={preview.url}
          name={preview.file.name}
          type={preview.file.type}
          onClose={() => setPreview(null)}
        />
      )}
    </>
  )
  if (renderIntegrated && !admin)
    return renderIntegrated({
      items: list?.items ?? [],
      selectedId: detail?.id ?? '',
      loading,
      busy,
      select: open,
      canLeave,
      leave: () => {
        if (busy || !canLeave()) return false
        setDetail(null)
        setDraft(null)
        return true
      },
      refresh: () => {
        if (detail) void open(detail.id)
        setAttempt((value) => value + 1)
      },
      toolbar: (
        <div className="l3-workspace l3-integrated-actions">
          <div className="l3-guide-actions">
            <a
              href={`/guides/l3-verification-${vi ? 'vi' : 'en'}.pdf`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={vi ? 'Hướng dẫn L3 (PDF, mở trong tab mới)' : 'L3 guide (PDF, opens in a new tab)'}
            >
              {vi ? 'Hướng dẫn L3' : 'L3 guide'}
              <span aria-hidden="true">↗</span>
            </a>
          </div>
          <button
            type="button"
            className="l3-create-action"
            disabled={busy || !eligibility?.enabled}
            onClick={() => {
              void act('Create')
            }}
          >
            <OverviewIcon name="plus" size={17} />
            {vi ? 'Tạo hồ sơ L3' : 'New L3 application'}
          </button>
        </div>
      ),
      notices: (
        <div className="l3-workspace l3-integrated-notices">
          {loading && <p role="status">{vi ? 'Đang tải hồ sơ L3…' : 'Loading L3 applications…'}</p>}
          {error && <ToastNotice variant="error">{error}</ToastNotice>}
          {success && <ToastNotice variant="success">{success}</ToastNotice>}
        </div>
      ),
      detail: <div className="l3-workspace l3-integrated-detail">{detailContent}</div>,
      pagination:
        list && list.totalCount > list.pageSize ? (
          <nav className="l3-workspace l3-integrated-pages" aria-label={vi ? 'Trang hồ sơ L3' : 'L3 application pages'}>
            <span>
              {vi ? 'Hồ sơ L3' : 'L3 applications'} · {page} / {Math.ceil(list.totalCount / list.pageSize)}
            </span>
            <button
              type="button"
              disabled={page === 1 || busy || loading}
              onClick={() => {
                if (canLeave()) setPage((value) => value - 1)
              }}
            >
              {vi ? 'Trước' : 'Previous'}
            </button>
            <button
              type="button"
              disabled={page * list.pageSize >= list.totalCount || busy || loading}
              onClick={() => {
                if (canLeave()) setPage((value) => value + 1)
              }}
            >
              {vi ? 'Sau' : 'Next'}
            </button>
          </nav>
        ) : null,
    })
  return (
    <section className="l3-workspace" aria-labelledby="l3-title">
      <div className={`l3-dashboard${admin ? ' l3-dashboard--admin' : ''}`}>
        <div className="l3-main">
          <header className="l3-introduction">
            <div>
              <h2 id="l3-title">
                <OverviewIcon name="handshake" size={20} />
                {admin
                  ? vi
                    ? 'Thẩm định hồ sơ L3'
                    : 'L3 application reviews'
                  : vi
                    ? 'L3 · Xác minh giao dịch'
                    : 'L3 · Trade verification'}
                {list && <span className="l3-count">{list.totalCount}</span>}
              </h2>
            </div>
            <div className="l3-guide-actions">
              <a href={`/guides/l3-verification-${vi ? 'vi' : 'en'}.pdf`} target="_blank" rel="noopener noreferrer">
                <OverviewIcon name="document" size={17} />
                {vi ? 'Hướng dẫn (PDF)' : 'Guide (PDF)'}
              </a>
              <a
                href={`/guides/l3-verification-${vi ? 'vi' : 'en'}.pdf`}
                download
                aria-label={vi ? 'Tải hướng dẫn PDF' : 'Download PDF guide'}
                title={vi ? 'Tải hướng dẫn PDF' : 'Download PDF guide'}
              >
                <OverviewIcon name="down" size={17} />
              </a>
            </div>
            <div className="l3-actions">
              <button
                type="button"
                className="l3-refresh-action"
                title={vi ? 'Tải lại' : 'Refresh'}
                disabled={loading || busy}
                onClick={() => {
                  if (canLeave()) {
                    if (detail) void open(detail.id)
                    setAttempt((v) => v + 1)
                  }
                }}
              >
                <OverviewIcon name="refresh" size={17} />
                <span className="sr-only">{vi ? 'Tải lại' : 'Refresh'}</span>
              </button>
              {!admin && (
                <button
                  type="button"
                  className="l3-create-action"
                  disabled={busy || !eligibility?.enabled}
                  onClick={() => {
                    void act('Create')
                  }}
                >
                  <OverviewIcon name="plus" size={17} />
                  {vi ? 'Tạo hồ sơ L3' : 'New L3 application'}
                </button>
              )}
            </div>
          </header>
          {admin && <L3MfaPanel onStatus={mfaStatus} />}
          {eligibility && (!eligibility.enabled || eligibility.blockers.length > 0 || !eligibility.issuanceReady) && (
            <p className="l3-submission-status" role="status">
              <OverviewIcon name="info" size={18} />
              {!eligibility.enabled
                ? vi
                  ? 'L3 hiện chưa mở tiếp nhận hồ sơ.'
                  : 'L3 applications are currently closed.'
                : eligibility.blockers.includes('L3_VALID_L1_L2_REQUIRED')
                  ? vi
                    ? 'Hoàn tất xác minh L1/L2 còn hiệu lực trước khi gửi hồ sơ L3.'
                    : 'Complete valid L1/L2 verification before submitting L3.'
                  : eligibility.blockers.includes('L3_SELLER_PROFILE_REQUIRED') ||
                      eligibility.blockers.includes('L3_SELLER_SUSPENDED')
                    ? vi
                      ? 'Hồ sơ người bán chưa đủ điều kiện gửi L3. Kiểm tra trạng thái gian hàng của bạn.'
                      : 'Your seller profile is not eligible for L3 submission. Check your storefront status.'
                    : vi
                      ? 'L3 chưa sẵn sàng thẩm định. Bạn có thể chuẩn bị và lưu hồ sơ nháp.'
                      : 'L3 review is not yet available. You can prepare and save a draft.'}
            </p>
          )}
          {error && <ToastNotice variant="error">{error}</ToastNotice>}
          {success && <ToastNotice variant="success">{success}</ToastNotice>}

          {loading && <p role="status">{vi ? 'Đang tải hồ sơ…' : 'Loading applications…'}</p>}
          {list && !list.items.length && (
            <div className="l3-empty">
              <OverviewIcon name="document" size={28} />
              <div>
                <strong>{vi ? 'Chưa có hồ sơ L3.' : 'No L3 applications yet.'}</strong>
                <p>
                  {vi
                    ? 'Hồ sơ và tiến độ thẩm định sẽ hiển thị tại đây sau khi được tạo.'
                    : 'Your applications and review progress will appear here once created.'}
                </p>
              </div>
            </div>
          )}
          {list && list.items.length > 0 && (
            <div className="l3-records">
              <div className="l3-records-tools">
                <label className="l3-search">
                  <OverviewIcon name="search" size={18} />
                  <input
                    type="search"
                    maxLength={200}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    aria-label={vi ? 'Tìm theo tên doanh nghiệp' : 'Search by company name'}
                    placeholder={vi ? 'Tìm doanh nghiệp…' : 'Search companies…'}
                  />
                </label>
                <label className="l3-status-filter">
                  <OverviewIcon name="filter" size={17} />
                  <select
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                    aria-label={vi ? 'Lọc trạng thái hồ sơ' : 'Filter application status'}
                  >
                    <option value="all">{vi ? 'Tất cả trạng thái' : 'All statuses'}</option>
                    {Object.keys(l3States).map((state) => (
                      <option key={state} value={state}>
                        {stateText(state)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {list.totalCount > list.pageSize && (
                <p className="l3-page-filter-note">
                  {vi
                    ? 'Tìm kiếm và bộ lọc áp dụng cho trang hiện tại.'
                    : 'Search and filters apply to the current page.'}
                </p>
              )}
              <div className="l3-records-heading" aria-hidden="true">
                <span>{vi ? 'Doanh nghiệp / hồ sơ' : 'Company / application'}</span>
                <span>{vi ? 'Trạng thái' : 'Status'}</span>
                <span>{vi ? 'Cập nhật' : 'Updated'}</span>
                {admin && <span>{expiryLabel}</span>}
                <span />
              </div>
              <ul className="l3-list">
                {visibleRows.map((row) => (
                  <li key={row.id} className={detail?.id === row.id ? 'is-selected' : undefined}>
                    <div className="l3-record-identity">
                      <span className="l3-record-icon">
                        <OverviewIcon name="briefcase" size={20} />
                      </span>
                      <div>
                        <strong>{row.companyName}</strong>
                        <span>
                          {vi ? 'Phiên bản' : 'Revision'} {row.revision}
                        </span>
                      </div>
                    </div>
                    <span className="l3-record-state" data-state={row.state}>
                      {row.simulated ? previewStateText : stateText(row.state)}
                    </span>
                    <time className="l3-record-date" dateTime={row.updatedAt}>
                      {new Date(row.updatedAt).toLocaleDateString(locale, { timeZone: 'UTC' })}
                    </time>
                    {admin && (
                      <div className="l3-record-date l3-record-expiry">
                        {row.validUntil && (
                          <>
                            <span className="l3-record-expiry-label" aria-hidden="true">
                              {expiryLabel}{' '}
                            </span>
                            <span className="sr-only">{expiryLabel} </span>
                            <time dateTime={row.validUntil}>
                              {formatCalendarDate(row.validUntil.slice(0, 10), 'vi')}
                            </time>
                          </>
                        )}
                      </div>
                    )}
                    <div className="l3-actions">
                      {admin && row.state === 'Submitted' && mfa?.reviewer && (
                        <button
                          disabled={busy || !mfa.recent}
                          onClick={() => {
                            void act('Claim', row)
                          }}
                        >
                          {vi ? 'Nhận thẩm định' : 'Claim review'}
                        </button>
                      )}
                      <button
                        disabled={busy}
                        aria-expanded={detail?.id === row.id}
                        onClick={() => {
                          void open(row.id)
                        }}
                      >
                        {vi ? 'Xem hồ sơ' : 'Open application'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              {!visibleRows.length && (
                <div className="l3-filter-empty" role="status">
                  <OverviewIcon name="search" size={26} />
                  <strong>{vi ? 'Không tìm thấy hồ sơ phù hợp' : 'No matching applications'}</strong>
                  <p>{vi ? 'Thử tên doanh nghiệp hoặc trạng thái khác.' : 'Try a different company name or status.'}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('')
                      setStatusFilter('all')
                    }}
                  >
                    {vi ? 'Xóa bộ lọc' : 'Clear filters'}
                  </button>
                </div>
              )}
            </div>
          )}
          {list && list.totalCount > list.pageSize && (
            <nav className="l3-actions" aria-label={vi ? 'Phân trang hồ sơ L3' : 'L3 application pages'}>
              <button
                disabled={page === 1 || busy || loading}
                onClick={() => {
                  if (canLeave()) setPage((p) => p - 1)
                }}
              >
                {vi ? 'Trước' : 'Previous'}
              </button>
              <span>
                {page} / {Math.ceil(list.totalCount / list.pageSize)}
              </span>
              <button
                disabled={page * list.pageSize >= list.totalCount || busy || loading}
                onClick={() => {
                  if (canLeave()) setPage((p) => p + 1)
                }}
              >
                {vi ? 'Sau' : 'Next'}
              </button>
            </nav>
          )}
        </div>
      </div>
      {detailContent}
    </section>
  )
}
