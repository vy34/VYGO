import L3AdminReview from './L3AdminReview'
import { suggestedReview, firstReviewIssue } from '../model/l3Review'
import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import NoticeDialog from '../../../shared/components/dialogs/NoticeDialog'
import L3ActionConfirm from './L3ActionConfirm'
import L3DecisionFields from './L3DecisionFields'
import L3ActionFooter from './L3ActionFooter'
import L3SellerDetails from './L3SellerDetails'
import L3ApplicationList from './L3ApplicationList'
import L3DetailHeader from './L3DetailHeader'
import L3Introduction from './L3Introduction'
import L3IntegratedToolbar from './L3IntegratedToolbar'
import L3IntegratedPagination from './L3IntegratedPagination'
import type { L3VisibleRow } from './L3ApplicationList'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import { ApiError } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import DocumentPreview from './DocumentPreview'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import L3MfaPanel from './L3MfaPanel'
import { l3Api, l3Error, l3States } from '../api/l3Api'
import type { L3Detail, L3Draft, L3Eligibility, L3Evidence, L3MfaStatus, L3Page, L3Review, L3Row } from '../api/l3Api'
import '../styles/l3-workspace.css'
import { normalizeTableSearch } from '../../../shared/components/tables/tableSearch'
import { L3_MAX_FILE_BYTES, l3DraftEvidenceField, l3EligibilityNotice, l3SubmissionIssue } from '../model/l3Workspace'
import { emptyL3Review, l3ActionPayload, normalizedL3Draft } from '../model/l3Actions'
import { useL3UnsavedGuard } from '../hooks/useL3UnsavedGuard'
import { useL3Orders } from '../hooks/useL3Orders'

const activeL3States = new Set(['Draft', 'Submitted', 'UnderReview', 'ReadyForApproval', 'ChangesRequested'])

