import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { guideLabels } from '../../guide/i18n/guideMessages'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { overviewMessages } from '../i18n/overviewMessages'
import HomeHeading from './HomeHeading'

export default function HomeFaq() {
  const { locale } = useLocale()
  const { faq } = overviewMessages[locale]
  const sectionRef = useRef<HTMLElement>(null)

  useEffect(() => {
    // A direct link can arrive before the lazy home route has rendered its anchor.
    if (window.location.hash === '#faq') {
      sectionRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
  }, [])

  return (
    <section ref={sectionRef} className="home-faq" id="faq" aria-labelledby="faq-title" data-home-reveal="repeat">
      <div className="overview-container home-faq-layout">
        <div>
          <HomeHeading id="faq-title" lead={faq.titleLead} accent={faq.titleAccent} />
          <Link className="home-faq-guide" to="/guide">
            {guideLabels[locale]}
          </Link>
        </div>
        <div className="home-faq-list">
          {faq.items.map((item, index) => (
            <details key={index} name="home-faq">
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
