import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { OnboardingCopy } from '../model/buyerOnboardingForm'

type Props = { copy: OnboardingCopy; step: number; busy: boolean; onSelect: (step: number) => void }

/** Step indicator in the buyer onboarding top bar; completed steps can be reopened. */
export default function BuyerProgressNav({ copy, step, busy, onSelect }: Props) {
  return (
    <nav className="buyer-progress" aria-label={copy.eyebrow}>
      <ol>
        {copy.steps.map((title, index) => (
          <li
            key={title}
            className={index === step ? 'is-current' : index < step ? 'is-complete' : ''}
            aria-current={index === step ? 'step' : undefined}
          >
            <button
              type="button"
              aria-label={title}
              disabled={index > step || busy}
              onClick={() => {
                onSelect(index)
              }}
            >
              <span className="buyer-step-number">
                {index < step ? <OverviewIcon name="check" size={20} /> : index + 1}
              </span>
              <span className="buyer-step-label">{title}</span>
              <span className="buyer-step-label-short" aria-hidden="true">
                {copy.shortSteps[index]}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}
