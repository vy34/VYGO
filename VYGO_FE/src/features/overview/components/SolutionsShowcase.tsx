import { useState } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { overviewMessages } from '../../../shared/i18n/overviewMessages'
import { solutionsMessages } from '../../../shared/i18n/solutionsMessages'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { SolutionId } from '../../../shared/i18n/solutionsMessages'
import '../styles/SolutionsShowcase.css'

const photos: Record<SolutionId, string> = {
  'supplier-profile': 'cashew', 'purchase-request': 'fruit', verification: 'coffee',
  quotation: 'cashew', matching: 'rice', 'trade-order': 'vietnam-terraces',
}

export default function SolutionsShowcase() {
  const { locale, t } = useLocale()
  const copy = overviewMessages[locale]
  const ui = solutionsMessages[locale]
  const [selectedId, setSelectedId] = useState<SolutionId>('supplier-profile')
  const cards = copy.cards
  const selected = cards.find(card => card.id === selectedId) ?? cards[0]
  const detail = ui.items[selected.id]
  const number = String(copy.cards.findIndex(card => card.id === selected.id) + 1).padStart(2, '0')
  const action = selected.id === 'verification' ? 'trust' : ['supplier-profile', 'matching'].includes(selected.id) ? 'suppliers' : 'process'

  return <section className="solutions-showcase overview-container" id="solutions" aria-labelledby="solutions-title">
    <div className="solutions-heading">
      <div><p className="section-kicker">{copy.solutions.eyebrow}</p><h2 id="solutions-title" className="overview-heading">{ui.title}<span className="overview-heading-accent">{ui.accent}</span></h2></div>
    </div>
    <p className="sr-only" role="status">{cards.length} {copy.solutions.count}. {selected.title}</p>
    <div className="solutions-explorer">
      <div className="solutions-navigation" role="group" aria-label={ui.explore}>
        {cards.map(card => <button type="button" key={card.id} className="solution-option" data-solution={card.id}
          aria-label={`${ui.items[card.id].label}. ${ui.items[card.id].hint}`}
          aria-pressed={selected.id === card.id} aria-controls="solution-detail" onClick={() => setSelectedId(card.id)}>
          <span className="solution-option-number" aria-hidden="true">{String(copy.cards.findIndex(item => item.id === card.id) + 1).padStart(2, '0')}</span>
          <span className="solution-option-copy"><strong>{ui.items[card.id].label}</strong></span>
          <OverviewIcon name="arrow" size={16} />
        </button>)}
      </div>
      <article className="solution-detail" id="solution-detail" aria-labelledby="solution-detail-title">
        <div className={`solution-photo solution-photo-${selected.id}`}>
          <span className="solution-art-number" aria-hidden="true">{number}</span>
          <div className="solution-art-main">
            <img src={`/images/connection/${photos[selected.id]}.jpg`} alt={detail.photoAlt} width="1100" height="734" loading="lazy" decoding="async" />
          </div>
          <div className="solution-art-inset" aria-hidden="true">
            <span className="solution-art-logo-symbol">V</span>
            <strong className="solution-art-logo-name">VYGO</strong>
          </div>
          <svg className="solution-art-sprig" viewBox="0 0 90 150" fill="none" aria-hidden="true">
            <path d="M23 146C35 107 42 60 57 8M38 98C18 94 11 79 13 66C31 66 41 78 38 98ZM43 77C63 75 77 60 76 46C57 45 45 60 43 77ZM50 49C36 44 29 32 32 20C46 22 53 34 50 49ZM29 127C48 128 64 117 68 104C49 100 35 112 29 127Z" stroke="currentColor" strokeWidth="1.2" />
          </svg>
          <div className="solution-photo-caption"><span>{detail.caption}</span></div>
        </div>
        <div className="solution-detail-content" key={selected.id}>
          <div className="solution-detail-meta">
            <span className="solution-detail-audience"><span />{selected.audience === 'both' ? copy.solutions.shared : selected.audience === 'buyer' ? t.Buyer : t.Seller}</span>
          </div>
          <h3 id="solution-detail-title">{selected.title}</h3>
          <p className="solution-description">{selected.description}</p>
          <ul className="solution-benefits">{detail.benefits.map(benefit => <li key={benefit}><OverviewIcon name="check" size={16} />{benefit}</li>)}</ul>
          <div className="solution-detail-footer">
            {action === 'suppliers'
              ? <Link className="solution-action" to="/suppliers">{ui.actions[action]}<OverviewIcon name="arrow" size={18} /></Link>
              : <a className="solution-action" href={action === 'trust' ? '#trust' : '#how-it-works'}>{ui.actions[action]}<OverviewIcon name="arrow" size={18} /></a>}
            <span className="solution-detail-note"><OverviewIcon name="globe" size={15} />{ui.coverage}</span>
          </div>
        </div>
      </article>
    </div>
  </section>
}
