import { useState } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { suppliersApi } from '../api/suppliersApi'
import type { PublicVerificationCheck, Supplier, SupplierTrustReport } from '../api/suppliersApi'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import { findCountry } from '../../../shared/data/countries'
import { TrustBadge } from './SupplierCard'
import SupplierFacilityReview from './SupplierFacilityReview'
import '../styles/supplier-trust-report.css'

export default function SupplierTrustReportPanel({
  profile,
  onRefresh,
  headingId = 'trust-report-title',
  embedded = false,
}: {
  profile: Supplier
  onRefresh: (report: SupplierTrustReport) => void
  headingId?: string
  embedded?: boolean
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const report = profile.trustReport
  const l3Scopes = report?.l3Scopes ?? []
  const activeScopes = l3Scopes.filter((s) => s.status === 'Approved')
  const historicalScopes = l3Scopes.filter((s) => s.status !== 'Approved')
  const scopeName = (category: string, country: string) =>
    [
      onboardingMessages[locale].choices.category.find(([code]) => code === category)?.[1] ?? category,
      findCountry(country)?.[locale] ?? country,
    ]
      .filter(Boolean)
      .join(' · ')
  const scopeDescription = (category: string, country: string, scopeText: string) => {
    const prefix = `${category} · ${country}: `
    return category && country && scopeText.startsWith(prefix) ? scopeText.slice(prefix.length) : scopeText
  }
  const scopeStatus = (status: string) =>
    ({
      Expired: vi ? 'Đã hết hiệu lực' : 'Expired',
      Superseded: vi ? 'Đã được thay thế' : 'Replaced',
      Revoked: vi ? 'Đã thu hồi' : 'Revoked',
    })[status] ?? status
  const date = (value: string | null | undefined) =>
    value && Number.isFinite(Date.parse(value))
      ? new Intl.DateTimeFormat(locale, { timeZone: 'UTC' }).format(new Date(value))
      : vi
        ? 'Chưa công bố'
        : 'Not published'
  const title = (check: PublicVerificationCheck) =>
    check.kind === 'Certificate'
      ? check.name
      : check.kind === 'LegalIdentity'
        ? vi
          ? 'Danh tính pháp lý doanh nghiệp'
          : 'Legal business identity'
        : vi
          ? 'Thẩm định giao dịch và tham chiếu'
          : 'Trade and partner verification'
  const method = (check: PublicVerificationCheck) =>
    check.method === 'SourceCrossCheck'
      ? vi
        ? 'Admin đối chiếu nguồn cấp, chủ thể và phạm vi chứng nhận'
        : 'Admin cross-check of issuer records, identity and certificate scope'
      : check.method === 'TwoPersonReview'
        ? vi
          ? 'Thẩm định tham chiếu và phê duyệt bởi hai người khác nhau'
          : 'Reference review and approval by two different people'
        : check.method === 'AdminTradeReview'
          ? vi
            ? 'Admin thẩm định giao dịch và tham chiếu, sau đó phê duyệt ở bước riêng'
            : 'Admin reviewed the trade and partner reference, then approved in a separate step'
          : vi
            ? 'Admin đối chiếu giấy tờ cơ bản, danh tính và phạm vi hồ sơ'
            : 'Admin review of basic documents, identity and submission scope'
  const scope = (check: PublicVerificationCheck) =>
    check.scope?.trim() ||
    (check.kind === 'LegalIdentity'
      ? vi
        ? 'Danh tính doanh nghiệp trong bộ giấy tờ đã duyệt; không xác minh toàn bộ sản phẩm hoặc năng lực.'
        : 'Business identity in the approved documents; does not verify every product or capability.'
      : vi
        ? 'Chưa công bố phạm vi chi tiết; không suy rộng sang cơ sở hoặc sản phẩm khác.'
        : 'Detailed scope is not published; do not extend coverage to other facilities or products.')
  const declared: Record<string, string> = vi
    ? {
        PublicProfile: 'Giới thiệu công khai',
        Products: 'Danh mục và thông số sản phẩm',
        Capacity: 'Sản lượng và năng lực cung ứng',
        Facilities: 'Cơ sở vật chất',
        Markets: 'Thị trường hướng đến',
        Experience: 'Kinh nghiệm cung ứng',
        CommercialTerms: 'Điều kiện thương mại',
        LaboratoryReports: 'Phiếu kiểm nghiệm do Seller công bố',
      }
    : {
        PublicProfile: 'Public introduction',
        Products: 'Product catalog and specifications',
        Capacity: 'Production and supply capacity',
        Facilities: 'Facilities',
        Markets: 'Target markets',
        Experience: 'Supply experience',
        CommercialTerms: 'Commercial terms',
        LaboratoryReports: 'Laboratory reports published by the seller',
      }
  const disclaimer = vi
    ? 'Xác minh thể hiện mức đối chiếu bằng chứng tại thời điểm ghi nhận, không phải bảo lãnh giao dịch, bảo đảm chất lượng hay xác nhận đủ điều kiện xuất khẩu. Chứng nhận chỉ áp dụng cho chủ thể, cơ sở, hoạt động và sản phẩm nêu trong phạm vi đã kiểm tra.'
    : 'Verification describes evidence checks at the recorded time. It does not guarantee a transaction, product quality or export eligibility. Certificates apply only to the entities, facilities, activities and products within the reviewed scope.'
  const privacy = vi
    ? 'Bản gốc giấy tờ, bằng chứng nội bộ, ghi chú Admin và thông tin người tham chiếu không nằm trong bản tóm tắt công khai.'
    : 'Original documents, internal evidence, Admin notes and reference contacts are excluded from the public summary.'
  const shareUrl = () => `${window.location.origin}/suppliers/${encodeURIComponent(profile.id)}#verification`

  async function download() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      // Refresh before exporting so a revoked, expired or unpublished profile is not exported from old UI data.
      const latest = await suppliersApi.trustReport(profile.id, AbortSignal.timeout(15_000))
      onRefresh(latest)
      const { trustReportDocument } = await import('../model/trustReportDocument')
      const blob = await trustReportDocument({
        vi,
        supplierName: latest.supplierName,
        overview: [
          [vi ? 'Cấp xác minh' : 'Verification level', `L${latest.level}`],
          [vi ? 'Thời điểm tạo' : 'Generated at', new Date(latest.generatedAt).toLocaleString(locale)],
          [vi ? 'Hồ sơ công khai' : 'Public profile', shareUrl()],
        ],
        checks: latest.checks.map((check) => {
          const rows: [string, string][] = [
            [vi ? 'Cấp xác minh' : 'Verification level', `L${check.level}`],
            [vi ? 'Phương thức đối chiếu' : 'Review method', method(check)],
            [vi ? 'Chủ thể đã đối chiếu' : 'Reviewed entity', check.subjectName || date(null)],
          ]
          if (check.facilityAddress)
            rows.push([vi ? 'Địa chỉ trong hồ sơ đối chiếu' : 'Address in reviewed record', check.facilityAddress])
          if (check.issuer) rows.push([vi ? 'Đơn vị cấp' : 'Issuer', check.issuer])
          if (check.certificateNumber) rows.push([vi ? 'Số chứng nhận' : 'Certificate number', check.certificateNumber])
          rows.push(
            [vi ? 'Phạm vi áp dụng' : 'Applies to', scope(check)],
            [vi ? 'Ngày ghi nhận' : 'Recorded on', date(check.reviewedAt)],
            [
              vi ? 'Hiệu lực xác minh đến' : 'Verification valid until',
              date(check.validUntil) +
                (!check.validUntil
                  ? `\n${vi ? 'Có thể thay đổi hoặc bị thu hồi khi căn cứ thay đổi.' : 'May change or be revoked when supporting evidence changes.'}`
                  : ''),
            ],
          )
          return { title: title(check), rows }
        }),
        declarations: latest.selfDeclaredFields.map((code) => declared[code] ?? code),
        disclaimer,
        privacy,
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `VYGO-Trust-${profile.id.slice(0, 8)}.docx`
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice(vi ? 'Đã tải bản tóm tắt công khai mới nhất.' : 'Latest public summary downloaded.')
    } catch {
      setError(
        vi
          ? 'Chưa tải được bản tóm tắt. Hồ sơ có thể đã thay đổi hoặc không còn công khai; vui lòng tải lại trang và thử lại.'
          : 'Could not download the summary. The profile may have changed or become unavailable. Reload the page and try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className={`supplier-detail-section sd-verification trust-report${embedded ? ' is-embedded' : ''}`}
      aria-labelledby={embedded ? undefined : headingId}
      aria-label={embedded ? (vi ? 'Kết quả và phạm vi xác minh' : 'Verification results and scope') : undefined}
    >
      {notice && <ToastNotice variant="success">{notice}</ToastNotice>}
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {!embedded && (
        <>
          <div className="sd-section-kicker">
            <span>05 /</span>
            {vi ? 'MINH BẠCH HỒ SƠ' : 'PROFILE TRANSPARENCY'}
          </div>
          <header className="trust-report-heading">
            <div>
              <h2 id={headingId}>{vi ? 'Căn cứ xác minh' : 'What verification is based on'}</h2>
              <p>
                {vi
                  ? 'Đọc kết quả, thời điểm và phạm vi đối chiếu phía sau mỗi cấp hồ sơ.'
                  : 'See the review results, dates and scope behind each profile level.'}
              </p>
            </div>
            <TrustBadge level={report?.level ?? profile.trustLevel} />
          </header>
        </>
      )}
      {!embedded && (
        <div className="trust-report-actions">
          <button type="button" disabled={busy} onClick={() => void download()}>
            <OverviewIcon name="document" size={16} />
            {busy ? (vi ? 'Đang chuẩn bị…' : 'Preparing…') : vi ? 'Tải bản Word (.docx)' : 'Download Word (.docx)'}
          </button>
          <button
            type="button"
            onClick={() => {
              const target = document.getElementById(`${headingId}-facilities`)
              target?.focus({ preventScroll: true })
              target?.scrollIntoView({ block: 'start' })
            }}
          >
            <OverviewIcon name="briefcase" size={16} />
            {vi ? 'C\u01a1 s\u1edf & h\u00ecnh \u1ea3nh' : 'Facilities & media'}
          </button>
        </div>
      )}
      {l3Scopes.length > 0 && (
        <section className="trust-l3-scopes" aria-label={vi ? 'Phạm vi L3' : 'L3 scopes'}>
          <header className="trust-l3-heading">
            <h3>
              <OverviewIcon name="shield" size={18} />
              {vi ? 'Phạm vi xác minh L3' : 'L3 verification scopes'}
            </h3>
            <p>
              {new Intl.NumberFormat(locale).format(activeScopes.length)}{' '}
              {vi ? 'phạm vi còn hiệu lực' : activeScopes.length === 1 ? 'active scope' : 'active scopes'}
            </p>
          </header>
          {activeScopes.length > 0 && (
            <dl className={embedded ? 'trust-l3-list storefront-public-specs' : 'trust-l3-list'}>
              {activeScopes.map((s, i) => (
                <div className="trust-l3-scope" key={i}>
                  <dt>{scopeName(s.category, s.country) || s.scope}</dt>
                  <dd>
                    <span className="trust-l3-expiry">
                      <OverviewIcon name="calendar" size={14} />
                      {vi ? 'Hiệu lực đến ' : 'Valid until '}
                      {date(s.validUntil)}
                    </span>
                    {(s.category || s.country) && <p>{scopeDescription(s.category, s.country, s.scope)}</p>}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {historicalScopes.length > 0 && (
            <details>
              <summary>
                {vi ? 'Lịch sử phạm vi L3' : 'L3 scope history'} ({historicalScopes.length})
              </summary>
              <p>
                {vi
                  ? 'Các phạm vi dưới đây không được tính vào L3 hiện hành.'
                  : 'These scopes do not count toward current L3 verification.'}
              </p>
              {historicalScopes.map((s, i) => (
                <div className="trust-l3-scope" key={i}>
                  <strong>{scopeName(s.category, s.country) || s.scope}</strong>
                  <span>
                    {scopeStatus(s.status)} · {date(s.reviewedAt)} – {date(s.validUntil)}
                  </span>
                </div>
              ))}
            </details>
          )}
        </section>
      )}
      <div className="trust-report-section-heading">
        <h3>
          {embedded
            ? vi
              ? 'Nội dung đã đối chiếu'
              : 'Reviewed information'
            : vi
              ? '1. Kết quả xác minh'
              : '1. Verification results'}
        </h3>
        <span className="trust-source">
          {report?.checks.length ?? 0} {vi ? 'kết quả' : 'results'}
        </span>
      </div>
      {!report?.checks.length && (
        <p className="trust-report-empty">
          {(report?.level ?? profile.trustLevel) === 0
            ? vi
              ? 'Hồ sơ L0 hiện chỉ có thông tin tự khai; chưa có kết quả xác minh được duyệt.'
              : 'This L0 profile contains seller declarations, with no approved verification results.'
            : vi
              ? 'Chưa có kết quả đối chiếu chi tiết được công bố cho cấp hồ sơ này.'
              : 'Detailed public review records are not available for this profile level.'}
        </p>
      )}
      <div className="trust-report-checks">
        {report?.checks.map((check, index) => {
          const scopeRow = (
            <div className="trust-check-scope">
              <dt>{vi ? 'Phạm vi áp dụng' : 'Applies to'}</dt>
              <dd>{scope(check)}</dd>
            </div>
          )
          return (
            <details
              className="trust-check"
              id={`${headingId}-check-${index}`}
              name={embedded ? `${headingId}-checks` : undefined}
              tabIndex={-1}
              key={`${check.kind}-${index}`}
              open={!embedded}
            >
              <summary>
                <span className="trust-check-icon">
                  <OverviewIcon name={check.kind === 'Certificate' ? 'award' : 'shield'} size={20} />
                </span>
                <span className="trust-check-overview">
                  <strong>{title(check)}</strong>
                  <small>
                    {check.kind === 'Certificate'
                      ? [check.certificateNumber, check.issuer].filter(Boolean).join(' · ')
                      : check.subjectName || date(null)}
                  </small>
                </span>
                <span className="trust-check-status">
                  <span hidden={embedded}>
                    <span className="trust-check-level">L{check.level}</span>
                    {vi ? 'Đã đối chiếu' : 'Reviewed'}
                  </span>
                  <small>
                    {check.validUntil
                      ? (vi ? 'Hiệu lực đến ' : 'Valid until ') + date(check.validUntil)
                      : (vi ? 'Ghi nhận ' : 'Recorded ') + date(check.reviewedAt)}
                  </small>
                </span>
                <OverviewIcon name="chevron" size={17} />
              </summary>
              <div className="trust-check-body">
                {!embedded && <p className="trust-check-method">{method(check)}</p>}
                <dl>
                  {embedded && scopeRow}
                  <div>
                    <dt>{vi ? 'Chủ thể đã đối chiếu' : 'Reviewed entity'}</dt>
                    <dd>{check.subjectName || date(null)}</dd>
                  </div>
                  {check.facilityAddress && (
                    <div>
                      <dt>{vi ? 'Địa chỉ trong hồ sơ đối chiếu' : 'Address in reviewed record'}</dt>
                      <dd>{check.facilityAddress}</dd>
                    </div>
                  )}
                  {check.issuer && (
                    <div>
                      <dt>{vi ? 'Đơn vị cấp / Số chứng nhận' : 'Issuer / Certificate number'}</dt>
                      <dd>{[check.issuer, check.certificateNumber].filter(Boolean).join(' · ')}</dd>
                    </div>
                  )}
                  {!embedded && scopeRow}
                  <div>
                    <dt>
                      {check.kind === 'Certificate'
                        ? vi
                          ? 'Đối chiếu ngày'
                          : 'Reviewed on'
                        : vi
                          ? 'Phê duyệt ngày'
                          : 'Approved on'}
                    </dt>
                    <dd>{date(check.reviewedAt)}</dd>
                  </div>
                  <div>
                    <dt>{vi ? 'Hiệu lực xác minh đến' : 'Verification valid until'}</dt>
                    <dd>
                      {date(check.validUntil)}
                      {!check.validUntil && (
                        <small>
                          {vi
                            ? 'Có thể thay đổi hoặc bị thu hồi khi căn cứ thay đổi.'
                            : 'May change or be revoked when supporting evidence changes.'}
                        </small>
                      )}
                    </dd>
                  </div>
                  {embedded && (
                    <div>
                      <dt>{vi ? 'Phương thức đối chiếu' : 'Review method'}</dt>
                      <dd>{method(check)}</dd>
                    </div>
                  )}
                </dl>
              </div>
            </details>
          )
        })}
      </div>
      {!embedded && (
        <>
          <SupplierFacilityReview profile={profile} report={report} headingId={headingId} />
          <div className="trust-declarations">
            <div className="trust-report-section-heading">
              <h3>{vi ? '3. Thông tin tự khai' : '3. Seller declarations'}</h3>
              <span className="trust-source">{vi ? 'Chưa xác minh riêng' : 'Not independently verified'}</span>
            </div>
            <p>
              {vi
                ? 'Những nội dung sau do doanh nghiệp cung cấp. Xem mục 1 và 2 để biết phần nào có căn cứ đối chiếu cụ thể.'
                : 'The seller supplies these details. See sections 1 and 2 for the specific reviewed scope.'}
            </p>
            <ul>
              {(report?.selfDeclaredFields ?? Object.keys(declared)).map((code) => (
                <li key={code}>{declared[code] ?? code}</li>
              ))}
            </ul>
          </div>
          <details className="trust-report-notes">
            <summary>
              {vi ? 'Giới hạn xác minh & quyền riêng tư' : 'Verification limitations & privacy'}
              <OverviewIcon name="chevron" size={16} />
            </summary>
            <footer className="trust-report-footer">
              <p>
                <OverviewIcon name="shield" size={17} />
                {privacy}
              </p>
              <p>{disclaimer}</p>
              {report && (
                <small>
                  {vi ? 'Bản tóm tắt ghi nhận lúc' : 'Summary generated at'}{' '}
                  <time dateTime={report.generatedAt}>{new Date(report.generatedAt).toLocaleString(locale)}</time>.{' '}
                  {vi ? 'Mở liên kết để xem trạng thái hiện tại.' : 'Open the link to see the current status.'}
                </small>
              )}
            </footer>
          </details>
        </>
      )}
      {embedded && (
        <p className="verification-reading-note">
          <OverviewIcon name="info" size={17} />
          <span>
            {vi
              ? 'Năng lực, thị trường và ảnh/video do doanh nghiệp cung cấp. Xem báo cáo đầy đủ để biết phạm vi đã đối chiếu. Xác minh không phải bảo lãnh giao dịch.'
              : 'Capacity, markets and media are supplied by the seller. See the full report for reviewed scope. Verification does not guarantee a transaction.'}
          </span>
        </p>
      )}
    </section>
  )
}
