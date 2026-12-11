import '../../../shared/styles/page-titles.css'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { tradeApi, tradeError } from '../api/tradeApi'
import type { Matching } from '../api/tradeApi'
import MemberPanel from '../components/MemberPanel'
import { TrustBadge } from '../../suppliers/components/SupplierCard'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import { tradeWorkspaceLabels } from '../../workspace/i18n/workspaceMessages'
import '../styles/trade.css'
import '../styles/matching.css'

const PAGE_SIZE = 5

function MatchingSupplierAvatar({ name, src, rank }: { name: string; src?: string | null; rank: number }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  return (
    <span className="matching-supplier-icon">
      {src && src !== failedSrc ? (
        <img src={src} alt={name} onError={() => setFailedSrc(src)} />
      ) : (
        <span className="matching-supplier-fallback" aria-hidden="true">
          <OverviewIcon name="sprout" size={32} />
          <span>#{String(rank).padStart(2, '0')}</span>
        </span>
      )}
    </span>
  )
}

export default function MatchingPage({ workspace = false }: { workspace?: boolean }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [data, setData] = useState<Matching | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [strictScope, setStrictScope] = useState<boolean | undefined>(undefined)
  const [page, setPage] = useState(1)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    setData(null)
    void tradeApi
      .matching(controller.signal, strictScope)
      .then((result) => {
        if (!controller.signal.aborted) setData(result)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(tradeError(e, vi))
      })
    return () => controller.abort()
  }, [attempt, vi, strictScope])
  const reason = (code: string, value: string) =>
    ({
      Category: vi
        ? `Cùng ngành hàng: ${categoryLabel(value)} (tự khai)`
        : `Matching category: ${categoryLabel(value)} (self-declared)`,
      Trust: vi ? `Đáp ứng cấp xác minh tối thiểu: ${value}` : `Meets minimum trust level: ${value}`,
      L3ScopeMatch: vi
        ? `Đã xác minh giao dịch đúng nhóm hàng và nơi giao: ${value}`
        : `Verified trade for your category and destination: ${value}`,
      L3CategoryMatch: vi
        ? `Đã xác minh cùng nhóm hàng tại thị trường khác: ${value}`
        : `Verified in your category in another market: ${value}`,
      Market: vi ? `Có khai báo thị trường: ${value}` : `Declared market: ${value}`,
      Quantity: vi ? `MOQ và năng lực khai báo phù hợp ${value}` : `Declared MOQ and capacity accommodate ${value}`,
      ReviewedScope: vi ? `Phạm vi Admin đã kiểm tra: ${value}` : `Scope reviewed by Admin: ${value}`,
      CertificateReviewed: vi
        ? `Chứng chỉ có hồ sơ đã duyệt: ${value}`
        : `Certificate with reviewed evidence: ${value}`,
      MemberPriority: vi ? 'Ưu tiên Member trong cùng cấp xác minh' : 'Member priority within the same trust level',
    })[code] ?? value
  const warning = (code: string) =>
    ({
      L3ScopeNotConfirmed: vi
        ? 'Phạm vi L3 chưa được xác nhận phù hợp với nhóm hàng và thị trường bạn cần.'
        : 'L3 coverage for your requested category and destination is unconfirmed.',
      CategorySelfDeclared: vi
        ? 'Ngành hàng và năng lực do Seller khai báo.'
        : 'Category and capacity are declared by the seller.',
      QuantityNotConfirmed: vi
        ? 'Chưa đủ dữ liệu xác nhận số lượng/đơn vị phù hợp; hỏi Seller qua RFQ.'
        : 'Quantity/unit compatibility is unconfirmed; ask the seller via RFQ.',
      RequestedCertificatesNeedScopeReview: vi
        ? 'Chứng chỉ yêu cầu chưa được xác nhận phù hợp với sản phẩm/thị trường này.'
        : 'Requested certificate coverage for this product/market is unconfirmed.',
      DestinationNotMapped: vi
        ? 'Chưa xác định thị trường giao hàng để so sánh.'
        : 'The delivery market could not be mapped for comparison.',
      NotExportEligibility: vi
        ? 'Gợi ý không phải bảo đảm chất lượng hoặc xác nhận đủ điều kiện xuất khẩu.'
        : 'A match does not guarantee quality or export eligibility.',
    })[code] ?? code
  const editNeeds = '/buyer/onboarding?edit=1&next=%2Fbuyer%2Fmatching'
  const loading = !data && !error
  const categoryLabel = (value: string) =>
    onboardingMessages[locale].choices.category.find(([code]) => code === value)?.[1] ?? value
  const categories = (data?.categories ?? (data?.category ? [data.category] : [])).map(categoryLabel)
  const normalize = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
  const filteredItems = (data?.items ?? []).filter((item) =>
    normalize(`${item.name} ${item.province ?? ''}`).includes(normalize(query.trim())),
  )
  const pageCount = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const start = (currentPage - 1) * PAGE_SIZE
  const visibleItems = filteredItems.slice(start, start + PAGE_SIZE)
  return (
    <div className={`matching-page${workspace ? ' buyer-matching' : ''}`}>
      {!workspace && (
        <Link className="matching-back" to="/buyer">
          ← {vi ? 'Khu vực người mua' : 'Buyer workspace'}
        </Link>
      )}
      <header className="matching-heading">
        <div className="matching-intro">
          <h1 className="workspace-page-title">
            <OverviewIcon name="handshake" size={22} />
            {tradeWorkspaceLabels.buyerMatching[locale]}
          </h1>
          <p>
            {vi
              ? 'Khám phá đối tác theo ngành hàng và cấp xác minh, dựa trên nhu cầu bạn đã lưu.'
              : 'Discover partners by category and verification level, based on your saved sourcing needs.'}
          </p>
        </div>
      </header>

      <div className="matching-workspace">
        <aside className="matching-sidebar" aria-label={vi ? 'Nhu cầu tìm nguồn cung' : 'Your sourcing needs'}>
          <section className="matching-needs">
            <div className="matching-sidebar-title">
              <OverviewIcon name="filter" size={18} />
              <h2>{vi ? 'Nhu cầu của bạn' : 'Your sourcing needs'}</h2>
            </div>
            {data ? (
              <div className="matching-criteria">
                <div>
                  <h3>
                    <OverviewIcon name="box" size={15} />
                    {vi ? 'Ngành hàng quan tâm' : 'Product categories'}
                  </h3>
                  <div className="matching-category-tags">
                    {categories.length ? (
                      categories.map((name, index) => <span key={`${name}-${index}`}>{name}</span>)
                    ) : (
                      <span>{vi ? 'Mọi ngành hàng' : 'All categories'}</span>
                    )}
                  </div>
                </div>
                <div className="matching-trust-row">
                  <h3>
                    <OverviewIcon name="shield" size={15} />
                    {vi ? 'Xác minh tối thiểu' : 'Minimum verification'}
                  </h3>
                  <p className="matching-trust-criterion">
                    <strong>
                      {data.minimumLevel > 0
                        ? `${vi ? 'Cấp' : 'Level'} L${data.minimumLevel}+`
                        : vi
                          ? 'Tất cả cấp độ'
                          : 'All levels'}
                    </strong>
                  </p>
                </div>
              </div>
            ) : (
              <p className="matching-sidebar-description">
                {loading
                  ? vi
                    ? 'Đang tải nhu cầu…'
                    : 'Loading preferences…'
                  : vi
                    ? 'Chưa tải được nhu cầu đã lưu.'
                    : 'Saved preferences are unavailable.'}
              </p>
            )}
            <label className="matching-scope-filter">
              <input
                type="checkbox"
                checked={strictScope ?? data?.requireVerifiedL3Scope ?? false}
                onChange={(event) => {
                  setStrictScope(event.target.checked)
                  setPage(1)
                }}
              />
              <span>
                {vi ? 'Chỉ tìm phạm vi L3 khớp nhóm hàng và nơi giao' : 'Only matching L3 categories and destinations'}
              </span>
            </label>
            <p className="matching-sidebar-description">
              {vi
                ? 'Bộ lọc này áp dụng cho lần tìm hiện tại. Lưu lựa chọn mặc định trong nhu cầu của bạn.'
                : 'This filter applies to this search. Save your default in sourcing needs.'}
            </p>
            <Link className="matching-edit-needs" to={editNeeds}>
              <OverviewIcon name="edit" size={15} />
              {vi ? 'Chỉnh sửa nhu cầu' : 'Edit sourcing needs'}
            </Link>
          </section>
          <section className="matching-membership">
            <div className="matching-sidebar-title">
              <span className="matching-plan-icon">
                <OverviewIcon name="award" size={19} />
              </span>
              <h2>{vi ? 'Gói của bạn' : 'Your membership'}</h2>
            </div>
            <MemberPanel />
            <Link className="matching-plan-link" to="/buyer/account">
              {vi ? 'Quản lý gói sử dụng' : 'Manage your plan'}
              <OverviewIcon name="arrow" size={14} />
            </Link>
          </section>
          <p className="matching-sidebar-note">
            <OverviewIcon name="sprout" size={20} />
            <span>{vi ? 'Ươm kết nối. Gặt giá trị.' : 'Rooted in connection.'}</span>
          </p>
        </aside>

        <section className="matching-register" aria-label={vi ? 'Nguồn cung phù hợp' : 'Matching suppliers'}>
          <div className="matching-results-controls">
            <div className="matching-toolbar">
              {!!data?.items.length && (
                <label className="matching-search">
                  <OverviewIcon name="search" size={19} />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value)
                      setPage(1)
                    }}
                    placeholder={vi ? 'Tìm nhà cung cấp, địa phương…' : 'Search suppliers or locations…'}
                    aria-label={vi ? 'Tìm trong các gợi ý đã tải' : 'Search loaded matches'}
                  />
                  <span className="matching-search-end" aria-hidden="true">
                    <OverviewIcon name="search" size={22} />
                  </span>
                </label>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setPage(1)
                  setAttempt((a) => a + 1)
                }}
              >
                <OverviewIcon name="refresh" size={16} />
                {vi ? 'Làm mới' : 'Refresh'}
              </button>
              <span className="matching-ranking">
                <OverviewIcon name="shield" size={15} />
                {vi ? 'Ưu tiên phạm vi L3 phù hợp' : 'Matching L3 scopes first'}
              </span>
            </div>
            {!!categories.length && (
              <div className="matching-active-needs" aria-label={vi ? 'Ngành hàng đã lưu' : 'Saved categories'}>
                {categories.map((name, index) => (
                  <span key={`${name}-${index}`}>{name}</span>
                ))}
              </div>
            )}
            <div className="matching-results-header">
              <h2 className="matching-count" role="status">
                {data ? (
                  <>
                    {vi ? 'Tìm thấy' : 'Found'} <strong>{filteredItems.length}</strong>{' '}
                    {vi ? 'nhà cung cấp phù hợp' : 'matching suppliers'}
                  </>
                ) : loading ? (
                  vi ? (
                    'Đang tìm nguồn cung…'
                  ) : (
                    'Finding suppliers…'
                  )
                ) : (
                  ''
                )}
              </h2>
            </div>
          </div>

          <div className="matching-results-content">
            {error && (
              <div className="matching-feedback" role="alert">
                <span className="matching-empty-icon">
                  <OverviewIcon name="globe" size={30} />
                </span>
                <h3>{vi ? 'Chưa tải được nguồn cung' : 'Could not load suppliers'}</h3>
                <p>{error}</p>
                <div className="matching-state-actions">
                  <button className="matching-primary" type="button" onClick={() => setAttempt((a) => a + 1)}>
                    <OverviewIcon name="refresh" size={16} />
                    {vi ? 'Thử lại' : 'Try again'}
                  </button>
                  <Link className="matching-secondary" to={editNeeds}>
                    {vi ? 'Chỉnh sửa nhu cầu' : 'Edit sourcing needs'}
                  </Link>
                </div>
              </div>
            )}
            {loading && (
              <div className="matching-feedback" role="status">
                <span className="matching-empty-icon">
                  <OverviewIcon name="search" size={30} />
                </span>
                <h3>{vi ? 'Đang tìm nguồn cung phù hợp' : 'Finding suitable suppliers'}</h3>
                <p>
                  {vi
                    ? 'Đang đối chiếu nhu cầu của bạn với các nhà cung cấp công khai.'
                    : 'Comparing your needs with publicly listed suppliers.'}
                </p>
              </div>
            )}
            {data && !data.items.length && (
              <div className="matching-empty">
                <span className="matching-empty-icon">
                  <OverviewIcon name="sprout" size={34} />
                </span>
                <h3>{vi ? 'Mở rộng lựa chọn nguồn cung' : 'Explore more sourcing options'}</h3>
                <p>
                  {vi
                    ? 'Chưa có nhà cung cấp công khai đáp ứng ngành hàng và cấp xác minh bạn chọn. Hãy điều chỉnh nhu cầu hoặc khám phá thêm nguồn cung.'
                    : 'No public suppliers meet your category and verification level yet. Adjust your needs or explore more suppliers.'}
                </p>
                <div className="matching-state-actions">
                  <Link className="matching-primary" to={editNeeds}>
                    <OverviewIcon name="edit" size={16} />
                    {vi ? 'Điều chỉnh nhu cầu' : 'Adjust sourcing needs'}
                  </Link>
                  <Link className="matching-secondary" to="/suppliers">
                    {vi ? 'Xem tất cả nhà cung cấp' : 'Browse all suppliers'}
                    <OverviewIcon name="arrow" size={16} />
                  </Link>
                </div>
              </div>
            )}
            {!!data?.items.length && !filteredItems.length && (
              <div className="matching-feedback" role="status">
                <h3>{vi ? 'Không tìm thấy nhà cung cấp' : 'No suppliers found'}</h3>
                <p>
                  {vi
                    ? 'Thử tên hoặc địa phương khác trong các gợi ý đã tải.'
                    : 'Try another name or location within your loaded matches.'}
                </p>
                <button
                  className="matching-secondary"
                  type="button"
                  onClick={() => {
                    setQuery('')
                    setPage(1)
                  }}
                >
                  {vi ? 'Xóa tìm kiếm' : 'Clear search'}
                </button>
              </div>
            )}
            {!!visibleItems.length && (
              <div className="matching-list" key={`${currentPage}-${query}-${attempt}-${locale}`}>
                {visibleItems.map((item, index) => (
                  <article className="matching-card" key={item.sellerId}>
                    <div className="matching-card-body">
                      <div className="matching-supplier-heading">
                        <MatchingSupplierAvatar name={item.name} src={item.avatarDataUrl} rank={start + index + 1} />
                        <div className="matching-supplier-info">
                          <div className="matching-supplier-kicker">
                            {vi ? 'Nhà cung cấp' : 'Supplier'}
                            <TrustBadge level={item.trustLevel} />
                          </div>
                          <h3>
                            <Link to={`/suppliers/${item.sellerId}`}>{item.name}</Link>
                          </h3>
                          <div className="matching-supplier-meta">
                            {item.province && (
                              <p>
                                <OverviewIcon name="pin" size={14} />
                                {item.province}
                              </p>
                            )}
                          </div>
                          <div className="matching-supplier-tags">
                            {item.reasons
                              .filter((r) => r.code === 'Category')
                              .map((r, i) => (
                                <span key={i}>{categoryLabel(r.value)}</span>
                              ))}
                          </div>
                        </div>
                      </div>
                      <div className="matching-card-side">
                        <div className="matching-card-actions">
                          <Link className="matching-primary" to={`/buyer/rfqs/new?seller=${item.sellerId}`}>
                            <OverviewIcon name="handshake" size={16} />
                            {vi ? 'Lập yêu cầu báo giá' : 'Prepare RFQ'}
                          </Link>
                        </div>
                        {(item.trustLevel === 3 || item.validUntil) && (
                          <div className="matching-card-proof">
                            {item.trustLevel === 3 && (
                              <p className="matching-l3-summary">
                                <Link to={`/suppliers/${item.sellerId}#verification`}>
                                  {item.activeL3ScopeCount ?? 0}{' '}
                                  {vi ? 'phạm vi L3 còn hiệu lực · Xem chi tiết' : 'active L3 scopes · View details'}
                                </Link>
                              </p>
                            )}
                            {item.validUntil && (
                              <p className="matching-validity">
                                <OverviewIcon name="calendar" size={14} />
                                <span>
                                  {vi ? 'Xác minh đến' : 'Verified until'}{' '}
                                  <time dateTime={item.validUntil}>
                                    {new Date(item.validUntil).toLocaleDateString(locale, { timeZone: 'UTC' })}
                                  </time>
                                </span>
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    {!!(item.reasons.length || item.warnings.length) && (
                      <footer className="matching-card-footer">
                        {!!item.reasons.length && (
                          <details className="matching-reason-details">
                            <summary>
                              <span>{vi ? 'Vì sao phù hợp' : 'Why this supplier'}</span>
                              <span className="matching-detail-count">
                                {item.reasons.length} {vi ? 'tiêu chí' : 'criteria'}
                              </span>
                              <OverviewIcon name="chevron" size={13} />
                            </summary>
                            <div className="matching-reasons">
                              <ul>
                                {item.reasons.map((r, i) => (
                                  <li key={i}>
                                    <OverviewIcon name="check" size={14} />
                                    <span>{reason(r.code, r.value)}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </details>
                        )}
                        {!!item.warnings.length && (
                          <details className="matching-notes">
                            <summary>
                              <OverviewIcon name="document" size={15} />
                              <span>{vi ? 'Lưu ý trước khi kết nối' : 'Before you connect'}</span>
                              <span className="matching-notes-count">{item.warnings.length}</span>
                              <OverviewIcon name="chevron" size={13} />
                            </summary>
                            <ul className="matching-warnings">
                              {item.warnings.map((w) => (
                                <li key={w}>{warning(w)}</li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </footer>
                    )}
                  </article>
                ))}
              </div>
            )}
            {!!filteredItems.length && (
              <nav className="matching-pagination" aria-label={vi ? 'Phân trang nhà cung cấp' : 'Supplier pagination'}>
                <span role="status">
                  {vi ? 'Hiển thị' : 'Showing'}{' '}
                  <strong>
                    {start + 1}–{Math.min(start + PAGE_SIZE, filteredItems.length)}
                  </strong>{' '}
                  / {filteredItems.length} {vi ? 'gợi ý' : 'matches'}
                </span>
                {pageCount > 1 && (
                  <div>
                    <button
                      type="button"
                      disabled={currentPage === 1}
                      onClick={() => setPage(currentPage - 1)}
                      aria-label={vi ? 'Trang trước' : 'Previous page'}
                    >
                      <OverviewIcon name="chevron" size={15} />
                    </button>
                    {Array.from({ length: pageCount }, (_, index) => (
                      <button
                        type="button"
                        key={index}
                        aria-label={`${vi ? 'Trang' : 'Page'} ${index + 1}`}
                        aria-current={currentPage === index + 1 ? 'page' : undefined}
                        onClick={() => setPage(index + 1)}
                      >
                        {index + 1}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={currentPage === pageCount}
                      onClick={() => setPage(currentPage + 1)}
                      aria-label={vi ? 'Trang sau' : 'Next page'}
                    >
                      <OverviewIcon name="chevron" size={15} />
                    </button>
                  </div>
                )}
              </nav>
            )}
            {data && data.totalCount > data.limit && !data.advanced && (
              <div className="matching-upgrade">
                <OverviewIcon name="award" size={18} />
                <Link to="/plans">
                  {vi
                    ? 'Dùng thử Member để xem tối đa 20 gợi ý và lý do chi tiết.'
                    : 'Try Member to see up to 20 matches and detailed reasons.'}
                  <OverviewIcon name="arrow" size={15} />
                </Link>
              </div>
            )}
            <footer className="matching-footnote">
              <OverviewIcon name="shield" size={15} />
              <p>
                {vi
                  ? 'Ưu tiên L3 khớp nhóm hàng và nơi giao, tiếp đến cùng nhóm hàng tại thị trường khác, rồi cấp xác minh. Member bổ sung so sánh số lượng và thị trường.'
                  : 'L3 category and destination matches rank first, followed by same-category trade in other markets, then verification level. Member adds quantity and market comparisons.'}
              </p>
            </footer>
          </div>
        </section>
      </div>
    </div>
  )
}