function activeL3Application(eligibility: L3Eligibility | null, list: L3Page | null) {
  if (eligibility?.activeApplication !== undefined) return eligibility.activeApplication
  // Older API versions only include the active application in the paginated list.
  return list?.items.find((row) => activeL3States.has(row.state))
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
  const [list, setList] = useState<L3Page | null>(null)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [eligibility, setEligibility] = useState<L3Eligibility | null>(null)
  const [observedAt, setObservedAt] = useState(() => Date.now())
  const [detail, setDetail] = useState<L3Detail | null>(null)
  const [draft, setDraft] = useState<L3Draft | null>(null)
  const [review, setReview] = useState<L3Review>(emptyL3Review)
  const [reason, setReason] = useState('')
  const [until, setUntil] = useState('')
  const [reviewIssueField, setReviewIssueField] = useState<string | null>(null)
  const [mfa, setMfa] = useState<L3MfaStatus | null>(null)
  const mfaStatus = useCallback((value: L3MfaStatus) => setMfa(value), [])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [validationNotice, setValidationNotice] = useState<ReturnType<typeof l3SubmissionIssue>>(null)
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
  const keys = useRef(new Map<string, string>())
  const detailRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (admin && detail?.id)
      document.getElementById('l3-application-detail')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [admin, detail?.id])
  const dirty = detail?.state === 'Draft' && draft !== null && JSON.stringify(draft) !== JSON.stringify(detail.draft)
  const reviewDirty =
    admin && detail?.state === 'UnderReview' && JSON.stringify(review) !== JSON.stringify(suggestedReview(detail, vi))
  const unsaved = dirty || reviewDirty
  const stateText = (state: string) => l3States[state]?.[vi ? 0 : 1] ?? state
  const previewStateText = vi ? 'Đã cấp L3 (mô phỏng)' : 'L3 granted (simulation)'
  const eligibilityNotice = l3EligibilityNotice(eligibility, vi)
  const visibleRows: L3VisibleRow[] =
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
    void Promise.allSettled([
      l3Api.list(page, controller.signal),
      admin ? Promise.resolve(null) : l3Api.eligibility(controller.signal),
    ]).then(([rows, condition]) => {
      if (controller.signal.aborted) return
      if (rows.status === 'fulfilled') setList(rows.value)
      if (condition.status === 'fulfilled') setEligibility(condition.value)
      if (rows.status === 'rejected') setError(codeError(rows.reason))
      else if (condition.status === 'rejected') setError(codeError(condition.reason))
      setLoading(false)
    })
    return () => controller.abort()
    // Locale is included so errors follow the selected language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, attempt, admin, locale, user?.id])
  const { orders, ordersLoading, loadMore } = useL3Orders(admin, draft?.source, user?.id, attempt, locale, (e) =>
    setError(codeError(e)),
  )
  useL3UnsavedGuard(unsaved, vi)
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
    setDraft(normalizedL3Draft(value))
    setReview(suggestedReview(value, vi))
    setReviewIssueField(null)
    setValidationNotice(null)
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
      const payload = l3ActionPayload({ action, row, current, draft, review, reason, until, vi })
      const command = { id, action, ...payload }
      const result = await l3Api.act(id, action, { ...payload, requestKey: keyFor(command) })
      if (action === 'Create') keys.current.delete(JSON.stringify(command))
      accept(result)
      setAttempt((v) => v + 1)
      setSuccess(vi ? 'Đã lưu thao tác trên hồ sơ.' : 'Application updated.')
    } catch (e) {
      if (action === 'Submit' && e instanceof ApiError) {
        const issue = l3SubmissionIssue(e, vi)
        if (issue) {
          setValidationNotice(issue)
          return
        }
      }
      if (e instanceof ApiError && e.code === 'L3_ACTIVE_APPLICATION_EXISTS') {
        try {
          const condition = await l3Api.eligibility()
          setEligibility(condition)
          const application = activeL3Application(condition, list)
          if (application) {
            const active = await l3Api.detail(application.id)
            accept(active)
            setAttempt((v) => v + 1)
            setSuccess(
              active.state === 'Draft'
                ? vi
                  ? 'Đã mở bản nháp L3 đang có.'
                  : 'Opened your existing L3 draft.'
                : vi
                  ? 'Đã mở hồ sơ L3 đang xử lý.'
                  : 'Opened your active L3 application.',
            )
            return
          }
        } catch (openError) {
          setError(codeError(openError))
          return
        }
      }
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
    if (file.size > L3_MAX_FILE_BYTES) {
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
                [l3DraftEvidenceField[kind as keyof typeof l3DraftEvidenceField]]: evidence.id,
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

  const actionControls = (
    <L3ActionFooter
      detail={detail}
      vi={vi}
      admin={admin}
      busy={busy}
      unsaved={unsaved}
      approvalPreview={approvalPreview}
      canPreviewApproval={!!canPreviewApproval}
      mfaRecent={!!mfa?.recent}
      policyApproved={!!eligibility?.policyApproved}
      onAction={(action) => {
        void act(action)
      }}
      onEndPreview={() => {
        setApprovalPreview(false)
        setSuccess('')
      }}
    />
  )
  const canEnterApprovalExpiry = allow('Approve') || canPreviewApproval
  const decisionFields = detail &&
    admin &&
    !allow('Review') &&
    (canEnterApprovalExpiry || ['Reject', 'RequestChanges', 'Revoke'].some(allow)) && (
      <L3DecisionFields
        vi={vi}
        busy={busy}
        reason={reason || review.discrepancyNotes || ''}
        onReasonChange={setReason}
        showExpiry={!!canEnterApprovalExpiry}
        until={until}
        maximumValidUntil={detail.maximumValidUntil}
        onUntilChange={setUntil}
      />
    )
  const detailContent = (
    <>
      {validationNotice && (
        <NoticeDialog
          variant="error"
          title={vi ? 'Kiểm tra hồ sơ L3' : 'Check your L3 application'}
          message={validationNotice.message}
          onAcknowledge={() => {
            setValidationNotice(null)
            const control = detailRef.current?.querySelector<HTMLElement>(`[name="${validationNotice.field}"]`)
            control?.focus({ preventScroll: true })
            control?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
          }}
        />
      )}
      {pendingAction && (
        <L3ActionConfirm
          action={pendingAction.action}
          companyName={detail?.companyName}
          vi={vi}
          onCancel={() => setPendingAction(null)}
          onConfirm={() => {
            setPendingAction(null)
            void act(pendingAction.action, pendingAction.row, true)
          }}
        />
      )}
      {detail && draft && (
        <article
          ref={detailRef}
          id="l3-application-detail"
          className={`l3-detail verification-detail${admin ? ' l3-admin-detail' : ''}`}
          aria-label={vi ? 'Chi tiết hồ sơ L3' : 'L3 application details'}
        >
          <L3DetailHeader
            detail={detail}
            approvalPreview={approvalPreview}
            previewStateText={previewStateText}
            stateText={stateText}
            vi={vi}
            locale={locale}
          />
          {!admin && (
            <L3SellerDetails
              detail={detail}
              draft={draft}
              setDraft={setDraft}
              orders={orders}
              ordersLoading={ordersLoading}
              busy={busy}
              allow={allow}
              observedAt={observedAt}
              vi={vi}
              locale={locale}
              onLoadMoreOrders={loadMore}
              onUpload={upload}
              onView={(file) => {
                void view(file)
              }}
              onRescan={(file) => {
                void rescan(file)
              }}
            />
          )}
          {admin && (
            <L3AdminReview
              detail={detail}
              review={review}
              setReview={setReview}
              allow={allow}
              busy={busy}
              vi={vi}
              actionControls={actionControls}
              decisionFields={decisionFields}
              approvalPreview={approvalPreview}
              reviewIssue={reviewIssue}
              reviewIssueField={reviewIssueField}
              onView={(file) => {
                void view(file)
              }}
              onUpload={upload}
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
  const activeApplication = activeL3Application(eligibility, list)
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
        <L3IntegratedToolbar
          busy={busy || loading}
          enabled={!!eligibility?.enabled}
          activeState={activeApplication?.state}
          vi={vi}
          onApplication={() => {
            if (activeApplication) {
              if (detail?.id === activeApplication.id)
                document.getElementById('l3-application-detail')?.scrollIntoView({ block: 'start' })
              else void open(activeApplication.id)
              return
            }
            void act('Create')
          }}
        />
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
          <L3IntegratedPagination
            page={page}
            pageSize={list.pageSize}
            totalCount={list.totalCount}
            disabled={busy || loading}
            vi={vi}
            onPage={(delta) => {
              if (canLeave()) setPage((value) => value + delta)
            }}
          />
        ) : null,
    })
  return (
    <section className="l3-workspace" aria-labelledby="l3-title">
      <div className={`l3-dashboard${admin ? ' l3-dashboard--admin' : ''}`}>
        <div className="l3-main">
          <L3Introduction
            admin={admin}
            count={list?.totalCount}
            loading={loading}
            busy={busy}
            canCreate={!!eligibility?.enabled}
            vi={vi}
            onRefresh={() => {
              if (canLeave()) {
                if (detail) void open(detail.id)
                setAttempt((v) => v + 1)
              }
            }}
            onCreate={() => {
              void act('Create')
            }}
          />
          {admin && <L3MfaPanel onStatus={mfaStatus} />}
          {eligibilityNotice && (
            <p className="l3-submission-status" role="status">
              <OverviewIcon name="info" size={18} />
              {eligibilityNotice}
            </p>
          )}
          {error && <ToastNotice variant="error">{error}</ToastNotice>}
          {success && <ToastNotice variant="success">{success}</ToastNotice>}

          {loading && <p role="status">{vi ? 'Đang tải hồ sơ…' : 'Loading applications…'}</p>}
          {list && (
            <L3ApplicationList
              list={list}
              rows={visibleRows}
              selectedId={detail?.id}
              admin={admin}
              busy={busy}
              loading={loading}
              vi={vi}
              locale={locale}
              canClaim={!!mfa?.reviewer}
              claimReady={!!mfa?.recent}
              search={search}
              onSearch={setSearch}
              statusFilter={statusFilter}
              onStatusFilter={setStatusFilter}
              page={page}
              onPage={(delta) => {
                if (canLeave()) setPage((p) => p + delta)
              }}
              onClaim={(row) => {
                void act('Claim', row)
              }}
              onOpen={(id) => {
                void open(id)
              }}
              stateText={stateText}
              previewStateText={previewStateText}
            />
          )}
        </div>
      </div>
      {detailContent}
    </section>
  )
}
