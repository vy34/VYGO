import type { ReactNode } from 'react'
import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { Locale } from '../../../shared/i18n/messages'
import { tagName } from '../api/suppliersApi'
import type { SaveProfile, SellerType, SupplierFilters } from '../api/suppliersApi'
import type { supplierMessages } from '../i18n/supplierMessages'
import type { StorefrontContent } from '../model/storefrontContent'
import { PROFILE_PANEL } from '../model/sellerProfileForm'
import StorefrontExperienceFields from './StorefrontExperienceFields'
import { StorefrontFields } from './StorefrontSections'

type Update = <Key extends keyof SaveProfile>(field: Key, value: SaveProfile[Key]) => void

type PanelProps = {
  form: SaveProfile
  errors: Record<string, string>
  errorText: (code: string) => string
  update: Update
  hidden: boolean
  vi: boolean
  t: (typeof supplierMessages)['vi']
}

function FieldError({ name, errors, errorText }: { name: string } & Pick<PanelProps, 'errors' | 'errorText'>) {
  if (!errors[name]) return null
  return (
    <span className="field-error" id={`profile-${name}-error`}>
      {errorText(errors[name])}
    </span>
  )
}

function RequiredLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor}>
      <span>{children}</span>
      <span className="form-required" aria-hidden="true">
        *
      </span>
    </label>
  )
}

type ContentFieldsProps = {
  content: StorefrontContent
  onContentChange: (next: StorefrontContent) => void
}

type SelectionPanelProps = Omit<PanelProps, 'update'> & ContentFieldsProps & {
  locale: Locale
  filters: SupplierFilters | null
  onToggle: (field: 'categories' | 'markets', code: string) => void
}

export function SellerGeneralPanel({
  form,
  errors,
  errorText,
  update,
  hidden,
  vi,
  t,
  locale,
  content,
  onContentChange,
}: PanelProps & ContentFieldsProps & { locale: Locale }) {
  return (
    <section
      id={`sp-panel-${PROFILE_PANEL.general}`}
      className="sp-section"
      hidden={hidden}
      aria-labelledby="sp-general-title"
    >
      <header className="sp-section-heading">
        <h2 id="sp-general-title">{vi ? 'Thông tin nhà cung cấp' : 'Supplier information'}</h2>
      </header>
      <div className="profile-form-grid">
        <div className="form-field" data-field-size="text">
          <RequiredLabel htmlFor="profile-name">{t.businessName}</RequiredLabel>
          <input
            id="profile-name"
            value={form.displayName}
            maxLength={200}
            autoComplete="organization"
            required
            aria-invalid={Boolean(errors.displayName)}
            aria-describedby={errors.displayName ? 'profile-displayName-error' : undefined}
            onChange={(event) => update('displayName', event.target.value)}
          />
          <FieldError name="displayName" errors={errors} errorText={errorText} />
        </div>
        <div className="form-field" data-field-size="standard">
          <RequiredLabel htmlFor="profile-type">{t.sellerType}</RequiredLabel>
          <select
            required
            id="profile-type"
            value={form.sellerType}
            onChange={(event) => update('sellerType', event.target.value as SellerType)}
          >
            {(['Farmer', 'Cooperative', 'Company'] as const).map((type) => (
              <option value={type} key={type}>
                {t[type]}
              </option>
            ))}
          </select>
        </div>
        <div className="form-field" data-field-size="standard">
          <RequiredLabel htmlFor="profile-province">{t.province}</RequiredLabel>
          <input
            id="profile-province"
            value={form.province}
            maxLength={100}
            required
            aria-invalid={Boolean(errors.province)}
            aria-describedby={errors.province ? 'profile-province-error' : undefined}
            onChange={(event) => update('province', event.target.value)}
          />
          <FieldError name="province" errors={errors} errorText={errorText} />
        </div>
      </div>
      <StorefrontFields
        content={content}
        onChange={onContentChange}
        vi={vi}
        group="general"
        taxIdError={errors.taxId ? errorText(errors.taxId) : undefined}
      />

      <div className="sp-subsection-heading">
        <h3>{vi ? 'Giới thiệu nhà cung cấp' : 'About your business'}</h3>
      </div>
      <div className="form-field" data-field-size="text">
        <label htmlFor="storefront-tagline">{vi ? 'Câu giới thiệu ngắn' : 'Short introduction'}</label>
        <input
          id="storefront-tagline"
          maxLength={160}
          value={content.tagline}
          aria-describedby="storefront-tagline-hint"
          onChange={(event) => onContentChange({ ...content, tagline: event.target.value })}
        />
        <span className="field-hint" id="storefront-tagline-hint">
          {vi
            ? 'Tối đa 160 ký tự. Hiển thị ngay dưới tên nhà cung cấp.'
            : 'Up to 160 characters. Appears below the supplier name.'}
        </span>
      </div>
      <div className="form-field" data-field-size="text">
        <RequiredLabel htmlFor="profile-description">{t.descriptionVi}</RequiredLabel>
        <textarea
          id="profile-description"
          value={form.descriptionVi}
          rows={5}
          maxLength={2000}
          required
          onChange={(event) => update('descriptionVi', event.target.value)}
          aria-invalid={Boolean(errors.descriptionVi)}
          aria-describedby={errors.descriptionVi ? 'profile-descriptionVi-error' : 'profile-description-hint'}
        />
        <span id="profile-description-hint" className="field-hint">
          {t.descriptionHint}
        </span>
        <FieldError name="descriptionVi" errors={errors} errorText={errorText} />
      </div>
      <div className="sp-character-count">
        {form.descriptionVi.length.toLocaleString(locale)} / {(2000).toLocaleString(locale)}
      </div>
      <div className="form-field" data-field-size="text">
        <label htmlFor="profile-description-en">{t.descriptionEn}</label>
        <textarea
          id="profile-description-en"
          value={form.descriptionEn ?? ''}
          rows={3}
          maxLength={2000}
          onChange={(event) => update('descriptionEn', event.target.value)}
        />
      </div>
    </section>
  )
}

