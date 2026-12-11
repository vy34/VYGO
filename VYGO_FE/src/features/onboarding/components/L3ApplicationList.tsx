import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'
import { l3States } from '../api/l3Api'
import type { L3Page, L3Row } from '../api/l3Api'

export type L3VisibleRow = L3Row & { simulated: boolean }

type Props = {
  list: L3Page
  rows: L3VisibleRow[]
  selectedId: string | undefined
  admin: boolean
  busy: boolean
  loading: boolean
  vi: boolean
  locale: string
  canClaim: boolean
  claimReady: boolean
  search: string
  onSearch: (value: string) => void
  statusFilter: string
  onStatusFilter: (value: string) => void
  page: number
  onPage: (delta: -1 | 1) => void
  onClaim: (row: L3Row) => void
  onOpen: (id: string) => void
  stateText: (state: string) => string
  previewStateText: string
}

/** Searchable, filterable page of L3 applications with pagination. */
export default function L3ApplicationList({
  list,
  rows,
  selectedId,
  admin,
  busy,
  loading,
  vi,
  locale,
  canClaim,
  claimReady,
  search,
  onSearch,
  statusFilter,
  onStatusFilter,
  page,
  onPage,
  onClaim,
  onOpen,
  stateText,
  previewStateText,
}: Props) {
  const expiryLabel = vi ? 'Ngày hết hạn' : 'Expiry date'
  const paged = list.totalCount > list.pageSize
  return (
    <>
      {!list.items.length && (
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
      {list.items.length > 0 && (
        <div className="l3-records">
          <div className="l3-records-tools">
            <label className="l3-search">
              <OverviewIcon name="search" size={18} />
              <input
                type="search"
                maxLength={200}
                value={search}
                onChange={(event) => onSearch(event.target.value)}
                aria-label={vi ? 'Tìm theo tên doanh nghiệp' : 'Search by company name'}
                placeholder={vi ? 'Tìm doanh nghiệp…' : 'Search companies…'}
              />
            </label>
            <label className="l3-status-filter">
              <OverviewIcon name="filter" size={17} />
              <select
                value={statusFilter}
                onChange={(event) => onStatusFilter(event.target.value)}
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
          {paged && (
            <p className="l3-page-filter-note">
              {vi ? 'Tìm kiếm và bộ lọc áp dụng cho trang hiện tại.' : 'Search and filters apply to the current page.'}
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
            {rows.map((row) => (
              <li key={row.id} className={selectedId === row.id ? 'is-selected' : undefined}>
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
                        <time dateTime={row.validUntil}>{formatCalendarDate(row.validUntil.slice(0, 10), 'vi')}</time>
                      </>
                    )}
                  </div>
                )}
                <div className="l3-actions">
                  {admin && row.state === 'Submitted' && canClaim && (
                    <button disabled={busy || !claimReady} onClick={() => onClaim(row)}>
                      {vi ? 'Nhận thẩm định' : 'Claim review'}
                    </button>
                  )}
                  <button disabled={busy} aria-expanded={selectedId === row.id} onClick={() => onOpen(row.id)}>
                    {vi ? 'Xem hồ sơ' : 'Open application'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {!rows.length && (
            <div className="l3-filter-empty" role="status">
              <OverviewIcon name="search" size={26} />
              <strong>{vi ? 'Không tìm thấy hồ sơ phù hợp' : 'No matching applications'}</strong>
              <p>{vi ? 'Thử tên doanh nghiệp hoặc trạng thái khác.' : 'Try a different company name or status.'}</p>
              <button
                type="button"
                onClick={() => {
                  onSearch('')
                  onStatusFilter('all')
                }}
              >
                {vi ? 'Xóa bộ lọc' : 'Clear filters'}
              </button>
            </div>
          )}
        </div>
      )}
      {paged && (
        <nav className="l3-actions" aria-label={vi ? 'Phân trang hồ sơ L3' : 'L3 application pages'}>
          <button disabled={page === 1 || busy || loading} onClick={() => onPage(-1)}>
            {vi ? 'Trước' : 'Previous'}
          </button>
          <span>
            {page} / {Math.ceil(list.totalCount / list.pageSize)}
          </span>
          <button disabled={page * list.pageSize >= list.totalCount || busy || loading} onClick={() => onPage(1)}>
            {vi ? 'Sau' : 'Next'}
          </button>
        </nav>
      )}
    </>
  )
}
