import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import CategoryMultiLookup from '../../../shared/components/forms/CategoryMultiLookup'
import { buyerCategories } from '../model/buyerOnboarding'
import type { BuyerProfile } from '../model/buyerOnboarding'
import type { OnboardingCopy } from '../model/buyerOnboardingForm'
import type { BuyerFieldKit } from './buyerFieldKit'

type Props = {
  fields: BuyerFieldKit
  profile: BuyerProfile
  errors: Record<string, string>
  copy: OnboardingCopy
  update: <Key extends keyof BuyerProfile>(key: Key, value: BuyerProfile[Key]) => void
}

/** Step 2: product categories, quantities and purchasing details. */
export default function BuyerSourcingStep({ fields, profile, errors, copy, update }: Props) {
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
