import VerificationApprovalStamp from './VerificationApprovalStamp'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import '../../../shared/styles/page-titles.css'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import type { FormEvent, ReactNode } from 'react'
import SellerDocumentsEditor from './SellerDocumentsEditor'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { ApiError, request } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import { getSellerFile } from '../model/sellerOnboarding'
import type { SellerAttachment } from '../model/sellerOnboarding'
import type { VerificationCase } from '../api/onboardingApi'
import DocumentPreview from './DocumentPreview'
import CertificateReviewPanel from './CertificateReviewPanel'
import { normalizeTableSearch } from '../../../shared/components/tables/tableSearch'
import { certificateError, readyForL2 } from '../model/certificateVerification'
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

function VerificationCover({ level, vi }: { level: number | null; vi: boolean }) {
  return (
    <div className="verification-cover">
      <div className="verification-cover-copy">
        <h2 id="verification-heading">
          {vi ? 'Minh bạch hôm nay.' : 'Transparency today.'}
          <br />
          <em>{vi ? 'Tin cậy dài lâu.' : 'Lasting trust.'}</em>
        </h2>
        <p>
          {vi
            ? 'Mỗi giấy tờ là một minh chứng. Mỗi minh chứng vun đắp một kết nối bền lâu.'
            : 'Every document adds evidence. Every piece of evidence builds a lasting connection.'}
        </p>
      </div>
      <svg className="verification-landscape" viewBox="0 0 480 260" fill="none" aria-hidden="true">
        <circle cx="310" cy="72" r="39" fill="currentColor" fillOpacity=".09" />
        <path
          d="M-50 230C90 66 230 102 530 187M-50 246C90 82 230 118 530 203M-50 262C90 98 230 134 530 219M-50 278C90 114 230 150 530 235M-50 294C90 130 230 166 530 251M-50 310C90 146 230 182 530 267"
          stroke="currentColor"
          strokeOpacity=".22"
        />
        <path
          d="M190 260C250 144 365 111 510 127M220 270C280 154 395 121 540 137M250 280C310 164 425 131 570 147"
          stroke="currentColor"
          strokeOpacity=".16"
        />
        <path
          d="M310 111V79m0 19c-17 0-23-10-23-22 16 0 23 8 23 22Zm0-9c0-17 10-24 23-24 0 17-9 24-23 24Z"
          stroke="currentColor"
          strokeWidth="1.5"
        />
      </svg>
      <div className="verification-cover-level">
        <div
          className="verification-trust-seal"
          aria-label={
            vi
              ? `Cấp hiện tại: ${level === null ? 'chưa tải' : `L${level}`}`
              : `Current level: ${level === null ? 'unavailable' : `L${level}`}`
          }
        >
          <OverviewIcon name="sprout" size={20} />
          <strong>{level === null ? '—' : `L${level}`}</strong>
          <span>{vi ? 'CẤP HIỆN TẠI' : 'CURRENT LEVEL'}</span>
        </div>
        <div>
          <strong>
            {level === null
              ? vi
                ? 'Hồ sơ của bạn'
                : 'Your profile'
              : level === 0
                ? vi
                  ? 'Thông tin tự khai'
                  : 'Self-declared information'
                : level === 1
                  ? vi
                    ? 'Pháp lý đã xác minh'
                    : 'Legal documents verified'
                  : vi
                    ? 'Chứng nhận đã xác minh'
                    : 'Certificates verified'}
          </strong>
          <p>
            {vi ? 'L1 · Giấy tờ pháp lý' : 'L1 · Legal documents'}
            <br />
            {vi ? 'L2 · Chứng nhận chuyên ngành' : 'L2 · Industry certificates'}
          </p>
        </div>
      </div>
    </div>
  )
}

function SubmissionCertificates({ submission, vi }: { submission: VerificationCase; vi: boolean }) {
  if (submission.requestedLevel < 2) return null
  const certificates = submission.snapshot.certificates
  const name = (value: string) => value.trim() || (vi ? 'Chứng nhận chưa có tên' : 'Unnamed certificate')
  return (
    <strong
      title={certificates
        .map((certificate) => `${name(certificate.name)} · ${vi ? 'Số' : 'No.'}: ${certificate.number.trim() || '—'}`)
        .join('\n')}
    >
      {certificates.length
        ? certificates.map((certificate) => name(certificate.name)).join(' · ')
        : vi
          ? 'Xác minh chứng nhận'
          : 'Certificate verification'}
    </strong>
  )
}

