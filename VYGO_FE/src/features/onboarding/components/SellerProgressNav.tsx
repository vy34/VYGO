import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { SellerOnboardingCopy } from '../model/sellerOnboardingForm'

type Props = { copy: SellerOnboardingCopy; step: number; disabled: boolean; onSelect: (step: number) => void }

/** Step indicator in the seller onboarding top bar; completed steps can be reopened. */
export default function SellerProgressNav({ copy, step, disabled, onSelect }: Props) {
  return (
    <nav className="seller-progress" aria-label="Company onboarding">
      <ol>
        {copy.steps.map((title, index) => (
          <li
            key={title}
            aria-current={step === index ? 'step' : undefined}
            className={step === index ? 'is-current' : index < step ? 'is-complete' : ''}
          >
            <button
              type="button"
              aria-label={title}
              disabled={index > step || disabled}
              onClick={() => onSelect(index)}
            >
              <span className="seller-step-number">
                {index < step ? <OverviewIcon name="check" size={18} /> : index + 1}
              </span>
              <span className="seller-step-label">{title}</span>
              <span className="seller-step-label-short">{copy.shortSteps[index]}</span>
            </button>
            {index < 3 && <OverviewIcon name="arrow" size={17} />}
          </li>
        ))}
      </ol>
    </nav>
  )
}
