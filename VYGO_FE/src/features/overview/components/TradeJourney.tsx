import { useState } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { overviewMessages } from '../i18n/overviewMessages'
import { showcaseMessages } from '../i18n/showcaseMessages'
import type { TradeFlow } from '../i18n/overviewMessages'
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
  const actor = (index: number) => (index > 1 ? ui.both : t.Buyer)

  return (
    <section className="trade-journey" id="how-it-works" aria-labelledby="process-title">
      <div className="journey-body">
        <div className="overview-container">
          <div className="journey-header" data-home-reveal>
            <div className="journey-heading">
              <h2 id="process-title">{copy.nav.process}</h2>
              <p>{ui.flows[flow].summary}</p>
            </div>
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
                  <OverviewIcon name={value === 'domestic' ? 'sprout' : 'globe'} size={16} />
                  {copy.process.flows[value].label}
                </button>
              ))}
            </div>
          </div>

          <div className="journey-explorer">
            <ol className="journey-steps" aria-label={selectedFlow.label} data-home-reveal>
              {selectedFlow.steps.map((item, index) => (
                <li key={index}>
                  <button
                    type="button"
                    className="journey-step"
                    aria-pressed={step === index}
                    aria-controls="journey-detail"
                    onClick={() => setStep(index)}
                  >
                    <span className="journey-step-number" aria-hidden="true">
                      {index + 1}
                    </span>
                    <span className="journey-step-copy">
                      <strong>{item.title}</strong>
                      <span className="journey-step-actor">{actor(index)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>

            <div className="journey-detail" data-home-reveal>
              <span className="journey-note-binding" aria-hidden="true" />
              <div id="journey-detail" className="journey-detail-content" aria-live="polite" aria-atomic="true">
                <div className="journey-note-page" key={`${flow}-${step}`}>
                  <div className="journey-note-heading">
                    <h3>{selectedFlow.steps[step].title}</h3>
                    <span className="journey-detail-actor">
                      <OverviewIcon name={step > 1 ? 'handshake' : 'briefcase'} size={15} />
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
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
