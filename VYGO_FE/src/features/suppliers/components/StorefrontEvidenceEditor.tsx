import type { StorefrontContent } from '../model/storefrontContent'
import StorefrontMultiLookup from './StorefrontMultiLookup'
import { customerSegmentChoices, servedMarketChoices } from '../model/storefrontExperienceChoices'
import StorefrontExperienceEditor from './StorefrontExperienceEditor'
import StorefrontCapacityEditor from './StorefrontCapacityEditor'
import StorefrontQualityEditor from './StorefrontQualityEditor'

type Props = {
  content: StorefrontContent
  vi: boolean
  onChange: (next: StorefrontContent) => void
  group: 'supply' | 'experience' | 'quality' | 'media'
}
export default function StorefrontEvidenceEditor({ content: c, onChange, vi, group }: Props) {
  const lookup = (key: 'exportMarkets' | 'customerSegments', label: string, maxLength: number) => (
    <div className="form-field" data-field-size="text">
      <label htmlFor={`storefront-${key}`}>{label}</label>
      <StorefrontMultiLookup
        id={`storefront-${key}`}
        label={label}
        value={c[key]}
        vi={vi}
        maxLength={maxLength}
        choices={key === 'exportMarkets' ? servedMarketChoices : customerSegmentChoices}
        placeholder={vi ? 'Tìm và chọn…' : 'Find and select…'}
        onChange={(value) => onChange({ ...c, [key]: value })}
      />
    </div>
  )
  if (group === 'supply')
    return (
      <StorefrontCapacityEditor vi={vi} rows={c.capacities} onChange={(capacities) => onChange({ ...c, capacities })} />
    )
  if (group === 'experience')
    return (
      <div className="sp-extra-fields">
        <div className="sp-subsection-heading">
          <h3>{vi ? 'Kinh nghiệm cung ứng' : 'Supply experience'}</h3>
        </div>
        {lookup(
          'exportMarkets',
          vi ? 'Thị trường đã giao hàng / xuất khẩu' : 'Markets already served / exported to',
          500,
        )}
        {lookup('customerSegments', vi ? 'Nhóm khách hàng từng phục vụ' : 'Customer segments served', 1000)}
        <StorefrontExperienceEditor
          vi={vi}
          rows={c.experiences}
          onChange={(experiences) => onChange({ ...c, experiences })}
        />
        <p className="sp-disclosure">
          {vi
            ? 'Kinh nghiệm do doanh nghiệp tự khai; không thay thế lịch sử giao dịch được ghi nhận trên VYGO.'
            : 'Experience is seller-declared and separate from transactions recorded on VYGO.'}
        </p>
      </div>
    )
  if (group === 'quality')
    return (
      <>
        <StorefrontQualityEditor
          vi={vi}
          rows={c.qualityReports}
          onChange={(qualityReports) => onChange({ ...c, qualityReports })}
        />
        <p className="sp-disclosure">
          {vi
            ? 'Phiếu kiểm nghiệm do doanh nghiệp cung cấp, chưa được VYGO xác minh. Chỉ chia sẻ tài liệu được phép công khai.'
            : 'Reports are supplied by the seller and have not been verified by VYGO. Share only documents approved for public access.'}
        </p>
      </>
    )
  return null
}
