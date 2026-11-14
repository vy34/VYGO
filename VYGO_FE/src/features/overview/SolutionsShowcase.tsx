import { useState } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../shared/i18n/LocaleProvider'
import { overviewMessages } from '../../shared/i18n/overviewMessages'
import { solutionsMessages } from '../../shared/i18n/solutionsMessages'
import type { Audience } from '../../shared/i18n/overviewMessages'
import OverviewIcon from '../../shared/components/OverviewIcon'
import type { SolutionId } from '../../shared/i18n/solutionsMessages'
import './SolutionsShowcase.css'

const photos: Record<SolutionId, string> = {
  'supplier-profile': 'cashew', 'purchase-request': 'fruit', verification: 'coffee',
  quotation: 'cashew', matching: 'rice', 'trade-order': 'vietnam-terraces',
}

export default function SolutionsShowcase() {
  const { locale, t } = useLocale()
  const copy = overviewMessages[locale]
  const ui = solutionsMessages[locale]
  const [audience, setAudience] = useState<Audience>('all')
  const [selectedId, setSelectedId] = useState<SolutionId>('supplier-profile')
  const cardsFor = (filter: Audience) => copy.cards.filter(card => filter === 'all' || card.audience === 'both' || card.audience === filter)
  const cards = cardsFor(audience)
  const selected = cards.find(card => card.id === selectedId) ?? cards[0]
  const detail = ui.items[selected.id]
  const number = String(copy.cards.findIndex(card => card.id === selected.id) + 1).padStart(2, '0')
  const action = selected.id === 'verification' ? 'trust' : ['supplier-profile', 'matching'].includes(selected.id) ? 'suppliers' : 'process'

  function changeAudience(filter: Audience) {
    setAudience(filter)
    if (!cardsFor(filter).some(card => card.id === selectedId)) setSelectedId(cardsFor(filter)[0].id)
  }

  return <section className="solutions-showcase overview-container" id="solutions" aria-labelledby="solutions-title">
    <div className="solutions-heading">
      <div><p className="section-kicker">{copy.solutions.eyebrow}</p><h2 id="solutions-title" className="overview-heading">{ui.title}<span className="overview-heading-accent">{ui.accent}</span></h2></div>
      <p className="solutions-intro">{ui.description}</p>
    </div>
    <div className="solutions-toolbar">
      <span className="solutions-filter-label">{ui.explore}</span>
      <div className="solutions-filters" role="group" aria-label={copy.nav.solutions}>
        {(['all', 'buyer', 'seller'] as const).map(filter => <button type="button" key={filter}
          aria-pressed={audience === filter} aria-label={copy.solutions.filters[filter]} onClick={() => changeAudience(filter)}>
          {ui.filters[filter]}<span aria-hidden="true">{cardsFor(filter).length}</span>
        </button>)}
      </div>
    </div>
    <p className="sr-only" role="status">{cards.length} {copy.solutions.count}. {selected.title}</p>
    <div className="solutions-explorer">
      <div className="solutions-navigation" role="group" aria-label={ui.explore}>
        {cards.map(card => <button type="button" key={card.id} className="solution-option" data-solution={card.id}
          aria-pressed={selected.id === card.id} aria-controls="solution-detail" onClick={() => setSelectedId(card.id)}>
          <span className="solution-option-icon"><OverviewIcon name={card.icon} size={21} /></span>
          <span className="solution-option-copy"><strong>{ui.items[card.id].label}</strong><span>{ui.items[card.id].hint}</span></span>
          <OverviewIcon name="chevron" size={17} />
        </button>)}
      </div>
      <article className="solution-detail overview-panel" id="solution-detail" aria-labelledby="solution-detail-title">
        <div className={`solution-photo solution-photo-${selected.id}`}>
          <img src={`/images/connection/${photos[selected.id]}.jpg`} alt={detail.photoAlt} width="1100" height="734" loading="lazy" decoding="async" />
          <span className="solution-photo-brand"><OverviewIcon name="sprout" size={17} />VYGO <span>/ {ui.photoLabel}</span></span>
          <div className="solution-photo-caption"><span>{detail.caption}</span><span>{number} / {String(copy.cards.length).padStart(2, '0')}</span></div>
        </div>
        <div className="solution-detail-content">
          <span className="solution-detail-audience"><span />{selected.audience === 'both' ? copy.solutions.shared : selected.audience === 'buyer' ? t.Buyer : t.Seller}</span>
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
