import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { Locale } from '../../../shared/i18n/messages'
import type { BuyerProfile } from '../model/buyerOnboarding'
import {
  buyerDisplayValue,
  companyFields,
  criteriaFields,
  sourcingFields,
  type OnboardingCopy,
} from '../model/buyerOnboardingForm'
import type { BuyerFieldKit } from './buyerFieldKit'

type Props = {
  fields: BuyerFieldKit
  profile: BuyerProfile
  copy: OnboardingCopy
  locale: Locale
  confirmed: boolean
  onConfirmChange: (confirmed: boolean) => void
  onEdit: (step: number) => void
}

/** Step 4: read-only summary of every step with the confirmation checkbox. */
export default function BuyerReviewStep({ fields, profile, copy, locale, confirmed, onConfirmChange, onEdit }: Props) {
  const { accessibility, fieldError } = fields
  return (
    <div className="buyer-review">
      <div className="buyer-review-intro">
        <span>
          <OverviewIcon name="check" size={25} />
        </span>
        <div>
          <h2>{copy.reviewTitle}</h2>
          <p>{copy.reviewIntro}</p>
        </div>
      </div>
      {[companyFields, sourcingFields, criteriaFields].map((fields, index) => (
        <section className="buyer-review-section" key={index}>
          <div className="buyer-review-heading">
            <h2>{copy.steps[index]}</h2>
            <button
              type="button"
              onClick={() => {
                onEdit(index)
              }}
            >
              {copy.edit}
              <span className="buyer-sr-only">: {copy.steps[index]}</span>
              <OverviewIcon name="arrow" size={16} />
            </button>
          </div>
          <dl>
            {fields.map((key) => (
              <div key={key}>
                <dt>{copy[key]}</dt>
                <dd>{buyerDisplayValue(profile, key, copy, locale)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <label className="buyer-confirm">
        <input
          id="buyer-confirm"
          type="checkbox"
          checked={confirmed}
          onChange={(event) => {
            onConfirmChange(event.target.checked)
          }}
          {...accessibility('confirm')}
        />
        <span>{copy.confirm}</span>
      </label>
      {fieldError('confirm')}
    </div>
  )
}
