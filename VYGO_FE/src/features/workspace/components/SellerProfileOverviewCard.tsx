import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { catalogMessages } from '../../catalog/i18n/catalogMessages'
import { tagName, type OwnProfile } from '../../suppliers/api/suppliersApi'
import { supplierMessages } from '../../suppliers/i18n/supplierMessages'
import { businessRoles } from '../../suppliers/model/storefrontContent'
import { WorkspaceOverviewCard } from './WorkspaceOverview'

export default function SellerProfileOverviewCard({
  own,
  published,
  drafts,
  productAction,
  productError,
}: {
  own?: OwnProfile | null
  published?: number
  drafts?: number
  productAction: ReactNode
  productError?: string
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const catalog = catalogMessages[locale]
  const supplier = supplierMessages[locale]
  const profile = own?.profile
  const storefront = profile?.storefront
  const number = new Intl.NumberFormat(locale)
  const categories = profile?.categories ?? []
  const markets = profile?.markets?.map((market) => tagName(market, locale)).join(' · ')
  const supplyRole = businessRoles.find(([code]) => code === storefront?.businessRole)?.[vi ? 1 : 2]
  const capacity = profile?.monthlyCapacityTons
  const facts = [
    [vi ? 'Loại hình' : 'Business type', storefront?.legalForm?.trim() || (profile && supplier[profile.sellerType])],
    [vi ? 'Mã số thuế' : 'Tax ID', storefront?.taxId?.trim()],
    [vi ? 'Năm thành lập' : 'Founded in', storefront?.foundedYear?.toString()],
    [vi ? 'Vai trò cung ứng' : 'Supply role', supplyRole],
    [supplier.capacity, capacity != null ? `${number.format(capacity)} ${supplier.tons}` : undefined],
    [supplier.markets, markets || storefront?.exportMarkets?.trim()],
    [vi ? 'Người liên hệ' : 'Contact person', storefront?.contactName?.trim()],
    [vi ? 'Điện thoại' : 'Phone', storefront?.phone?.trim()],
    ['Email', storefront?.email?.trim()],
    ['Website', storefront?.website?.trim()],
  ].filter(([, value]) => value)

  return (
    <WorkspaceOverviewCard title={vi ? 'Hồ sơ' : 'Profile'} icon="document" variant="profile">
      {facts.length > 0 && (
        <dl className="workspace-overview-facts workspace-overview-profile-facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {categories.length > 0 && (
        <div className="workspace-overview-profile-categories">
          <h3>{vi ? 'Ngành hàng' : 'Categories'}</h3>
          <p>{categories.map((category) => tagName(category, locale)).join(', ')}</p>
        </div>
      )}
      <div className="workspace-overview-profile-products">
        <div className="workspace-overview-profile-products-heading">
          <h3>{vi ? 'Sản phẩm' : 'Products'}</h3>
          {productAction}
        </div>
        {profile && (
          <div className="workspace-overview-profile-counts">
            <Link to="/seller/products?status=Published">
              <strong>{published === undefined ? '—' : number.format(published)}</strong>{' '}
              {vi ? 'công khai' : 'published'}
            </Link>
            <Link to="/seller/products?status=Draft">
              <strong>{drafts === undefined ? '—' : number.format(drafts)}</strong> {vi ? 'bản nháp' : 'drafts'}
            </Link>
          </div>
        )}
        {productError && (
          <p role="alert" className="workspace-overview-editor-error">
            {productError}
          </p>
        )}
      </div>
      {own === null && <p className="workspace-overview-note">{catalog.profileRequired}</p>}
      {own?.status === 'Suspended' && <p className="workspace-overview-note">{catalog.storefrontSuspended}</p>}
    </WorkspaceOverviewCard>
  )
}