function EvidenceButton({ file, title }: { file: SellerAttachment | null; title?: string }) {
  const { locale } = useLocale()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )
  if (!file) return null
  async function open() {
    if (!file) return
    setBusy(true)
    setError(false)
    try {
      const original = await getSellerFile(file.id.split('/')[0], file)
      if (!original) throw new Error('Missing original')
      setUrl(URL.createObjectURL(original))
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button
        className="verification-file-button"
        type="button"
        onClick={() => {
          void open()
        }}
        disabled={busy}
      >
        <OverviewIcon name="document" size={21} />
        <span>
          <strong>{title || (locale === 'vi' ? 'Tài liệu đính kèm' : 'Attached document')}</strong>
          <small title={file.name}>{file.name}</small>
        </span>
        <span className="verification-file-action">
          {busy ? (locale === 'vi' ? 'Đang mở…' : 'Opening…') : locale === 'vi' ? 'Xem tài liệu' : 'View document'}
          <OverviewIcon name="arrow" size={16} />
        </span>
      </button>
      {error && (
        <ToastNotice variant="error">
          {locale === 'vi' ? 'Chưa mở được tệp. Vui lòng thử lại.' : 'Could not open the file. Please retry.'}
        </ToastNotice>
      )}
      {url && <DocumentPreview url={url} type={file.type} name={file.name} onClose={() => setUrl('')} />}
    </>
  )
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
                    <ReviewForm current={current} onSaved={() => setAttempt((v) => v + 1)} />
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
  const checksDone = checks.filter(Boolean).length
  const reasonReady = reason.trim().length >= 10
  const sourcesReady = sources.trim().length >= 10
  const canSubmit = reasonReady && (action !== 'Approve' || (checksDone === 3 && sourcesReady && certificatesReady))
  const outcomes =
    current.status === 'Approved'
      ? [
          {
            value: 'Revoke',
            label: vi ? 'Thu hồi cấp xác minh' : 'Revoke verification',
            hint: vi ? 'Hồ sơ không còn đáp ứng điều kiện.' : 'The submission no longer meets requirements.',
          },
        ]
      : [
          {
            value: 'Approve',
            label: vi ? `Duyệt L${current.requestedLevel}` : `Approve L${current.requestedLevel}`,
            hint: vi ? 'Thông tin khớp, giấy tờ hợp lệ.' : 'Details match and documents are valid.',
          },
          {
            value: 'RequestChanges',
            label: vi ? 'Yêu cầu bổ sung' : 'Request changes',
            hint: vi ? 'Cần thêm hoặc sửa giấy tờ để xét tiếp.' : 'More or corrected documents are needed.',
          },
          {
            value: 'Reject',
            label: vi ? 'Từ chối' : 'Reject',
            hint: vi ? 'Hồ sơ không đáp ứng yêu cầu.' : 'The submission does not meet requirements.',
          },
        ]
  const selectedOutcome = outcomes.find((outcome) => outcome.value === action)!
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError('')
    if (action === 'Approve' && !certificatesReady) {
      setError(
        vi
          ? 'Hoàn thành đối chiếu nguồn và lưu bằng chứng cho từng chứng chỉ trước khi duyệt L2.'
          : 'Verify the source and save evidence for every certificate before approving L2.',
      )
      return
    }
    if (reason.trim().length < 10 || (action === 'Approve' && (checks.some((v) => !v) || sources.trim().length < 10))) {
      setError(
        vi
          ? 'Ghi lý do ít nhất 10 ký tự. Khi duyệt, hoàn thành đủ kiểm tra và ghi nguồn đối chiếu ít nhất 10 ký tự.'
          : 'Enter a reason of at least 10 characters. Approval also requires every check and at least 10 characters of source notes.',
      )
      return
    }
    setBusy(true)
    try {
      await request(`/api/v1/onboarding/admin/verification/${current.id}/decisions`, {
        method: 'POST',
        body: {
          action,
          reason,
          sourceNotes: sources,
          expectedVersion: current.version,
          documentsChecked: checks[0],
          identityChecked: checks[1],
          scopeChecked: checks[2],
        },
      })
      onSaved()
    } catch (error) {
      setError(
        error instanceof ApiError && error.status === 409
          ? vi
            ? 'Hồ sơ đã thay đổi. Làm mới để kiểm tra quyết định mới nhất.'
            : 'This submission changed. Refresh before making a decision.'
          : certificateError(error, vi),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="verification-review admin-decision-panel"
      noValidate
      onSubmit={(event) => {
        void submit(event)
      }}
      aria-labelledby="admin-decision-title"
    >
      <header>
        <h4 id="admin-decision-title">{vi ? 'Kết quả thẩm định' : 'Review decision'}</h4>
        <p>{vi ? 'Xem tài liệu bên cạnh trước khi ghi nhận.' : 'Review the documents alongside before saving.'}</p>
      </header>
      <fieldset className="onboarding-form-fields" disabled={busy}>
        <fieldset className="admin-decision-options">
          <legend>{vi ? '1. Chọn kết quả' : '1. Choose an outcome'}</legend>
          {outcomes.map((outcome) => (
            <label key={outcome.value} data-selected={action === outcome.value}>
              <input
                type="radio"
                name={`decision-${current.id}`}
                value={outcome.value}
                checked={action === outcome.value}
                onChange={() => {
                  setAction(outcome.value)
                  setError('')
                }}
              />
              <span>
                <strong>{outcome.label}</strong>
                <small>{outcome.hint}</small>
              </span>
            </label>
          ))}
        </fieldset>
        {action === 'Approve' && (
          <fieldset className="verification-checks">
            <legend>
              {vi ? `2. Xác nhận đã kiểm tra (${checksDone}/3)` : `2. Confirm your checks (${checksDone}/3)`}
            </legend>
            {(vi
              ? [
                  'Đã xem tài liệu gốc và đối chiếu nguồn cấp',
                  'Chủ thể trên giấy tờ khớp hồ sơ người bán',
                  current.requestedLevel === 1
                    ? 'Giấy tờ còn hiệu lực, phù hợp loại hình người bán'
                    : 'Chứng nhận còn hiệu lực, phù hợp sản phẩm / thị trường',
                ]
              : [
                  'Originals and issuer sources checked',
                  'Document identity matches the seller',
                  current.requestedLevel === 1
                    ? 'Legal documents are current and appropriate for the seller type'
                    : 'Certificates are current and relevant to the product / market',
                ]
            ).map((label, index) => (
              <label key={label}>
                <input
                  type="checkbox"
                  checked={checks[index]}
                  onChange={(e) => setChecks((v) => v.map((value, i) => (i === index ? e.target.checked : value)))}
                />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
        )}
        <label className="admin-review-field" data-field-size="text">
          <span>
            {vi ? 'Nội dung gửi người bán' : 'Feedback for the seller'} <span aria-hidden="true">*</span>
          </span>
          <textarea
            value={reason}
            maxLength={2000}
            required
            minLength={10}
            rows={3}
            placeholder={vi ? 'Ghi kết quả và lý do cụ thể…' : 'Explain your decision…'}
            onChange={(e) => setReason(e.target.value)}
          />
          <small>
            {vi
              ? 'Người bán sẽ thấy nội dung này. Tối thiểu 10 ký tự.'
              : 'Visible to the seller. At least 10 characters.'}
          </small>
        </label>
        {action === 'Approve' && (
          <label className="admin-review-field" data-field-size="text">
            <span>
              {vi ? 'Nguồn đối chiếu' : 'Verification sources'} <span aria-hidden="true">*</span>
            </span>
            <textarea
              value={sources}
              maxLength={4000}
              required
              minLength={10}
              rows={3}
              placeholder={vi ? 'Link tra cứu, đơn vị cấp và kết quả đối chiếu…' : 'Lookup URL, issuer and findings…'}
              onChange={(e) => setSources(e.target.value)}
            />
            <small>{vi ? 'Ghi chú nội bộ, tối thiểu 10 ký tự.' : 'Internal notes, at least 10 characters.'}</small>
          </label>
        )}
        {action === 'Approve' && !certificatesReady && (
          <p role="status">
            {vi
              ? 'L2 chờ kết quả đối chiếu có bằng chứng cho tất cả chứng chỉ. Kết quả kiểm tra cần được ghi trong 30 ngày gần nhất và còn hiệu lực.'
              : 'L2 requires evidence-backed source reviews for all certificates, checked within the last 30 days and still valid.'}
          </p>
        )}
        {error && <ToastNotice variant="error">{error}</ToastNotice>}
        <div className="admin-decision-footer">
          <p role="status">
            {canSubmit
              ? vi
                ? 'Đã đủ thông tin để ghi nhận.'
                : 'Ready to record your decision.'
              : (vi ? 'Cần hoàn tất: ' : 'Complete: ') +
                [
                  action === 'Approve' && checksDone < 3
                    ? vi
                      ? `${3 - checksDone} mục kiểm tra`
                      : `${3 - checksDone} checks`
                    : '',
                  !reasonReady ? (vi ? 'nội dung gửi người bán' : 'seller feedback') : '',
                  action === 'Approve' && !sourcesReady ? (vi ? 'nguồn đối chiếu' : 'source notes') : '',
                  action === 'Approve' && !certificatesReady
                    ? vi
                      ? 'xác minh chứng nhận'
                      : 'certificate reviews'
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </p>
          <button
            className="verification-decision-button"
            type="submit"
            disabled={busy || !canSubmit}
            data-action={action}
          >
            {busy ? (vi ? 'Đang ghi nhận…' : 'Saving…') : selectedOutcome.label}
          </button>
        </div>
      </fieldset>
    </form>
  )
}
