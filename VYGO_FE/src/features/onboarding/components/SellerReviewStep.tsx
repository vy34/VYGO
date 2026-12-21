import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { Locale } from '../../../shared/i18n/messages'
import type { SellerOnboarding } from '../model/sellerOnboarding'
import { companyFields, sellerCompanyValue, type SellerOnboardingCopy } from '../model/sellerOnboardingForm'
import SellerFieldError from './SellerFieldError'
import SellerProductPhoto from './SellerProductPhoto'

type Props = {
  userId: string
  draft: SellerOnboarding
  errors: Record<string, string>
  copy: SellerOnboardingCopy
  locale: Locale
  confirmed: boolean
  onConfirmChange: (confirmed: boolean) => void
  onEdit: (step: number) => void
}

/** Step 4: summary of company, products and documents with the declaration checkbox. */
export default function SellerReviewStep({
  userId,
  draft,
  errors,
  copy,
  locale,
  confirmed,
  onConfirmChange,
  onEdit,
}: Props) {
  return (
    <div className="seller-review">
      <div className="seller-review-intro">
        <span>
          <OverviewIcon name="check" size={26} />
        </span>
        <div>
          <h2>{copy.reviewTitle}</h2>
          <p>{copy.reviewHint}</p>
        </div>
      </div>
      <section className="seller-review-section">
        <div className="seller-section-heading">
          <h2>{copy.steps[0]}</h2>
          <button type="button" className="seller-text-button" onClick={() => onEdit(0)}>
            {copy.edit}
          </button>
        </div>
        <dl>
          {companyFields.map((key) => (
            <div key={key}>
              <dt>{copy[key]}</dt>
              <dd>{sellerCompanyValue(draft.company, key, copy, locale)}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="seller-review-section">
        <div className="seller-section-heading">
          <h2>{copy.steps[1]}</h2>
          <button type="button" className="seller-text-button" onClick={() => onEdit(1)}>
            {copy.edit}
          </button>
        </div>
        {draft.products.length === 0 && <p>{copy.noProducts}</p>}
        {draft.products.map((p) => (
          <div className="seller-review-product" key={p.id}>
            <SellerProductPhoto userId={userId} product={p} />
            <div>
              <strong>{p.name}</strong>
              {p.primary && <span className="seller-tag">{copy.primary}</span>}
              <p>
                {copy.moq}: {p.moq} · {copy.capacity}: {p.capacity}
              </p>
            </div>
          </div>
        ))}
      </section>
      <section className="seller-review-section">
        <div className="seller-section-heading">
          <h2>{copy.steps[2]}</h2>
          <button type="button" className="seller-text-button" onClick={() => onEdit(2)}>
            {copy.edit}
          </button>
        </div>
        <dl>
          <div>
            <dt>{copy.licenseTitle}</dt>
            <dd>{draft.license?.name}</dd>
          </div>
          <div>
            <dt>{copy.certificatesTitle}</dt>
            <dd>
              {draft.certificates
                .map(
                  (c) =>
                    `${c.name} (${c.noExpiry ? (locale === 'vi' ? 'Không ghi ngày hết hạn' : 'No expiry date') : c.expiry})`,
                )
                .join(', ') || copy.empty}
            </dd>
          </div>
          <div>
            <dt>{copy.puc}</dt>
            <dd>{draft.puc || copy.empty}</dd>
          </div>
          <div>
            <dt>{copy.phc}</dt>
            <dd>{draft.phc || copy.empty}</dd>
          </div>
        </dl>
        <p className="seller-tag">
          {draft.requestedLevel === '0'
            ? locale === 'vi'
              ? 'L0 · Chưa xác minh'
              : 'L0 · Unverified'
            : draft.requestedLevel === '1'
              ? locale === 'vi'
                ? 'L1 chờ Admin đối chiếu và duyệt'
                : 'L1 awaits Admin review and approval'
              : locale === 'vi'
                ? 'L1 và L2 chờ Admin duyệt'
                : 'L1 and L2 require Admin approval'}
        </p>
      </section>
      <label className="seller-check seller-declaration">
        <input
          id="seller-confirm"
          type="checkbox"
          checked={confirmed}
          aria-invalid={Boolean(errors.confirm)}
          aria-describedby={errors.confirm ? 'seller-confirm-error' : undefined}
          onChange={(e) => {
            onConfirmChange(e.target.checked)
          }}
        />
        <span>{copy.confirm}</span>
      </label>
      <SellerFieldError name="confirm" errors={errors} copy={copy} />
    </div>
  )
}
