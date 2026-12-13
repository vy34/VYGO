import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import VerificationCover from './VerificationCover'
import VerificationHistoryTables from './VerificationHistoryTables'
import VerificationEmptyState from './VerificationEmptyState'
import VerificationCaseList from './VerificationCaseList'
import { statusText, verificationStatusLabel } from '../model/verificationStatus'
import '../../../shared/styles/page-titles.css'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useSearchParams } from 'react-router'
import type { ReactNode } from 'react'
import SellerDocumentsEditor from './SellerDocumentsEditor'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { verificationApi } from '../api/verificationApi'
import { suppliersApi } from '../../suppliers/api/suppliersApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import type { VerificationCase } from '../api/onboardingApi'
import VerificationCaseDetail from './VerificationCaseDetail'
import { normalizeTableSearch } from '../../../shared/components/tables/tableSearch'
import type { IntegratedL3Workspace } from './L3Workspace'
import { l3States } from '../api/l3Api'

export default function VerificationWorkspace({
  admin = false,
  showUpdateAction = true,
  documentsOpen = false,
  onDocumentsClose,
  l3,
  renderHeader,
}: {
  admin?: boolean
  showUpdateAction?: boolean
  documentsOpen?: boolean
  onDocumentsClose?: () => void
  l3?: IntegratedL3Workspace
  renderHeader?: (level: number | null) => ReactNode
}) {
  const { locale } = useLocale()
  const { user } = useAuth()
  const vi = locale === 'vi'
  const [editingDocuments, setEditingDocuments] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [savedReviewVersion, setSavedReviewVersion] = useState('')
  const [cases, setCases] = useState<VerificationCase[]>([])
  const [trustLevel, setTrustLevel] = useState(0)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState('')
  const [searchParams] = useSearchParams()
  const [selectedLevel, setSelectedLevel] = useState<'base' | 'l3'>(() =>
    searchParams.get('tab') === 'l3' ? 'l3' : 'base',
  )
  useEffect(() => {
    if (searchParams.get('tab') === 'l3') setSelectedLevel('l3')
  }, [searchParams])
  const [adminTab, setAdminTab] = useState<'pending' | 'history'>('pending')
  const [historyCompany, setHistoryCompany] = useState('')
  const [historySearch, setHistorySearch] = useState('')
  const historyDetailRef = useRef<HTMLDivElement>(null)
  const [filter, setFilter] = useState(admin ? 'Submitted' : 'all')
  useEffect(() => {
    if (l3?.selectedId) {
      setSelectedLevel('l3')
      setFilter('all')
    }
  }, [l3?.selectedId])
  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    void Promise.all([
      verificationApi.cases(admin, controller.signal),
      admin ? Promise.resolve(null) : suppliersApi.own(controller.signal),
    ])
      .then(([data, own]) => {
        setCases([...data].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)))
        setTrustLevel(own?.profile?.trustLevel ?? 0)
        setState('ready')
      })
      .catch(() => {
        if (!controller.signal.aborted) setState('error')
      })
    return () => controller.abort()
  }, [admin, attempt])
  const pendingCount = cases.filter((c) => c.status === 'Submitted').length
  const historyCount = new Set(cases.filter((c) => c.status !== 'Submitted').map((c) => c.sellerProfileId)).size
  const visible = cases.filter(
    (c) =>
      (!admin || (adminTab === 'pending' ? c.status === 'Submitted' : c.status !== 'Submitted')) &&
      (filter === 'all' ? admin || c.status !== 'Withdrawn' : c.status === filter),
  )
  const visibleL3 = l3?.items.filter((row) => filter === 'all' || row.state === filter) ?? []
  const showL3 = selectedLevel === 'l3' && !!l3?.selectedId
  const isHistory = admin && adminTab === 'history'
  const companies = new Map<string, VerificationCase[]>()
  if (isHistory)
    for (const submission of visible) {
      const companyCases = companies.get(submission.sellerProfileId) ?? []
      companyCases.push(submission)
      companies.set(submission.sellerProfileId, companyCases)
    }
  const companyCases = companies.get(historyCompany) ?? []
  const matchingCompanies = [...companies.entries()].filter(([, submissions]) =>
    normalizeTableSearch(`${submissions[0].companyName} ${submissions[0].snapshot.company.taxId}`).includes(
      normalizeTableSearch(historySearch),
    ),
  )
  const current = isHistory
    ? companyCases.find((c) => c.id === selected)
    : (visible.find((c) => c.id === selected) ?? visible[0])
  const label = (status: string) => verificationStatusLabel(status, vi)
  return (
    <section className="verification-workspace" aria-labelledby="verification-heading">
      {renderHeader ? (
        renderHeader(state === 'ready' ? trustLevel : null)
      ) : admin ? (
        <div className="verification-intro">
          <h2 id="verification-heading" className="workspace-page-title">
            <OverviewIcon name="shield" size={22} />
            {vi ? 'Thẩm định hồ sơ người bán' : 'Seller verification reviews'}
          </h2>
        </div>
      ) : (
        <VerificationCover level={state === 'ready' ? trustLevel : null} vi={vi} />
      )}
      {!admin && user && (documentsOpen || editingDocuments) && (
        <SellerDocumentsEditor
          key={user.id}
          user={user}
          trustLevel={trustLevel}
          onClose={() => {
            setEditingDocuments(false)
            onDocumentsClose?.()
          }}
          onSubmitted={() => {
            setSubmitted(true)
            setFilter('all')
            setSelected('')
            setAttempt((value) => value + 1)
          }}
          onCertificatesChanged={(removedId) => {
            setCases((records) =>
              records.filter(
                (record) =>
                  record.requestedLevel !== 2 ||
                  record.status !== 'Submitted' ||
                  !record.snapshot.certificates.some((certificate) => certificate.id === removedId),
              ),
            )
            setAttempt((value) => value + 1)
          }}
        />
      )}
      {submitted && (
        <ToastNotice variant="success">
          <OverviewIcon name="check" size={18} />
          <span>{vi ? 'Đã gửi hồ sơ xét duyệt.' : 'Documents submitted for review.'}</span>
        </ToastNotice>
      )}
      {savedReviewVersion && (
        <ToastNotice key={savedReviewVersion} variant="success">
          {vi ? 'Đã lưu kết quả đối chiếu chứng nhận.' : 'Certificate review saved.'}
        </ToastNotice>
      )}
      <div
        className={
          admin ? `verification-admin-controls${isHistory ? ' verification-admin-controls--history' : ''}` : undefined
        }
      >
        {admin && (
          <nav className="verification-tabs" aria-label={vi ? 'Nhóm hồ sơ thẩm định' : 'Verification groups'}>
            {(['pending', 'history'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                aria-pressed={adminTab === tab}
                onClick={() => {
                  setAdminTab(tab)
                  setFilter(tab === 'pending' ? 'Submitted' : 'all')
                  setSelected('')
                  setHistoryCompany('')
                }}
              >
                {tab === 'pending' ? (vi ? 'Chờ thẩm định' : 'Pending reviews') : vi ? 'Lịch sử' : 'History'}
                {state === 'ready' && <span>{tab === 'pending' ? pendingCount : historyCount}</span>}
              </button>
            ))}
          </nav>
        )}
        <div className="verification-toolbar">
          <div className="setup-summary-actions">
            {(!admin || adminTab === 'history') && (
              <label>
                <OverviewIcon name="filter" size={15} />
                <span className="verification-filter-label">{vi ? 'Trạng thái' : 'Status'}</span>
                <select
                  aria-label={vi ? 'Lọc theo trạng thái' : 'Filter by status'}
                  value={filter}
                  onChange={(e) => {
                    if (l3 && !l3.leave()) return
                    setSelectedLevel('base')
                    setFilter(e.target.value)
                    setSelected('')
                  }}
                >
                  <option value="all">{vi ? 'Tất cả trạng thái' : 'All statuses'}</option>
                  {[...new Set([...Object.keys(statusText), ...(l3 ? Object.keys(l3States) : [])])]
                    .filter((status) => !admin || status !== 'Submitted')
                    .map((status) => (
                      <option key={status} value={status}>
                        {label(status)}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <button
              className="verification-refresh"
              type="button"
              aria-label={vi ? 'Làm mới hồ sơ' : 'Refresh submissions'}
              title={vi ? 'Làm mới hồ sơ' : 'Refresh submissions'}
              disabled={state === 'loading' || l3?.busy || l3?.loading}
              onClick={() => {
                if (l3 && !l3.canLeave()) return
                setAttempt((v) => v + 1)
                l3?.refresh()
              }}
            >
              <OverviewIcon name="refresh" size={17} />
            </button>
            {!admin && showUpdateAction && (
              <button
                type="button"
                className="verification-update-button"
                aria-expanded={documentsOpen || editingDocuments}
                aria-controls="verification-document-editor"
                onClick={() => {
                  setSubmitted(false)
                  setEditingDocuments(true)
                }}
              >
                <OverviewIcon name="edit" size={16} />
                {vi ? 'Cập nhật giấy tờ' : 'Update documents'}
              </button>
            )}
          </div>
          {l3?.toolbar}
          {isHistory && !companyCases.length && (
            <div className="verification-history-search">
              <label>
                <OverviewIcon name="search" size={17} />
                <input
                  type="search"
                  maxLength={200}
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  aria-label={vi ? 'Tìm công ty hoặc mã số thuế' : 'Search company or tax ID'}
                  placeholder={vi ? 'Tìm công ty hoặc mã số thuế…' : 'Search company or tax ID…'}
                />
              </label>
              {state === 'ready' && (
                <span>
                  {matchingCompanies.length} {vi ? 'công ty' : 'companies'}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {l3?.notices}
      {state === 'loading' && (
        <p className="verification-message" role="status">
          {vi ? 'Đang tải hồ sơ…' : 'Loading submissions…'}
        </p>
      )}
      {state === 'error' && (
        <ToastNotice variant="error">
          {vi
            ? 'Không tải được hồ sơ. Dùng nút Làm mới để thử lại.'
            : 'Could not load submissions. Use Refresh to retry.'}
        </ToastNotice>
      )}
      {state === 'ready' && !showL3 && !visible.length && !visibleL3.length && !l3?.loading && (
        <VerificationEmptyState admin={admin} adminTab={adminTab} filter={filter} vi={vi} />
      )}
      {state === 'ready' && isHistory && visible.length > 0 && (
        <VerificationHistoryTables
          companyCases={companyCases}
          matchingCompanies={matchingCompanies}
          selected={selected}
          vi={vi}
          locale={locale}
          label={label}
          onOpenCompany={(id) => {
            setHistoryCompany(id)
            setSelected('')
          }}
          onBack={() => {
            setHistoryCompany('')
            setSelected('')
          }}
          onSelect={(id) => {
            flushSync(() => setSelected(id))
            historyDetailRef.current?.scrollIntoView({
              block: 'start',
              behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
            })
          }}
        />
      )}
      {(showL3 || ((state === 'ready' || visibleL3.length > 0) && (current || visibleL3.length > 0))) && (
        <div
          className={`verification-layout${isHistory ? ' verification-history-detail' : ''}`}
          ref={isHistory ? historyDetailRef : undefined}
        >
          {!isHistory && (
            <VerificationCaseList
              visible={visible}
              visibleL3={visibleL3}
              current={current}
              showL3={showL3}
              l3={l3}
              admin={admin}
              vi={vi}
              locale={locale}
              label={label}
              onSelect={(id) => {
                if (l3 && !l3.leave()) return
                setSelectedLevel('base')
                setSelected(id)
              }}
              onSelectL3={(id) => {
                void l3?.select(id).then((opened) => {
                  if (opened) setSelectedLevel('l3')
                })
              }}
            />
          )}
          {showL3 ? (
            l3?.detail
          ) : current ? (
            <VerificationCaseDetail
              key={current.id + current.version}
              current={current}
              admin={admin}
              userId={user?.id}
              vi={vi}
              locale={locale}
              label={label}
              onCaseSaved={(next) => {
                setCases((values) => values.map((value) => (value.id === next.id ? next : value)))
                setSavedReviewVersion(`${next.id}/${next.version}`)
              }}
              onReviewed={() => setAttempt((v) => v + 1)}
            />
          ) : (
            <div className="verification-detail verification-empty">
              <OverviewIcon name="document" size={30} />
              <h3>{vi ? 'Chọn hồ sơ để xem chi tiết' : 'Select an application to view details'}</h3>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
