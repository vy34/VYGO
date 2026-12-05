import { Link } from 'react-router'
import { guideLabels } from '../../guide/i18n/guideMessages'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { overviewMessages } from '../i18n/overviewMessages'
import HomeHeading from './HomeHeading'

export default function HomeFaq() {
  const { locale } = useLocale()
  const { faq } = overviewMessages[locale]

  return (
    <section className="home-faq" id="faq" aria-labelledby="faq-title">
      <div className="overview-container home-faq-layout">
        <div>
          <HomeHeading id="faq-title" lead={faq.titleLead} accent={faq.titleAccent} />
          <div className="home-faq-intro" data-home-reveal>
            <p>{faq.description}</p>
            <Link to="/guide">{guideLabels[locale]}</Link>
          </div>
        </div>
        <div className="home-faq-list" data-home-reveal>
          {faq.items.map((item, index) => (
            <details key={index} name="home-faq" open={index === 0}>
              <summary>
                {item.question}
                <OverviewIcon name="plus" size={20} />
              </summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
