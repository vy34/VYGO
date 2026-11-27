import { useState } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { overviewMessages } from '../../../shared/i18n/overviewMessages'
import { showcaseMessages } from '../../../shared/i18n/showcaseMessages'
import type { TradeFlow } from '../../../shared/i18n/overviewMessages'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../styles/TradeJourney.css'

export default function TradeJourney() {
  const { locale, t } = useLocale()
  const copy = overviewMessages[locale]
  const ui = showcaseMessages[locale]
  const [flow, setFlow] = useState<TradeFlow>('domestic')
  const [step, setStep] = useState(0)
  const selectedFlow = copy.process.flows[flow]
  const detail = ui.flows[flow].steps[step]
  const number = String(step + 1).padStart(2, '0')
  const total = String(selectedFlow.steps.length).padStart(2, '0')
  const actor = (index: number) => (index > 1 ? ui.both : t.Buyer)

  return (
    <section className="trade-journey" id="how-it-works" aria-labelledby="process-title">
      <div className="overview-container">
        <div className="journey-heading">
          <div>
            <p className="section-kicker">{copy.process.eyebrow}</p>
            <h2 id="process-title" className="overview-heading">
              {ui.journeyLead}
              <span className="overview-heading-accent">{ui.journeyAccent}</span>
            </h2>
          </div>
        </div>
        <div className="journey-flow-bar">
          <div className="journey-flow-switch" role="group" aria-label={copy.nav.process}>
            {(['domestic', 'international'] as const).map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={flow === value}
                onClick={() => {
                  setFlow(value)
                  setStep(0)
                }}
              >
                <OverviewIcon name={value === 'domestic' ? 'sprout' : 'globe'} size={18} />
                {copy.process.flows[value].label}
              </button>
            ))}
          </div>
        </div>

        <div className="journey-explorer">
          <ol className="journey-steps" aria-label={selectedFlow.label}>
            {selectedFlow.steps.map((item, index) => (
              <li key={index}>
                <button
                  type="button"
                  className="journey-step"
                  aria-pressed={step === index}
                  aria-controls="journey-detail"
                  onClick={() => setStep(index)}
                >
                  <span className="journey-step-track">
                    <span className="journey-step-number">{String(index + 1).padStart(2, '0')}</span>
                    <span className="journey-step-line" aria-hidden="true" />
                  </span>
                  <span className="journey-step-copy">
                    <strong>{item.title}</strong>
                    <span className="journey-step-actor">{actor(index)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>

          <div className="journey-detail overview-panel">
            <div id="journey-detail" className="journey-detail-content" aria-live="polite" aria-atomic="true">
              <div className="journey-detail-introduction">
                <p className="journey-detail-index">
                  {ui.step} {number}
                  <span> / {total}</span>
                </p>
                <h3>{selectedFlow.steps[step].title}</h3>
                <p className="journey-detail-description">{selectedFlow.steps[step].description}</p>
                <span className="journey-detail-actor">
                  <OverviewIcon name={step > 1 ? 'handshake' : 'briefcase'} size={16} />
                  {actor(step)}
                </span>
              </div>
              <div className="journey-detail-requirements">
                <h4>{ui.requirements}</h4>
                <ul>
                  {detail.items.map((item) => (
                    <li key={item}>
                      <span className="journey-check">
                        <OverviewIcon name="check" size={14} />
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <div className="journey-result">
                  <OverviewIcon name="arrow" size={18} />
                  <p>
                    <span>{ui.result}</span>
                    <strong>{detail.result}</strong>
                  </p>
                </div>
              </div>
            </div>
            <div className="journey-controls">
              <span className="journey-position">
                {ui.step} {number}
                <span> / {total}</span>
                <span className="journey-position-marks" aria-hidden="true">
                  {selectedFlow.steps.map((_, index) => (
                    <i className={step === index ? 'is-current' : ''} key={index} />
                  ))}
                </span>
              </span>
              <div>
                <button type="button" onClick={() => setStep((value) => Math.max(0, value - 1))} disabled={step === 0}>
                  <span className="journey-previous-icon">
                    <OverviewIcon name="arrow" size={16} />
                  </span>
                  {ui.previous}
                </button>
                <button
                  type="button"
                  onClick={() => setStep((value) => Math.min(selectedFlow.steps.length - 1, value + 1))}
                  disabled={step === selectedFlow.steps.length - 1}
                >
                  {ui.next}
                  <OverviewIcon name="arrow" size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
