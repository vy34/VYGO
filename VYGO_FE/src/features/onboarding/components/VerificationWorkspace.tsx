import VerificationApprovalStamp from './VerificationApprovalStamp'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import VerificationCover from './VerificationCover'
import SubmissionCertificates from './SubmissionCertificates'
import EvidenceButton from './EvidenceButton'
import VerificationReviewForm from './VerificationReviewForm'
import '../../../shared/styles/page-titles.css'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import type { ReactNode } from 'react'
import SellerDocumentsEditor from './SellerDocumentsEditor'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { request } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import type { VerificationCase } from '../api/onboardingApi'
import CertificateReviewPanel from './CertificateReviewPanel'
import { normalizeTableSearch } from '../../../shared/components/tables/tableSearch'
import type { IntegratedL3Workspace } from './L3Workspace'
import { l3States } from '../api/l3Api'

const statusText: Record<string, [string, string]> = {
  Submitted: ['Chờ Admin thẩm định', 'Awaiting Admin review'],
  Approved: ['Đã cấp', 'Granted'],
  Rejected: ['Đã từ chối', 'Rejected'],
  ChangesRequested: ['Cần bổ sung hồ sơ', 'Changes requested'],
  Superseded: ['Đã có hồ sơ thay thế', 'Replaced by a new submission'],
  Revoked: ['Đã thu hồi', 'Revoked'],
  Expired: ['Đã hết hiệu lực', 'Expired'],
}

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
      request<VerificationCase[]>(`/api/v1/onboarding/${admin ? 'admin/' : ''}verification`, {
        signal: controller.signal,
      }),
      admin
        ? Promise.resolve(null)
        : request<{ profile: { trustLevel: number } }>('/api/v1/seller/profile', { signal: controller.signal }),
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
      (filter === 'all' || c.status === filter),
  )
  const visibleL3 = l3?.items.filter((row) => filter === 'all' || row.state === filter) ?? []
  const showL3 = selectedLevel === 'l3' && !!l3?.selectedId && visibleL3.some((row) => row.id === l3.selectedId)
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
  const label = (status: string) => statusText[status]?.[vi ? 0 : 1] ?? l3States[status]?.[vi ? 0 : 1] ?? status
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
          onClose={() => {
            setEditingDocuments(false)
            onDocumentsClose?.()
          }}
          onSubmitted={() => {
            setEditingDocuments(false)
            onDocumentsClose?.()
            setSubmitted(true)
            setFilter('all')
            setSelected('')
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
      {state === 'ready' && !visible.length && !visibleL3.length && !l3?.loading && (
        <div className="verification-empty">
          <OverviewIcon name="document" size={30} />
          <h3>
            {admin && adminTab === 'pending'
              ? vi
                ? 'Không có hồ sơ chờ thẩm định'
                : 'No submissions awaiting review'
              : admin && filter === 'all'
                ? vi
                  ? 'Chưa có lịch sử thẩm định'
                  : 'No review history yet'
                : vi
                  ? 'Chưa có hồ sơ ở trạng thái này'
                  : 'No submissions with this status'}
          </h3>
          <p>
            {admin
              ? adminTab === 'pending'
                ? vi
                  ? 'Mở tab Lịch sử để xem lại hồ sơ đã xử lý.'
                  : 'Open History to revisit processed submissions.'
                : filter === 'all'
                  ? vi
                    ? 'Hồ sơ sau khi xử lý sẽ xuất hiện tại đây để tra cứu lại tài liệu và kết quả.'
                    : 'Processed submissions will appear here with their documents and decisions.'
                  : vi
                    ? 'Chọn trạng thái khác để xem lại hồ sơ đã xử lý.'
                    : 'Choose another status to revisit processed submissions.'
              : vi
                ? 'Chọn trạng thái khác hoặc cập nhật giấy tờ để gửi hồ sơ xác minh.'
                : 'Choose another status or update your documents to submit for verification.'}
          </p>
        </div>
      )}
      {state === 'ready' && isHistory && visible.length > 0 && (
        <div className="verification-company-history">
          {!companyCases.length ? (
            <>
              <div className="verification-history-table-scroll">
                <table
                  className="verification-companies-table"
                  aria-label={vi ? 'Lịch sử thẩm định theo công ty' : 'Review history by company'}
                >
                  <colgroup>
                    <col style={{ width: '32%' }} />
                    <col style={{ width: '16%' }} />
                    <col style={{ width: '8%' }} />
                    <col style={{ width: '14%' }} />
                    <col style={{ width: '18%' }} />
                    <col style={{ width: '12%' }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>{vi ? 'Công ty' : 'Company'}</th>
                      <th>{vi ? 'Mã số thuế' : 'Tax ID'}</th>
                      <th>{vi ? 'Số hồ sơ' : 'Cases'}</th>
                      <th>{vi ? 'Gửi gần nhất' : 'Last submitted'}</th>
                      <th>{vi ? 'Kết quả gần nhất' : 'Latest result'}</th>
                      <th>{vi ? 'Thao tác' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matchingCompanies.map(([id, submissions]) => {
                      const latest = submissions[0]
                      return (
                        <tr key={id}>
                          <td>
                            <strong>{latest.companyName}</strong>
                          </td>
                          <td>{latest.snapshot.company.taxId || '—'}</td>
                          <td>{submissions.length}</td>
                          <td>
                            <time dateTime={latest.createdAt}>
                              {new Date(latest.createdAt).toLocaleDateString(locale)}
                            </time>
                          </td>
                          <td>
                            <span className={`verification-status is-${latest.status.toLowerCase()}`}>
                              {label(latest.status)}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              onClick={() => {
                                setHistoryCompany(id)
                                setSelected('')
                              }}
                              aria-label={`${vi ? 'Xem lịch sử' : 'View history'}: ${latest.companyName}`}
                            >
                              {vi ? 'Xem lịch sử' : 'View history'}
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                    {!matchingCompanies.length && (
                      <tr>
                        <td colSpan={6} className="verification-table-empty" role="status">
                          {vi ? 'Không tìm thấy công ty phù hợp.' : 'No matching companies.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              <div className="verification-company-heading">
                <button
                  type="button"
                  onClick={() => {
                    setHistoryCompany('')
                    setSelected('')
                  }}
                >
                  {vi ? '← Danh sách công ty' : '← Company list'}
                </button>
                <h3>{companyCases[0].companyName}</h3>
                <span>{companyCases[0].snapshot.company.taxId || '—'}</span>
              </div>
              <div className="verification-history-table-scroll">
                <table aria-label={vi ? 'Hồ sơ của công ty' : 'Company submissions'}>
                  <thead>
                    <tr>
                      <th>{vi ? 'Ngày gửi' : 'Submitted'}</th>
                      <th>{vi ? 'Mã hồ sơ' : 'Case ID'}</th>
                      <th>{vi ? 'Nội dung' : 'Documents'}</th>
                      <th>{vi ? 'Đề nghị cấp' : 'Requested level'}</th>
                      <th>{vi ? 'Kết quả' : 'Result'}</th>
                      <th>{vi ? 'Chi tiết' : 'Details'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {companyCases.map((c) => (
                      <tr key={c.id} className={c.id === selected ? 'is-selected' : undefined}>
                        <td>
                          <time dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleString(locale)}</time>
                        </td>
                        <td>#{c.id.slice(0, 8).toUpperCase()}</td>
                        <td>
                          {c.requestedLevel >= 2 ? (
                            <SubmissionCertificates submission={c} vi={vi} />
                          ) : vi ? (
                            'Giấy tờ pháp lý'
                          ) : (
                            'Legal documents'
                          )}
                        </td>
                        <td>L{c.requestedLevel}</td>
                        <td>
                          <span className={`verification-status is-${c.status.toLowerCase()}`}>{label(c.status)}</span>
                        </td>
                        <td>
                          <button
                            type="button"
                            aria-pressed={c.id === selected}
                            aria-label={`${vi ? 'Xem hồ sơ' : 'View submission'} #${c.id.slice(0, 8).toUpperCase()}`}
                            onClick={() => setSelected(c.id)}
                          >
                            {vi ? 'Xem hồ sơ' : 'View submission'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
      {(state === 'ready' || visibleL3.length > 0) && (current || visibleL3.length > 0) && (
        <div className={`verification-layout${isHistory ? ' verification-history-detail' : ''}`}>
          {!isHistory && (
            <aside className="verification-sidebar">
              <div className="verification-list" aria-label={vi ? 'Danh sách hồ sơ' : 'Submissions'}>
                {visible.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={!showL3 && c.id === current?.id ? 'is-selected' : ''}
                    aria-pressed={!showL3 && c.id === current?.id}
                    onClick={() => {
                      if (l3 && !l3.leave()) return
                      setSelectedLevel('base')
                      setSelected(c.id)
                    }}
                  >
                    <span className="verification-entry-date">
                      <time dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleDateString(locale)}</time>
                    </span>
                    {admin && <strong>{c.companyName}</strong>}
                    {c.requestedLevel >= 2 ? (
                      <SubmissionCertificates submission={c} vi={vi} />
                    ) : (
                      !admin && <strong>{vi ? 'Xác minh pháp lý' : 'Legal verification'}</strong>
                    )}
                    <span className="verification-list-level">
                      <span className="verification-entry-level">L{c.requestedLevel}</span>
                      <span className={`verification-status is-${c.status.toLowerCase()}`}>{label(c.status)}</span>
                    </span>
                  </button>
                ))}
                {visibleL3.map((row) => (
                  <button
                    key={`l3-${row.id}`}
                    type="button"
                    disabled={l3?.busy}
                    className={showL3 && l3?.selectedId === row.id ? 'is-selected' : ''}
                    aria-pressed={showL3 && l3?.selectedId === row.id}
                    onClick={() => {
                      void l3?.select(row.id).then((opened) => {
                        if (opened) setSelectedLevel('l3')
                      })
                    }}
                  >
                    <span className="verification-entry-date">
                      <time dateTime={row.updatedAt}>
                        {new Date(row.updatedAt).toLocaleDateString(locale, { timeZone: 'UTC' })}
                      </time>
                    </span>
                    <strong>{vi ? 'Xác minh giao dịch' : 'Trade verification'}</strong>
                    <span className="verification-list-level">
                      <span className="verification-entry-level">L3</span>
                      <span className={`verification-status is-${row.state.toLowerCase()}`}>
                        {l3States[row.state]?.[vi ? 0 : 1] ?? row.state}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              {l3?.pagination}
            </aside>
          )}
          {showL3 ? (
            l3?.detail
          ) : current ? (
            <article className="verification-detail" key={current.id + current.version}>
              <header
                className={`verification-detail-heading${current.status === 'Approved' ? ' verification-detail-heading--approved' : ''}`}
              >
                <div>
                  <p className="verification-case-id">
                    {vi ? 'Hồ sơ' : 'Case'} #{current.id.slice(0, 8).toUpperCase()}
                    <span className="verification-requested-level">
                      {vi ? 'Đề nghị cấp' : 'Requested'} L{current.requestedLevel}
                    </span>
                  </p>
                  <h3>
                    {admin
                      ? current.companyName
                      : current.requestedLevel >= 2
                        ? current.snapshot.certificates
                            .map((c) => c.name.trim())
                            .filter(Boolean)
                            .join(' · ') || (vi ? 'Xác minh chứng nhận' : 'Certificate verification')
                        : vi
                          ? 'Xác minh pháp lý'
                          : 'Legal verification'}
                  </h3>
                  <p className="verification-submitted-at">
                    {vi ? 'Gửi ngày ' : 'Submitted '}
                    {new Date(current.createdAt).toLocaleString(locale)}
                  </p>
                  <div className={`verification-case-state is-${current.status.toLowerCase()}`}>
                    <strong>{label(current.status)}</strong>
                  </div>
                  {current.status === 'ChangesRequested' && (
                    <p className="verification-change-note">
                      {vi
                        ? 'Cập nhật giấy tờ để bổ sung và gửi lại hồ sơ.'
                        : 'Update your documents with the requested changes and resubmit.'}
                    </p>
                  )}
                  {current.status === 'Approved' && (
                    <VerificationApprovalStamp level={current.requestedLevel} vi={vi} />
                  )}
                </div>
              </header>
              <div className={admin ? 'admin-review-layout' : undefined}>
                <div className={admin ? 'admin-review-evidence' : undefined}>
                  <section className="verification-detail-section verification-business-section">
                    <h4 className="verification-section-title">
                      <span className="verification-section-number" aria-hidden="true">
                        01
                      </span>
                      {vi ? 'Thông tin doanh nghiệp' : 'Business details'}
                      <OverviewIcon name="briefcase" size={20} />
                    </h4>
                    <dl className="verification-meta verification-facts">
                      <div data-field-size="text">
                        <dt>{vi ? 'Doanh nghiệp' : 'Business'}</dt>
                        <dd>{current.companyName}</dd>
                      </div>
                      <div data-field-size="code">
                        <dt>{vi ? 'Mã số thuế' : 'Tax ID'}</dt>
                        <dd>{current.snapshot.company.taxId || '—'}</dd>
                      </div>
                      <div data-field-size="text">
                        <dt>{vi ? 'Địa chỉ' : 'Address'}</dt>
                        <dd>{current.snapshot.company.address || '—'}</dd>
                      </div>
                      {current.requestedLevel === 1 && current.validUntil && (
                        <div data-field-size="short">
                          <dt>{vi ? 'Hiệu lực đến' : 'Evidence valid until'}</dt>
                          <dd>{new Date(current.validUntil).toLocaleDateString(locale, { timeZone: 'UTC' })}</dd>
                        </div>
                      )}
                    </dl>
                  </section>
                  <section className="verification-detail-section">
                    <h4 className="verification-section-title">
                      <span className="verification-section-number" aria-hidden="true">
                        02
                      </span>
                      {vi
                        ? current.requestedLevel >= 2
                          ? 'Chứng nhận & tài liệu'
                          : 'Tài liệu pháp lý'
                        : current.requestedLevel >= 2
                          ? 'Certificates & documents'
                          : 'Legal documents'}
                      <OverviewIcon name={current.requestedLevel >= 2 ? 'award' : 'document'} size={20} />
                    </h4>
                    <div className="verification-evidence-list">
                      {current.requestedLevel === 1 && (
                        <div className="verification-evidence verification-evidence-card">
                          <div className="verification-attachment-row">
                            <span>{vi ? 'Giấy tờ pháp lý' : 'Legal document'}</span>
                            <div>
                              {current.snapshot.license ? (
                                <EvidenceButton
                                  file={current.snapshot.license}
                                  title={vi ? 'Giấy tờ pháp lý doanh nghiệp' : 'Business legal document'}
                                />
                              ) : (
                                <p>{vi ? 'Chưa có tài liệu đính kèm.' : 'No document attached.'}</p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                      {current.requestedLevel >= 2 &&
                        current.snapshot.certificates.map((c) => (
                          <div className="verification-evidence verification-evidence-card" key={c.id}>
                            {(admin || current.snapshot.certificates.length > 1) && (
                              <h4>
                                <OverviewIcon name="award" size={17} />
                                {c.name || (vi ? 'Chứng nhận chưa có tên' : 'Unnamed certificate')}
                              </h4>
                            )}
                            <dl className="verification-facts">
                              <div data-field-size="code">
                                <dt>{vi ? 'Số khai báo' : 'Declared number'}</dt>
                                <dd>{c.number || '—'}</dd>
                              </div>
                              <div data-field-size="text">
                                <dt>{vi ? 'Đơn vị cấp' : 'Issuer'}</dt>
                                <dd>{c.issuer || '—'}</dd>
                              </div>
                              <div data-field-size="text">
                                <dt>{vi ? 'Phạm vi khai báo' : 'Declared scope'}</dt>
                                <dd>{c.scope || '—'}</dd>
                              </div>
                              <div data-field-size="short">
                                <dt>{vi ? 'Hạn khai báo' : 'Declared expiry'}</dt>
                                <dd>
                                  {c.noExpiry
                                    ? vi
                                      ? 'Không ghi ngày hết hạn'
                                      : 'No expiry date'
                                    : c.expiry
                                      ? new Date(c.expiry).toLocaleDateString(locale, { timeZone: 'UTC' })
                                      : '—'}
                                </dd>
                              </div>
                            </dl>
                            <div className="verification-attachment-row">
                              <span>{vi ? 'Tệp chứng nhận' : 'Certificate file'}</span>
                              <div>
                                {c.file ? (
                                  <EvidenceButton file={c.file} title={c.name || (vi ? 'Chứng nhận' : 'Certificate')} />
                                ) : (
                                  <p>{vi ? 'Chưa có tài liệu đính kèm.' : 'No document attached.'}</p>
                                )}
                              </div>
                            </div>
                            <CertificateReviewPanel
                              current={current}
                              certificate={c}
                              userId={user?.id ?? ''}
                              admin={admin}
                              evidenceButton={(file) => <EvidenceButton file={file} />}
                              onSaved={(next) =>
                                setCases((values) => values.map((value) => (value.id === next.id ? next : value)))
                              }
                            />
                          </div>
                        ))}
                    </div>
                  </section>
                </div>
                {admin &&
                  (current.status === 'Submitted' || current.status === 'Approved') &&
                  current.snapshot.license?.id.split('/')[0] !== user?.id && (
                    <VerificationReviewForm current={current} onSaved={() => setAttempt((v) => v + 1)} />
                  )}
              </div>
            </article>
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
