import type { ReactNode } from 'react'
import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { Locale } from '../../../shared/i18n/messages'
import { tagName } from '../api/suppliersApi'
import type { SaveProfile, SellerType, SupplierFilters } from '../api/suppliersApi'
import type { supplierMessages } from '../i18n/supplierMessages'
import type { StorefrontContent } from '../model/storefrontContent'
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

/** Panel 01: business name, seller type, province, capacity, contacts and video. */
export function SellerIdentityPanel({
  form,
  errors,
  errorText,
  update,
  hidden,
  vi,
  t,
  content,
  onContentChange,
  video,
}: PanelProps & { content: StorefrontContent; onContentChange: (next: StorefrontContent) => void; video: ReactNode }) {
  return (
    <section id="sp-panel-0" className="sp-section" hidden={hidden} aria-labelledby="sp-identity-title">
      <header className="sp-section-heading">
        <span>01</span>
        <div>
          <h2 id="sp-identity-title">{vi ? 'Dấu ấn gian hàng' : 'Your business identity'}</h2>
        </div>
        <OverviewIcon name="briefcase" size={21} />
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
      </div>
      <div className="sp-subsection-heading">
        <h3>{vi ? 'Hiện diện rõ ràng, kết nối dễ dàng' : 'Easy to find. Easy to reach.'}</h3>
      </div>
      <StorefrontFields content={content} onChange={onContentChange} vi={vi} group="contact" />
      {video}
    </section>
  )
}

/** Panel 02: Vietnamese and English business descriptions. */
export function SellerStoryPanel({
  form,
  errors,
  errorText,
  update,
  hidden,
  vi,
  t,
  locale,
}: PanelProps & { locale: Locale }) {
  return (
    <section id="sp-panel-1" className="sp-section" hidden={hidden} aria-labelledby="sp-story-title">
      <header className="sp-section-heading">
        <span>02</span>
        <div>
          <h2 id="sp-story-title">{vi ? 'Câu chuyện & thế mạnh' : 'Your story & strengths'}</h2>
          <p>
            {vi
              ? 'Chia sẻ về nông sản, vùng trồng và điều làm bạn khác biệt.'
              : 'Share your products, growing regions and what makes you distinct.'}
          </p>
        </div>
        <OverviewIcon name="sprout" size={21} />
      </header>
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
      <div className="sp-character-count">{form.descriptionVi.length.toLocaleString(locale)} / 2.000</div>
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

/** Panel 03: product categories, target markets and trade policies. */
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
}: Omit<PanelProps, 'update'> & {
  locale: Locale
  filters: SupplierFilters | null
  onToggle: (field: 'categories' | 'markets', code: string) => void
  content: StorefrontContent
  onContentChange: (next: StorefrontContent) => void
}) {
  return (
    <section id="sp-panel-2" className="sp-section" hidden={hidden} aria-labelledby="sp-reach-title">
      <header className="sp-section-heading">
        <span>03</span>
        <div>
          <h2 id="sp-reach-title">{vi ? 'Nông sản & thị trường' : 'Products & markets'}</h2>
          <p>{vi ? 'Giúp người mua tìm thấy nguồn cung phù hợp.' : 'Help the right buyers discover your business.'}</p>
        </div>
        <OverviewIcon name="globe" size={21} />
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
      <div className="sp-subsection-heading">
        <h3>{vi ? 'Rõ ràng từ lần hợp tác đầu tiên' : 'Clarity from your first order'}</h3>
        <p>
          {vi
            ? 'Các điều kiện chung giúp đối tác chủ động trao đổi.'
            : 'Give partners a starting point for trade discussions.'}
        </p>
      </div>
      <StorefrontFields content={content} onChange={onContentChange} vi={vi} group="policies" />
      <Link className="sp-certificate-link" to="/seller/products">
        {vi ? 'Sắp xếp danh mục sản phẩm' : 'Manage your product catalogue'}
        <OverviewIcon name="arrow" size={16} />
      </Link>
    </section>
  )
}
