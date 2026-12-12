import type { StorefrontContent } from '../model/storefrontContent'
import StorefrontMultiLookup from './StorefrontMultiLookup'
import { customerSegmentChoices, servedMarketChoices } from '../model/storefrontExperienceChoices'

type Props = {
  content: StorefrontContent
  vi: boolean
  onChange: (next: StorefrontContent) => void
}
export default function StorefrontExperienceFields({ content, onChange, vi }: Props) {
  const lookup = (key: 'exportMarkets' | 'customerSegments', label: string, maxLength: number) => (
    <div className="form-field" data-field-size="text">
      <label htmlFor={`storefront-${key}`}>{label}</label>
      <StorefrontMultiLookup
        id={`storefront-${key}`}
        label={label}
        value={content[key]}
        vi={vi}
        maxLength={maxLength}
        choices={key === 'exportMarkets' ? servedMarketChoices : customerSegmentChoices}
        placeholder={vi ? 'Tìm và chọn…' : 'Find and select…'}
        onChange={(value) => onChange({ ...content, [key]: value })}
      />
    </div>
  )
  return (
    <div className="sp-extra-fields">
      <div className="sp-subsection-heading">
        <h3>{vi ? 'Thị trường và khách hàng đã phục vụ' : 'Markets and customers served'}</h3>
      </div>
      {lookup('exportMarkets', vi ? 'Thị trường đã giao hàng / xuất khẩu' : 'Markets already served / exported to', 500)}
      {lookup('customerSegments', vi ? 'Nhóm khách hàng từng phục vụ' : 'Customer segments served', 1000)}
    </div>
  )
}