export function SellerContactPanel({
  hidden,
  vi,
  content,
  onContentChange,
}: Pick<PanelProps, 'hidden' | 'vi'> & ContentFieldsProps) {
  return (
    <section
      id={`sp-panel-${PROFILE_PANEL.contact}`}
      className="sp-section"
      hidden={hidden}
      aria-labelledby="sp-contact-title"
    >
      <header className="sp-section-heading">
        <h2 id="sp-contact-title">{vi ? 'Thông tin liên hệ' : 'Contact information'}</h2>
      </header>
      <StorefrontFields content={content} onChange={onContentChange} vi={vi} group="contact" />
    </section>
  )
}

export function SellerSupplyPanel({
  form,
  errors,
  errorText,
  update,
  hidden,
  vi,
  t,
  locale,
  filters,
  onToggle,
  content,
  onContentChange,
}: SelectionPanelProps & Pick<PanelProps, 'update'>) {
  return (
    <section
      id={`sp-panel-${PROFILE_PANEL.supply}`}
      className="sp-section sp-supply-panel"
      hidden={hidden}
      aria-labelledby="sp-supply-title"
    >
      <header className="sp-section-heading">
        <h2 id="sp-supply-title">{vi ? 'Nông sản và năng lực cung ứng' : 'Products and supply capacity'}</h2>
      </header>
      <fieldset
        className="profile-option-group"
        id="profile-categories"
        tabIndex={-1}
        aria-describedby={errors.categories ? 'profile-categories-error' : undefined}
      >
        <legend>
          {t.categories}{' '}
          <span className="form-required" aria-hidden="true">
            *
          </span>
        </legend>
        <div>
          {filters?.categories.map((category) => (
            <label key={category.code}>
              <input
                type="checkbox"
                name="profile-category"
                value={category.code}
                checked={form.categories.includes(category.code)}
                onChange={() => onToggle('categories', category.code)}
              />
              <span>{tagName(category, locale)}</span>
            </label>
          ))}
        </div>
        <FieldError name="categories" errors={errors} errorText={errorText} />
      </fieldset>
      <div className="form-field" data-field-size="short">
        <label htmlFor="profile-capacity">
          {t.capacity} ({t.tons})
        </label>
        <input
          id="profile-capacity"
          type="number"
          min="0.001"
          step="0.001"
          max="1000000000"
          inputMode="decimal"
          value={form.monthlyCapacityTons ?? ''}
          onChange={(event) =>
            update('monthlyCapacityTons', event.target.value === '' ? null : Number(event.target.value))
          }
          aria-invalid={Boolean(errors.monthlyCapacityTons)}
          aria-describedby={errors.monthlyCapacityTons ? 'profile-monthlyCapacityTons-error' : undefined}
        />
        <FieldError name="monthlyCapacityTons" errors={errors} errorText={errorText} />
      </div>
      <StorefrontFields content={content} onChange={onContentChange} vi={vi} group="supply" />
      <Link className="sp-certificate-link" to="/seller/products">
        {vi ? 'Quản lý sản phẩm và quy cách' : 'Manage products and specifications'}
        <OverviewIcon name="arrow" size={16} />
      </Link>
    </section>
  )
}

export function SellerMarketsPanel({
  form,
  errors,
  errorText,
  hidden,
  vi,
  t,
  locale,
  filters,
  onToggle,
  content,
  onContentChange,
}: SelectionPanelProps) {
  return (
    <section
      id={`sp-panel-${PROFILE_PANEL.markets}`}
      className="sp-section"
      hidden={hidden}
      aria-labelledby="sp-markets-title"
    >
      <header className="sp-section-heading">
        <h2 id="sp-markets-title">{vi ? 'Thị trường và điều kiện hợp tác' : 'Markets and trade terms'}</h2>
      </header>
      <fieldset className="profile-option-group">
        <legend>{t.markets}</legend>
        <div>
          {filters?.markets.map((market) => (
            <label key={market.code}>
              <input
                type="checkbox"
                name="profile-market"
                value={market.code}
                checked={form.markets.includes(market.code)}
                onChange={() => onToggle('markets', market.code)}
              />
              <span>{tagName(market, locale)}</span>
            </label>
          ))}
        </div>
        <FieldError name="markets" errors={errors} errorText={errorText} />
      </fieldset>
      <StorefrontExperienceFields content={content} vi={vi} onChange={onContentChange} />

      <div className="sp-subsection-heading">
        <h3>{vi ? 'Điều kiện đặt hàng' : 'Ordering terms'}</h3>
      </div>
      <StorefrontFields content={content} onChange={onContentChange} vi={vi} group="policies" />
    </section>
  )
}
