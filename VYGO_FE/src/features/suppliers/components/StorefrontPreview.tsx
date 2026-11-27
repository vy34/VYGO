import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { supplierMessages } from '../../../shared/i18n/supplierMessages'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { TrustBadge } from './SupplierCard'
import { tagName } from '../api/suppliersApi'
import type { SaveProfile, SupplierTag } from '../api/suppliersApi'
import { businessRoles, type StorefrontContent } from '../model/storefrontContent'

type Props = {
  form: SaveProfile
  content: StorefrontContent
  trustLevel: number
  categories: SupplierTag[]
  markets: SupplierTag[]
}

export default function StorefrontPreview({ form, content, trustLevel, categories, markets }: Props) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const t = supplierMessages[locale]
  const name = form.displayName.trim() || (vi ? 'Tên gian hàng của bạn' : 'Your storefront name')
  const description = (locale === 'en' && form.descriptionEn?.trim()) || form.descriptionVi.trim()

  return (
    <section className={`sp-preview sp-theme-${content.theme}`} aria-labelledby="storefront-preview-title">
      <header>
        <span className="sp-eyebrow" id="storefront-preview-title">
          {vi ? 'GÓC NHÌN NGƯỜI MUA' : 'BUYER’S VIEW'}
        </span>
        <span>
          <OverviewIcon name="eye" size={14} />
          {vi ? 'Xem trước' : 'Preview'}
        </span>
      </header>
      <div className={`sp-preview-cover${content.coverDataUrl ? '' : ' is-empty'}`}>
        {content.coverDataUrl ? (
          <img src={content.coverDataUrl} alt={vi ? 'Ảnh bìa gian hàng' : 'Storefront cover'} />
        ) : (
          <OverviewIcon name="sprout" size={40} />
        )}
      </div>
      <div className="sp-preview-content">
        <div className="sp-preview-identity">
          <span className="sp-monogram" aria-hidden="true">
            {form.avatarDataUrl ? <img src={form.avatarDataUrl} alt="" /> : name.charAt(0).toLocaleUpperCase(locale)}
          </span>
          <div>
            <span className="sp-preview-type">{t[form.sellerType]}</span>
            <h2>{name}</h2>
            <p className="sp-preview-location">
              <OverviewIcon name="pin" size={13} />
              {form.province.trim() || (vi ? 'Tỉnh / thành của bạn' : 'Your province / city')}
            </p>
          </div>
        </div>
        <TrustBadge level={trustLevel} />
        {content.tagline.trim() && <p className="sp-preview-tagline">{content.tagline}</p>}
        <section className="sp-preview-section">
          <h3>{vi ? 'Giới thiệu' : 'About'}</h3>
          <p className={`sp-preview-story${description ? '' : ' is-placeholder'}`}>
            {description || (vi ? 'Câu chuyện nông sản của bạn sẽ xuất hiện tại đây.' : 'Your story will appear here.')}
          </p>
        </section>
        {categories.length > 0 && (
          <section className="sp-preview-section">
            <h3>{t.productGroups}</h3>
            <div className="sp-preview-tags">
              {categories.map((category) => (
                <span key={category.code}>{tagName(category, locale)}</span>
              ))}
            </div>
          </section>
        )}
        <dl className="sp-preview-facts">
          {content.taxId && (
            <div>
              <dt>{vi ? 'Mã số thuế' : 'Tax ID'}</dt>
              <dd>{content.taxId}</dd>
            </div>
          )}
          {content.businessRole && (
            <div>
              <dt>{vi ? 'Vai trò cung ứng' : 'Supply role'}</dt>
              <dd>{businessRoles.find(([code]) => code === content.businessRole)?.[vi ? 1 : 2]}</dd>
            </div>
          )}
          {content.minimumOrder && (
            <div>
              <dt>{vi ? 'Đơn tối thiểu' : 'Minimum order'}</dt>
              <dd>{content.minimumOrder}</dd>
            </div>
          )}
          {content.leadTime && (
            <div>
              <dt>{vi ? 'Chuẩn bị hàng' : 'Lead time'}</dt>
              <dd>{content.leadTime}</dd>
            </div>
          )}
          {content.exportMarkets && (
            <div>
              <dt>{vi ? 'Thị trường đã giao hàng' : 'Markets already served'}</dt>
              <dd>{content.exportMarkets}</dd>
            </div>
          )}
          <div>
            <dt>
              <OverviewIcon name="box" size={15} />
              {t.capacity}
            </dt>
            <dd>
              {form.monthlyCapacityTons !== null ? (
                <>
                  {form.monthlyCapacityTons.toLocaleString(locale)} <small>{t.tons}</small>
                </>
              ) : (
                t.notDeclared
              )}
            </dd>
          </div>
          <div>
            <dt>
              <OverviewIcon name="globe" size={15} />
              {t.markets}
            </dt>
            <dd>{markets.map((market) => tagName(market, locale)).join(' · ') || t.noMarket}</dd>
          </div>
        </dl>
        {content.gallery.length > 0 && (
          <section className="sp-preview-section">
            <h3>{vi ? 'Hình ảnh thực tế' : 'Business photos'}</h3>
            <div className="sp-preview-gallery">
              {content.gallery.slice(0, 3).map((photo, index) => (
                <img
                  key={index}
                  src={photo.dataUrl}
                  alt={photo.caption || (vi ? `Ảnh thực tế ${index + 1}` : `Business photo ${index + 1}`)}
                  loading="lazy"
                />
              ))}
            </div>
          </section>
        )}
      </div>
      <footer>
        <span className="sp-preview-live-dot" />
        {vi ? 'Bản xem trước · Cập nhật khi bạn nhập' : 'Preview · Updates as you type'}
      </footer>
    </section>
  )
}
