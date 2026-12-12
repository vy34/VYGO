import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { normalizeTableSearch } from '../../../shared/components/tables/tableSearch'
import FilterableTable from '../../../shared/components/tables/FilterableTable'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../../auth/providers/AuthProvider'
import SellerCertificateDialog from '../../onboarding/components/SellerCertificateDialog'
import { completeOnboarding, onboardingError, saveRemoteDraft } from '../../onboarding/api/onboardingApi'
import {
  readSellerOnboarding,
  saveSellerOnboarding,
  sellerDraftId,
  sellerVerificationLevel,
} from '../../onboarding/model/sellerOnboarding'
import type { SellerCertificate } from '../../onboarding/model/sellerOnboarding'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { sellerOnboardingMessages } from '../../onboarding/i18n/sellerOnboardingMessages'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../../onboarding/styles/seller-onboarding.css'
import type { VerificationCase } from '../../onboarding/api/onboardingApi'
import { canSubmitCertificate, certificateState, certificateStates } from '../model/certificateRegister'
import type { CertificateState } from '../model/certificateRegister'
import CertificateReviewDetails from './CertificateReviewDetails'

export default function StorefrontCertificateEditor({
  vi,
  cases,
  loading,
  loadError,
  onRefresh,
  onSubmitted,
}: {
  vi: boolean
  cases: VerificationCase[]
  loading: boolean
  loadError: boolean
  onRefresh: () => void
  onSubmitted: () => void
}) {
  const { user } = useAuth()
  const { locale } = useLocale()
  const [draft, setDraft] = useState(() => (user ? readSellerOnboarding(user) : null))
  const [certificate, setCertificate] = useState<SellerCertificate | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [columnFilters, setColumnFilters] = useState<Record<number, string>>({})
  const [filter, setFilter] = useState<CertificateState | 'all'>('all')
  const [detailId, setDetailId] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  if (!user || !draft) return null
  const owner = user
  const current = draft
  const library = [...current.certificates]
  for (const record of [...cases].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))) {
    if (record.requestedLevel === 2)
      for (const item of record.snapshot.certificates) {
        if (!library.some((c) => c.id === item.id)) library.push(item)
      }
  }
  const rows = library.map((c) => ({ certificate: c, state: certificateState(c, cases, now) }))
  const visible = rows.filter(
    (row) =>
      (filter === 'all' ? row.state !== 'withdrawn' : row.state === filter) &&
      [
        row.certificate.name + ' ' + row.certificate.number,
        row.certificate.issuer,
        certificateStates[row.state][vi ? 0 : 1],
      ].every((text, index) =>
        normalizeTableSearch(text).includes(normalizeTableSearch(columnFilters[[1, 2, 4][index]] ?? '')),
      ),
  )
  const eligible = visible.filter(
    (row) => current.certificates.some((c) => c.id === row.certificate.id) && canSubmitCertificate(row.state),
  )
  const selected = rows
    .filter(
      (row) =>
        selectedIds.includes(row.certificate.id) &&
        canSubmitCertificate(row.state) &&
        current.certificates.some((c) => c.id === row.certificate.id),
    )
    .map((row) => row.certificate)
  const allSelected = eligible.length > 0 && eligible.every((row) => selectedIds.includes(row.certificate.id))
  const selectionLocked = busy || loading || loadError
  const detail = rows.find((row) => row.certificate.id === detailId)
  const active =
    visible.find((row) => row.certificate.id === activeId) ??
    (selected.length === 1 ? visible.find((row) => row.certificate.id === selected[0].id) : undefined)
  const canEditActive =
    !!active && canSubmitCertificate(active.state) && current.certificates.some((c) => c.id === active.certificate.id)

  function updateVersion(value: SellerCertificate) {
    setCertificate({ ...value, id: sellerDraftId(), file: value.file ? { ...value.file } : null })
  }

  function select(ids: string[]) {
    setSelectedIds(ids)
    setConfirmed(false)
    setMessage('')
  }

  function add() {
    setCertificate({ id: sellerDraftId(), name: '', number: '', issuer: '', scope: '', expiry: '', file: null })
  }

  async function save(value: SellerCertificate) {
    const certificates = current.certificates.some((c) => c.id === value.id)
      ? current.certificates.map((c) => (c.id === value.id ? value : c))
      : [...current.certificates, value]
    const next = { ...current, certificates, declaration: false }
    next.requestedLevel = sellerVerificationLevel(next)
    setDraft(next)
    saveSellerOnboarding(owner, next)
    setCertificate(null)
    setConfirmed(false)
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await saveRemoteDraft(owner.id, 'Seller', next)
      setMessage(
        vi
          ? 'Đã lưu bản nháp. Xác nhận và gửi thẩm định khi sẵn sàng.'
          : 'Draft saved. Confirm and submit for review when ready.',
      )
    } catch (error) {
      setError(onboardingError(error, vi))
    } finally {
      setBusy(false)
    }
  }

  async function submit() {
    if (!confirmed || selectionLocked || !selected.length) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await completeOnboarding(
        owner.id,
        'Seller',
        { ...current, declaration: true },
        selected.map((c) => c.id),
      )
      const saved = result.onboarding.draft as typeof current
      saveSellerOnboarding(owner, saved)
      setDraft(saved)
      setConfirmed(false)
      setSelectedIds([])
      setFilter('all')
      setMessage(
        vi
          ? `Đã gửi ${selected.length} chứng nhận thẩm định.`
          : `${selected.length} certificates submitted for review.`,
      )
      onSubmitted()
    } catch (error) {
      setError(onboardingError(error, vi))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="sp-certificate-editor">
        <div
          className="sp-certificate-filters"
          aria-label={vi ? 'Lọc trạng thái chứng nhận' : 'Filter certificate status'}
        >
          {(['all', ...Object.keys(certificateStates)] as ('all' | CertificateState)[])
            .filter(
              (key) =>
                !['expired', 'revoked', 'superseded', 'withdrawn'].includes(key) ||
                rows.some((row) => row.state === key),
            )
            .map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={filter === key}
                onClick={() => {
                  setFilter(key)
                  select([])
                }}
              >
                {key === 'all' ? (vi ? 'Tất cả' : 'All') : certificateStates[key][vi ? 0 : 1]}
                <span>
                  {rows.filter((row) => (key === 'all' ? row.state !== 'withdrawn' : row.state === key)).length}
                </span>
              </button>
            ))}
        </div>
        {loading && <p role="status">{vi ? 'Đang cập nhật trạng thái…' : 'Updating statuses…'}</p>}
        {loadError && (
          <ToastNotice variant="error">
            {vi
              ? 'Chưa tải được trạng thái. Vui lòng thử lại trước khi gửi.'
              : 'Could not load statuses. Retry before submitting.'}
          </ToastNotice>
        )}
        <div className="sp-certificate-register">
          <div className="sp-certificate-toolbar" aria-label={vi ? 'Thao tác chứng nhận' : 'Certificate actions'}>
            <button type="button" disabled={busy || current.certificates.length >= 30} onClick={add}>
              <OverviewIcon name="plus" size={17} />
              {vi ? 'Thêm chứng nhận' : 'Add certificate'}
            </button>
            <button
              type="button"
              disabled={!active}
              onClick={() => {
                if (active) setDetailId(active.certificate.id)
              }}
            >
              <OverviewIcon name="eye" size={17} />
              {vi ? 'Xem hồ sơ' : 'View details'}
            </button>
            <button
              type="button"
              disabled={selectionLocked || !canEditActive}
              onClick={() => {
                if (active) setCertificate(active.certificate)
              }}
            >
              <OverviewIcon name="edit" size={17} />
              {vi ? 'Chỉnh sửa' : 'Edit'}
            </button>
            <button
              type="button"
              disabled={
                selectionLocked ||
                !active ||
                active.state === 'pending' ||
                canEditActive ||
                current.certificates.length >= 30
              }
              onClick={() => {
                if (active) updateVersion(active.certificate)
              }}
            >
              <OverviewIcon name="document" size={17} />
              {vi ? 'Cập nhật bản mới' : 'Create new version'}
            </button>
            <span className="sp-certificate-count">
              {vi ? `${visible.length} chứng nhận` : `${visible.length} certificates`}
            </span>
            <button type="button" disabled={busy || loading} onClick={onRefresh}>
              <OverviewIcon name="refresh" size={17} />
              {vi ? 'Làm mới' : 'Refresh'}
            </button>
          </div>
          <div className="sp-certificate-table-wrap">
            <FilterableTable
              vi={vi}
              searchableColumns={[1, 2, 4]}
              filters={columnFilters}
              manualFiltering
              onFiltersChange={(value) => {
                setColumnFilters(value)
                select([])
                setActiveId(null)
              }}
              className="sp-certificate-table"
            >
              <caption className="sr-only">
                {vi ? 'Chọn chứng nhận gửi thẩm định' : 'Select certificates for review'}
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    <input
                      type="checkbox"
                      aria-label={vi ? 'Chọn tất cả chứng nhận có thể gửi' : 'Select all eligible certificates'}
                      checked={allSelected}
                      ref={(element) => {
                        if (element)
                          element.indeterminate =
                            eligible.some((row) => selectedIds.includes(row.certificate.id)) && !allSelected
                      }}
                      disabled={selectionLocked || !eligible.length}
                      onChange={(e) => select(e.target.checked ? eligible.map((row) => row.certificate.id) : [])}
                    />
                  </th>
                  <th scope="col">{vi ? 'Chứng nhận' : 'Certificate'}</th>
                  <th scope="col">{vi ? 'Tổ chức cấp' : 'Issuer'}</th>
                  <th scope="col">{vi ? 'Ngày hết hạn' : 'Expiry date'}</th>
                  <th scope="col">{vi ? 'Trạng thái' : 'Status'}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(({ certificate: c, state }) => (
                  <tr
                    key={c.id}
                    tabIndex={0}
                    aria-selected={active?.certificate.id === c.id}
                    className={`${selected.some((item) => item.id === c.id) ? 'is-selected ' : ''}${active?.certificate.id === c.id ? 'is-active' : ''}`}
                    onClick={() => setActiveId(c.id)}
                    onFocus={() => setActiveId(c.id)}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault()
                        setActiveId(c.id)
                      }
                    }}
                  >
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${vi ? 'Chọn' : 'Select'} ${c.name}`}
                        checked={selected.some((item) => item.id === c.id)}
                        disabled={selectionLocked || !eligible.some((row) => row.certificate.id === c.id)}
                        onChange={(e) =>
                          select(e.target.checked ? [...selectedIds, c.id] : selectedIds.filter((id) => id !== c.id))
                        }
                      />
                    </td>
                    <td>
                      <button type="button" className="sp-certificate-name" onClick={() => setDetailId(c.id)}>
                        <OverviewIcon name="award" size={22} />
                        <span>
                          <strong>{c.name}</strong>
                          <small>{c.number || '—'}</small>
                        </span>
                      </button>
                    </td>
                    <td>{c.issuer || '—'}</td>
                    <td>
                      {c.noExpiry
                        ? vi
                          ? 'Không ghi ngày hết hạn'
                          : 'No expiry stated'
                        : formatCalendarDate(c.expiry, locale) || '—'}
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`sp-certificate-status is-${state}`}
                        onClick={() => setDetailId(c.id)}
                      >
                        {certificateStates[state][vi ? 0 : 1]}
                      </button>
                    </td>
                  </tr>
                ))}
                {!visible.length && (
                  <tr>
                    <td colSpan={5} className="sp-certificate-table-empty">
                      {vi ? 'Không có chứng nhận trong danh sách này.' : 'No certificates in this list.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </FilterableTable>
          </div>
        </div>
        {selected.length > 0 && (
          <>
            <div className="sp-credential-submit">
              <div>
                <strong className="sp-certificate-selection-count">
                  {vi ? `Đã chọn ${selected.length} chứng nhận` : `${selected.length} certificates selected`}
                </strong>
                <label className="sp-credential-confirm">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    disabled={selectionLocked}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  <span>{sellerOnboardingMessages[locale].declaration}</span>
                </label>
              </div>
              <button
                type="button"
                className="button"
                disabled={selectionLocked || !confirmed}
                onClick={() => {
                  void submit()
                }}
              >
                {busy
                  ? vi
                    ? 'Đang lưu…'
                    : 'Saving…'
                  : vi
                    ? `Gửi thẩm định (${selected.length})`
                    : `Submit for review (${selected.length})`}
                <OverviewIcon name="arrow" size={16} />
              </button>
            </div>
          </>
        )}
      </div>
      {detail &&
        createPortal(
          <div className="seller-onboarding sp-certificate-modal-scope" onSubmit={(event) => event.stopPropagation()}>
            <CertificateReviewDetails
              key={detail.certificate.id}
              certificate={detail.certificate}
              state={detail.state}
              cases={cases}
              userId={owner.id}
              onClose={() => setDetailId(null)}
            />
          </div>,
          document.body,
        )}
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {message && <ToastNotice variant="success">{message}</ToastNotice>}
      {certificate &&
        createPortal(
          <div className="seller-onboarding sp-certificate-modal-scope" onSubmit={(event) => event.stopPropagation()}>
            <SellerCertificateDialog
              key={certificate.id}
              initial={certificate}
              userId={owner.id}
              editing={current.certificates.some((c) => c.id === certificate.id)}
              onClose={() => setCertificate(null)}
              onSave={(value) => {
                void save(value)
              }}
              onStorageError={() =>
                setError(vi ? 'Không lưu được tệp. Vui lòng thử lại.' : 'Could not save the file. Please retry.')
              }
            />
          </div>,
          document.body,
        )}
    </>
  )
}
