import { useState } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { overviewMessages } from '../../../shared/i18n/overviewMessages'
import { solutionsMessages } from '../../../shared/i18n/solutionsMessages'
import type { SolutionId } from '../../../shared/i18n/solutionsMessages'
import '../styles/SolutionsShowcase.css'

const images = {
  cashewTree: {
    src: '/images/solutions/cashew-tree.jpg',
    width: 1000,
    height: 667,
    vi: 'Quả điều đỏ và hạt điều còn trên cành giữa tán lá xanh',
    en: 'A red cashew apple and nut growing among green leaves',
  },
  cashews: {
    src: '/images/connection/cashew.jpg',
    width: 640,
    height: 427,
    vi: 'Nhân điều sau thu hoạch trong đĩa đen',
    en: 'Harvested cashew kernels in a black dish',
  },
  mangoTree: {
    src: '/images/solutions/mango-tree.jpg',
    width: 1000,
    height: 666,
    vi: 'Những chùm xoài còn trên cành giữa tán lá xanh',
    en: 'Clusters of mangoes growing among green leaves',
  },
  mangoes: {
    src: '/images/connection/fruit.jpg',
    width: 640,
    height: 427,
    vi: 'Xoài vàng sau thu hoạch trong giỏ đan',
    en: 'Harvested yellow mangoes in a woven basket',
  },
  dragonPlant: {
    src: '/images/solutions/dragonfruit-plant.jpg',
    width: 1000,
    height: 1500,
    vi: 'Quả thanh long hồng còn trên cây',
    en: 'A pink dragon fruit growing on its cactus plant',
  },
  dragonCut: {
    src: '/images/solutions/dragonfruit-cut.jpg',
    width: 1000,
    height: 595,
    vi: 'Thanh long ruột đỏ bổ đôi sau thu hoạch',
    en: 'Harvested red-fleshed dragon fruit cut in half',
  },
  pepperVine: {
    src: '/images/solutions/pepper-vine.jpg',
    width: 1000,
    height: 1500,
    vi: 'Chùm tiêu xanh mọc trên dây giữa tán lá',
    en: 'Green peppercorns growing on a leafy vine',
  },
  peppercorns: {
    src: '/images/solutions/peppercorns.jpg',
    width: 1000,
    height: 654,
    vi: 'Hạt tiêu đen khô trong thìa gỗ',
    en: 'Dried black peppercorns in a wooden spoon',
  },
  ricePlant: {
    src: '/images/solutions/rice-plant.jpg',
    width: 1000,
    height: 1500,
    vi: 'Cận cảnh bông lúa giữa lá xanh trong ánh nắng',
    en: 'A close view of rice panicles and leaves in natural sunlight',
  },
  rice: {
    src: '/images/connection/rice.jpg',
    width: 640,
    height: 427,
    vi: 'Hạt gạo trắng sau xay xát',
    en: 'White rice grains after milling',
  },
  cherries: {
    src: '/images/solutions/coffee-cherries.jpg',
    width: 1000,
    height: 1500,
    vi: 'Chùm quả cà phê đỏ và xanh trên cành',
    en: 'Red and green coffee cherries on a leafy branch',
  },
  beans: {
    src: '/images/connection/coffee.jpg',
    width: 640,
    height: 427,
    vi: 'Hạt cà phê rang nhìn cận cảnh',
    en: 'A close view of roasted coffee beans',
  },
}

const photos: Record<SolutionId, { main: keyof typeof images; inset: keyof typeof images }> = {
  'supplier-profile': { main: 'cherries', inset: 'beans' },
  'purchase-request': { main: 'mangoTree', inset: 'mangoes' },
  verification: { main: 'cashewTree', inset: 'cashews' },
  quotation: { main: 'pepperVine', inset: 'peppercorns' },
  matching: { main: 'dragonPlant', inset: 'dragonCut' },
  'trade-order': { main: 'ricePlant', inset: 'rice' },
}

