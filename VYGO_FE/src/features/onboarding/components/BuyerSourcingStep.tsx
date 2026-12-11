import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import CategoryMultiLookup from '../../../shared/components/forms/CategoryMultiLookup'
import ProductEmailRecipient from '../../catalog/components/ProductEmailRecipient'
import type { Locale } from '../../../shared/i18n/messages'
import { buyerCategories } from '../model/buyerOnboarding'
import type { BuyerProfile } from '../model/buyerOnboarding'
import type { OnboardingCopy } from '../model/buyerOnboardingForm'
import type { BuyerFieldKit } from './buyerFieldKit'

type Props = {
  fields: BuyerFieldKit
  profile: BuyerProfile
  errors: Record<string, string>
  copy: OnboardingCopy
  locale: Locale
  update: <Key extends keyof BuyerProfile>(key: Key, value: BuyerProfile[Key]) => void
  emailReady: boolean
  emailLoadError: boolean
  onEmailOptIn: (enabled: boolean) => void
  onRetryEmail: () => void
}

/** Step 2: product categories, product email opt-in, quantities and purchasing details. */
export default function BuyerSourcingStep({
  fields,
  profile,
  errors,
  copy,
  locale,
  update,
  emailReady,
  emailLoadError,
  onEmailOptIn,
  onRetryEmail,
}: Props) {
  const { label, fieldError, accessibility, input, select, textarea } = fields
  return (
    <div className="buyer-form-grid buyer-sourcing-grid">
      <div className="buyer-field buyer-full buyer-category-field" data-field-size="standard">
        {label('category')}
        <CategoryMultiLookup
          id="buyer-category"
          values={buyerCategories(profile)}
          onChange={(categories) => {
            update('categories', categories)
            update('category', categories[0] ?? '')
          }}
          invalid={Boolean(errors.category)}
          describedBy={errors.category ? 'buyer-category-error' : undefined}
        />
        {fieldError('category')}
      </div>
      <div className="buyer-email-opt-in buyer-full">
        <label htmlFor="buyer-product-email">
          <input
            id="buyer-product-email"
            name="productEmailOptIn"
            type="checkbox"
            checked={profile.productEmailOptIn}
            disabled={!emailReady}
            onChange={(event) => {
              onEmailOptIn(event.target.checked)
            }}
          />
          <span>
            {locale === 'vi'
              ? 'Tôi đồng ý nhận email giới thiệu nông sản mới phù hợp với nhu cầu.'
              : 'I agree to receive emails about new products matching my sourcing needs.'}
          </span>
        </label>
        <ProductEmailRecipient />
        {emailLoadError && (
          <ToastNotice variant="error">
            {locale === 'vi' ? 'Chưa tải được lựa chọn nhận email.' : 'Could not load your email preference.'}{' '}
            <button
              type="button"
              onClick={() => {
                onRetryEmail()
              }}
            >
              {locale === 'vi' ? 'Thử lại' : 'Retry'}
            </button>
          </ToastNotice>
        )}
      </div>
      {textarea('specifications')}
      <div className="buyer-field" data-field-size="standard">
        {label('quantity')}
        <div className="buyer-quantity">
          <input
            id="buyer-quantity"
            name="quantity"
            type="number"
            inputMode="decimal"
            min="0.001"
            max="1000000000"
            step="any"
            value={profile.quantity}
            onChange={(event) => update('quantity', event.target.value)}
            {...accessibility('quantity')}
          />
          <select
            id="buyer-unit"
            name="unit"
            aria-label={copy.unit}
            value={profile.unit}
            onChange={(event) => update('unit', event.target.value)}
            {...accessibility('unit')}
          >
            {copy.choices.unit.map(([code, text]) => (
              <option key={code} value={code}>
                {text}
              </option>
            ))}
          </select>
        </div>
        {fieldError('quantity')}
        {fieldError('unit')}
      </div>
      {select('frequency')}
      {input('destination')}
      {select('incoterm')}
      {input('budget', 'text', true)}
      <details className="buyer-full buyer-purchasing">
        <summary>
          <span className="buyer-purchasing-title">
            {copy.purchasingDetails}
            <span className="buyer-purchasing-optional">{copy.optional}</span>
          </span>
          <OverviewIcon name="chevron" size={16} />
        </summary>
        <div className="buyer-purchasing-body">
          <p className="buyer-info">{copy.purchasingHint}</p>
          <div className="buyer-form-grid">
            {select('currency')}
            {input('paymentTerms')}
            {input('packaging')}
            {input('sampleRequirements')}
            {input('recipientName')}
            {input('recipientPhone', 'tel')}
            {input('deliveryAddress', 'text', true)}
            {input('postalCode')}
          </div>
        </div>
      </details>
    </div>
  )
}
