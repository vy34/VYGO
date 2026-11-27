import { useRef, useState } from 'react'
import type { KeyboardEvent, TouchEvent } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { overviewMessages } from '../../../shared/i18n/overviewMessages'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../styles/FaqCarousel.css'

export default function FaqCarousel() {
  const { locale } = useLocale()
  const { faq } = overviewMessages[locale]
  const ui = faq.carousel
  const [{ index, animate }, setPosition] = useState({ index: 0, animate: false })
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const total = faq.items.length
  const current = faq.items[index]
  const number = (value: number) => String(value).padStart(2, '0')

  function goTo(next: number) {
    setPosition((previous) => ({ index: next, animate: Math.abs(next - previous.index) === 1 }))
  }

  function move(direction: number) {
    setPosition((previous) => {
      const next = (previous.index + direction + total) % total
      return { index: next, animate: Math.abs(next - previous.index) === 1 }
    })
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    if (event.key === 'Home') goTo(0)
    else if (event.key === 'End') goTo(total - 1)
    else move(event.key === 'ArrowRight' ? 1 : -1)
  }

  function onTouchStart(event: TouchEvent<HTMLDivElement>) {
    touchStart.current =
      event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null
  }

  function onTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const start = touchStart.current
    touchStart.current = null
    if (!start || !event.changedTouches.length) return
    const dx = event.changedTouches[0].clientX - start.x
    const dy = event.changedTouches[0].clientY - start.y
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.2) move(dx < 0 ? 1 : -1)
  }

  return (
    <section className="faq-section" id="faq" aria-labelledby="faq-title">
      <div className="overview-container faq-grid">
        <div className="faq-introduction">
          <p className="section-kicker">{faq.eyebrow}</p>
          <h2 id="faq-title" className="overview-heading">
            {faq.titleLead}
            <em className="overview-heading-accent">{faq.titleAccent}</em>
          </h2>
          <p className="faq-description">{faq.description}</p>
        </div>

        <div
          className="faq-carousel"
          role="region"
          aria-roledescription={ui.label}
          aria-label={faq.title}
          tabIndex={0}
          onKeyDown={onKeyDown}
        >
          <div className="faq-paper-stack">
            <div
              className="faq-viewport overview-panel"
              id="faq-slides"
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
              onTouchCancel={() => {
                touchStart.current = null
              }}
            >
              <div className="faq-track" data-animate={animate} style={{ transform: `translateX(-${index * 100}%)` }}>
                {faq.items.map((item, slideIndex) => (
                  <article
                    className="faq-slide"
                    key={slideIndex}
                    role="group"
                    aria-roledescription={ui.slide}
                    aria-label={`${slideIndex + 1} / ${total}`}
                    aria-hidden={slideIndex !== index}
                    inert={slideIndex !== index}
                  >
                    <div className="faq-slide-top">
                      <span className="faq-question-label">
                        {ui.question}
                        <span className="sr-only"> {number(slideIndex + 1)}</span>
                      </span>
                      <span className="faq-slide-number" aria-hidden="true">
                        {number(slideIndex + 1)}
                      </span>
                    </div>
                    <h3>{item.question}</h3>
                    <p>{item.answer}</p>
                    <span className="faq-slide-signature" aria-hidden="true">
                      <OverviewIcon name="sprout" size={16} />
                      VYGO<span> / {number(total)}</span>
                    </span>
                  </article>
                ))}
              </div>
            </div>
          </div>
          <p className="sr-only" role="status" aria-atomic="true">
            {ui.question} {index + 1} / {total}. {current.question} {current.answer}
          </p>
        </div>
        <div className="faq-controls">
          <div className="faq-navigation" role="group" aria-label={ui.label}>
            <button type="button" onClick={() => move(-1)} aria-label={ui.previous} aria-controls="faq-slides">
              <span className="faq-previous-icon">
                <OverviewIcon name="arrow" size={19} />
              </span>
            </button>
            <span className="faq-position" aria-hidden="true">
              {number(index + 1)}
              <span> / {number(total)}</span>
            </span>
            <button type="button" onClick={() => move(1)} aria-label={ui.next} aria-controls="faq-slides">
              <OverviewIcon name="arrow" size={19} />
            </button>
          </div>
          <div className="faq-pagination" role="group" aria-label={ui.choose}>
            {faq.items.map((item, slideIndex) => (
              <button
                key={slideIndex}
                type="button"
                aria-label={`${ui.choose} ${slideIndex + 1}: ${item.question}`}
                aria-pressed={slideIndex === index}
                aria-controls="faq-slides"
                onClick={() => goTo(slideIndex)}
              >
                <span>{number(slideIndex + 1)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
