import { useState } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { overviewMessages } from '../i18n/overviewMessages'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../styles/TrustShowcase.css'

export default function TrustShowcase() {
  const { locale } = useLocale()
  const { trust: copy } = overviewMessages[locale]
  const [levelIndex, setLevelIndex] = useState(1)
  const selectedLevel = copy.levels[levelIndex]

  return (
    <section id="trust" className="trust-section" aria-labelledby="trust-title">
      <div className="overview-container trust-layout">
        <div className="trust-introduction" data-home-reveal>
          <p className="section-kicker">{copy.eyebrow}</p>
          <h2 id="trust-title" className="overview-heading">
            {copy.titleLead}
            <em className="overview-heading-accent">{copy.titleAccent}</em>
          </h2>
          <p className="trust-description">{copy.description}</p>
          <div className="trust-disclaimer">
            <OverviewIcon name="shield" size={19} />
            <p>{copy.disclaimer}</p>
          </div>
        </div>

        <div className="trust-explorer">
          <div className="trust-explorer-heading" data-home-reveal>
            <p className="trust-caption">{copy.caption}</p>
          </div>
          <div className="trust-level-buttons" role="group" aria-label={copy.caption} data-home-reveal>
            {copy.levels.map((level, index) => (
              <button
                type="button"
                key={level.code}
                onClick={() => setLevelIndex(index)}
                aria-pressed={levelIndex === index}
                aria-controls="trust-detail"
              >
                <span className="trust-level-number">{level.code}</span>
                <span>{level.label}</span>
                <span className="trust-level-indicator" aria-hidden="true">
                  <OverviewIcon name={levelIndex === index ? 'check' : 'plus'} size={14} />
                </span>
              </button>
            ))}
          </div>
          <div
            id="trust-detail"
            className="trust-detail overview-panel"
            aria-live="polite"
            aria-atomic="true"
            data-home-reveal
          >
            <div className="trust-detail-content" key={selectedLevel.code}>
              <div className="trust-detail-top">
                <span className="trust-detail-code">{selectedLevel.code}</span>
                <span className="trust-detail-label">{selectedLevel.label}</span>
                <OverviewIcon name="shield" size={21} />
              </div>
              <h3>{selectedLevel.title}</h3>
              <p>{selectedLevel.description}</p>
              <h4>{copy.evidence}</h4>
              <ul>
                {selectedLevel.evidence.map((evidence, index) => (
                  <li key={evidence}>
                    <span aria-hidden="true">0{index + 1}</span>
                    {evidence}
                    <OverviewIcon name="check" size={14} />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
