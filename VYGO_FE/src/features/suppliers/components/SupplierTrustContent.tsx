import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import type { Supplier } from '../api/suppliersApi'
import { businessRoles, emptyStorefront, publicWebUrl, storefrontReportUrl } from '../model/storefrontContent'

export default function SupplierTrustContent({
  profile,
  section,
}: {
  profile: Supplier
  section: 'identity' | 'buying' | 'capacity' | 'experience' | 'quality'
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const c = { ...emptyStorefront(), ...profile.storefront }
  const missing = vi ? 'Chưa khai báo' : 'Not declared'
  const date = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC' })
  const declaration = (
    <p className="supplier-declaration sd-source-label">
      {vi
        ? 'Doanh nghiệp tự khai · Chưa được VYGO xác minh riêng các nội dung này.'
        : 'Seller-declared · These details have not been independently verified by VYGO.'}
    </p>
  )
  const rows = (values: [string, string | number | null | undefined][]) => (
    <dl className="storefront-public-specs">
      {values.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || missing}</dd>
        </div>
      ))}
    </dl>
  )
  if (section === 'identity') {
    const role = businessRoles.find(([code]) => code === c.businessRole)
    return (
      <section className="sd-company-profile" aria-label={vi ? 'Thông tin doanh nghiệp' : 'Business profile'}>
        <h3>{vi ? 'Thông tin doanh nghiệp' : 'Business details'}</h3>
        <dl className="sd-identity-grid">
          {[
            [vi ? 'Năm thành lập' : 'Founded in', c.foundedYear],
            [vi ? 'Loại hình pháp lý' : 'Legal form', c.legalForm],
            [vi ? 'Mã số thuế' : 'Tax ID', c.taxId],
            [vi ? 'Vai trò cung ứng' : 'Supply role', role ? role[vi ? 1 : 2] : ''],
            [vi ? 'Địa chỉ trụ sở / liên hệ' : 'Head office / contact address', c.address],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || missing}</dd>
            </div>
          ))}
        </dl>
        <p className="supplier-declaration">
          {vi
            ? 'Thông tin công khai do doanh nghiệp cung cấp; xem mục Xác minh để biết phạm vi VYGO đã kiểm tra.'
            : 'Public details supplied by the seller; see Verification for the scope reviewed by VYGO.'}{' '}
          <span>
            {vi ? 'Hồ sơ cập nhật' : 'Profile updated'}:{' '}
            <time dateTime={profile.updatedAt}>{new Date(profile.updatedAt).toLocaleDateString(locale)}</time>
          </span>
        </p>
      </section>
    )
  }
  if (section === 'buying')
    return (
      <section className="sd-buying-summary" aria-labelledby="sd-buying-heading">
        <div>
          <span className="sd-section-kicker">{vi ? 'CHUẨN BỊ ĐƠN HÀNG' : 'PLAN YOUR ORDER'}</span>
          <h2 id="sd-buying-heading">{vi ? 'Thông tin trước khi đặt hàng' : 'Before you order'}</h2>
          <p>
            {vi
              ? 'Điều kiện chung để bắt đầu trao đổi; xác nhận lại theo từng sản phẩm và đơn hàng.'
              : 'Starting terms for your discussion; confirm details for each product and order.'}
          </p>
        </div>
        {rows([
          [vi ? 'Đơn tối thiểu' : 'Minimum order', c.minimumOrder],
          [vi ? 'Chuẩn bị hàng' : 'Order lead time', c.leadTime],
          [vi ? 'Gửi mẫu' : 'Samples', c.samples],
          [vi ? 'Đóng gói' : 'Packaging', c.packaging],
        ])}
      </section>
    )
  if (section === 'capacity')
    return c.capacities.length ? (
      <section className="supplier-detail-section sd-profile-section">
        <header className="sd-profile-heading">
          <h2>{vi ? 'Công suất theo nhóm hàng' : 'Capacity by product group'}</h2>
        </header>
        <div className="sd-capacity-grid">
          {c.capacities.map((item, index) => (
            <article key={index} className="sd-capacity-card">
              <h3>{item.productGroup}</h3>
              <p className="sd-capacity-number">
                {item.monthlyTons.toLocaleString(locale)} <small>{vi ? 'tấn/tháng' : 'tons/month'}</small>
              </p>
              {rows([
                [vi ? 'Mùa vụ / có hàng' : 'Season / availability', item.season],
                [vi ? 'Chuẩn bị hàng' : 'Lead time', item.leadTime],
              ])}
            </article>
          ))}
        </div>
        {declaration}
        <p className="supplier-declaration">
          {vi
            ? 'Công suất khai báo không phải số lượng tồn kho hoặc cam kết giao hàng.'
            : 'Declared capacity is not current inventory or a delivery commitment.'}
        </p>
      </section>
    ) : (
      <p className="supplier-declaration">
        {vi
          ? 'Chưa khai báo công suất riêng theo nhóm hàng. Yêu cầu báo giá để xác nhận khả năng đáp ứng.'
          : 'Capacity by product group has not been declared. Request a quote to confirm availability.'}
      </p>
    )
  if (section === 'experience')
    return c.exportMarkets || c.customerSegments || c.experiences.length ? (
      <section className="supplier-detail-section sd-profile-section">
        <header className="sd-profile-heading">
          <h2>{vi ? 'Kinh nghiệm cung ứng' : 'Supply experience'}</h2>
        </header>
        {rows([
          [vi ? 'Thị trường đã giao hàng / xuất khẩu' : 'Markets already served / exported to', c.exportMarkets],
          [vi ? 'Nhóm khách hàng từng phục vụ' : 'Customer segments served', c.customerSegments],
        ])}
        <div className="sd-evidence-list">
          {c.experiences.map((item, index) => (
            <article className="sd-experience-card" key={index}>
              <span className="sd-declared-tag">{vi ? 'Doanh nghiệp tự khai' : 'Seller-declared'}</span>
              <h3>{item.title}</h3>
              <p className="sd-preserve-lines">{item.description}</p>
              {rows([
                [vi ? 'Thị trường' : 'Market', item.market],
                [vi ? 'Ngày giao hàng' : 'Delivered on', item.deliveredOn ? date(item.deliveredOn) : null],
              ])}
              {publicWebUrl(item.evidenceUrl) ? (
                <a href={publicWebUrl(item.evidenceUrl)!} target="_blank" rel="noopener noreferrer">
                  {vi ? 'Xem bằng chứng doanh nghiệp cung cấp' : 'View seller-supplied evidence'} ↗
                </a>
              ) : (
                <p className="supplier-declaration">
                  {vi ? 'Chưa cung cấp bằng chứng công khai.' : 'No public evidence supplied.'}
                </p>
              )}
            </article>
          ))}
        </div>
        {declaration}
      </section>
    ) : null
  return section === 'quality' && c.qualityReports.length ? (
    <section className="supplier-detail-section sd-profile-section">
      <header className="sd-profile-heading">
        <h2>{vi ? 'Kết quả kiểm nghiệm' : 'Laboratory reports'}</h2>
      </header>
      <p className="supplier-declaration">
        {vi
          ? 'Phiếu do doanh nghiệp cung cấp, chưa được VYGO xác minh. Kết quả chỉ áp dụng cho mẫu/lô và chỉ tiêu ghi trên phiếu.'
          : 'Seller-supplied reports, not verified by VYGO. Results apply only to the samples/lots and parameters stated in each report.'}
      </p>
      <div className="sd-evidence-list">
        {c.qualityReports.map((report, index) => (
          <article className="sd-experience-card" key={index}>
            <span className="sd-declared-tag">{vi ? 'Chưa xác minh' : 'Not verified'}</span>
            <h3>{report.name}</h3>
            {rows([
              [vi ? 'Đơn vị kiểm nghiệm' : 'Laboratory', report.laboratory],
              [vi ? 'Sản phẩm / lô / chỉ tiêu' : 'Product / lot / parameters', report.scope],
              [vi ? 'Ngày kiểm nghiệm' : 'Tested on', report.testedOn ? date(report.testedOn) : null],
            ])}
            {(report.assetId || publicWebUrl(report.reportUrl)) && (
              <a
                href={
                  report.assetId ? storefrontReportUrl(profile.id, report.assetId) : publicWebUrl(report.reportUrl)!
                }
                target="_blank"
                rel="noopener noreferrer"
              >
                {vi ? 'Xem phiếu kiểm nghiệm' : 'View laboratory report'} ↗
              </a>
            )}
          </article>
        ))}
      </div>
      <Link to={`/buyer/rfqs/new?seller=${encodeURIComponent(profile.id)}`}>
        {vi ? 'Yêu cầu kiểm nghiệm cho lô hàng của bạn' : 'Request testing for your lot'}
      </Link>
    </section>
  ) : null
}