export default function SolutionsShowcase() {
  const { locale } = useLocale()
  const copy = overviewMessages[locale]
  const ui = solutionsMessages[locale]
  const [selectedId, setSelectedId] = useState<SolutionId>('supplier-profile')
  const cards = copy.cards
  const selected = cards.find((card) => card.id === selectedId) ?? cards[0]
  const detail = ui.items[selected.id]
  const mainPhoto = images[photos[selected.id].main]
  const insetPhoto = images[photos[selected.id].inset]
  const action =
    selected.id === 'verification'
      ? 'trust'
      : ['supplier-profile', 'matching'].includes(selected.id)
        ? 'suppliers'
        : 'process'

  return (
    <section className="solutions-showcase overview-container" id="solutions" aria-labelledby="solutions-title">
      <p className="sr-only" role="status">
        {cards.length} {copy.solutions.count}. {selected.title}
      </p>
      <div className="solutions-explorer">
        <article className="solution-detail" id="solution-detail" aria-labelledby="solution-detail-title">
          <figure className={`solution-photo solution-photo-${selected.id}`} key={`photo-${selected.id}`}>
            <div className="solution-art-main">
              <img
                src={mainPhoto.src}
                alt={mainPhoto[locale]}
                width={mainPhoto.width}
                height={mainPhoto.height}
                loading="lazy"
                decoding="async"
              />
            </div>
            <div className="solution-art-inset">
              <img
                src={insetPhoto.src}
                alt={insetPhoto[locale]}
                width={insetPhoto.width}
                height={insetPhoto.height}
                loading="lazy"
                decoding="async"
              />
              <span>{ui.photoLabel}</span>
            </div>
            <svg className="solution-field-lines" viewBox="0 0 220 120" fill="none" aria-hidden="true">
              <path
                d="M-20 102C35 20 78 128 132 50S214 15 240-10M-20 118C35 36 78 144 132 66S214 31 240 6M-20 86C35 4 78 112 132 34S214-1 240-26M-20 70C35-12 78 96 132 18S214-17 240-42"
                stroke="currentColor"
                strokeWidth="1"
              />
            </svg>
          </figure>
          <div className="solution-story">
            <div className="solutions-heading">
              <p className="section-kicker">{copy.solutions.eyebrow}</p>
              <h2 id="solutions-title" className="overview-heading">
                {ui.title}
                <span className="overview-heading-accent">{ui.accent}</span>
              </h2>
            </div>
            <div className="solution-detail-content" key={selected.id}>
              <h3 id="solution-detail-title">{detail.label}</h3>
              <p className="solution-description">{detail.summary}</p>
              <div className="solution-detail-footer">
                {action === 'suppliers' ? (
                  <Link className="solution-action" to="/suppliers">
                    {ui.actions[action]}
                  </Link>
                ) : (
                  <a className="solution-action" href={action === 'trust' ? '#trust' : '#how-it-works'}>
                    {ui.actions[action]}
                  </a>
                )}
              </div>
            </div>
          </div>
        </article>
        <div className="solutions-navigation" role="group" aria-label={ui.explore}>
          {cards.map((card) => (
            <button
              type="button"
              key={card.id}
              className="solution-option"
              data-solution={card.id}
              aria-label={`${ui.items[card.id].label}. ${ui.items[card.id].hint}`}
              aria-pressed={selected.id === card.id}
              aria-controls="solution-detail"
              onClick={() => setSelectedId(card.id)}
            >
              <span className="solution-option-copy">
                <strong>{ui.items[card.id].shortLabel}</strong>
              </span>
              <svg
                className="solution-option-flourish"
                viewBox="0 0 180 20"
                preserveAspectRatio="none"
                fill="none"
                aria-hidden="true"
              >
                <path className="solution-option-line" d="M0 10C30 10 30 15 60 15S90 5 120 5S150 10 180 10" />
                <path className="solution-option-leaf" d="M85 12C87 5 93 4 97 5C95 11 90 14 85 12Z" />
              </svg>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
