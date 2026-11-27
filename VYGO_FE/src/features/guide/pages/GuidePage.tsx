import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { guideLabels } from '../../../shared/i18n/guideMessages'
import { guideContent } from '../../../shared/i18n/guideContent'
import GuideTurningSheet from '../components/GuideTurningSheet'
import usePageTurnSound from '../hooks/usePageTurnSound'
import '../styles/guide.css'

const roles = ['seller', 'buyer'] as const
type GuideRole = (typeof roles)[number]

export default function GuidePage() {
  const { locale } = useLocale()
  const t = guideContent[locale]
  const vi = locale === 'vi'
  const [role, setRole] = useState<GuideRole>('seller')
  const [page, setPage] = useState(0)
  const [turning, setTurning] = useState<{ from: number; direction: 'next' | 'previous' } | null>(null)
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 760px)').matches)
  const [fullscreen, setFullscreen] = useState(false)
  const reader = useRef<HTMLDivElement>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const sound = usePageTurnSound()
  const finishTurn = useCallback(() => setTurning(null), [])
  const toggleFullscreen = async () => {
    setTurning(null)
    if (fullscreen) {
      if (document.fullscreenElement === reader.current) await document.exitFullscreen().catch(() => {})
      setFullscreen(false)
      return
    }
    setFullscreen(true)
    try {
      await reader.current?.requestFullscreen?.()
    } catch {
      /* Keep the in-page full-screen reader when native fullscreen is unavailable. */
    }
  }
  useEffect(() => {
    const sync = () => {
      setFullscreen(document.fullscreenElement === reader.current)
      setTurning(null)
    }
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  useEffect(() => {
    if (!fullscreen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.fullscreenElement) {
        setFullscreen(false)
        setTurning(null)
      }
    }
    document.addEventListener('keydown', escape)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', escape)
    }
  }, [fullscreen])
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)')
    const update = () => {
      setCompact(media.matches)
      setPage(0)
      setTurning(null)
    }
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const steps = role === 'seller' ? t.sellerSteps : t.buyerSteps
  const sheetsPerView = compact ? 1 : 2
  const spreadCount = Math.ceil((steps.length + 1) / sheetsPerView)
  const firstSheet = page * sheetsPerView
  const pageNumber = (index: number) => String(index + 1).padStart(2, '0')
  const turnPage = (next: number) => {
    if (turning || next === page || next < 0 || next >= spreadCount) return
    sound.play()
    setTurning({ from: page, direction: next > page ? 'next' : 'previous' })
    setPage(next)
  }
  const sheetContent = (sheet: number) => {
    if (sheet === 0)
      return (
        <>
          <p className="guide-kicker">VYGO · {guideLabels[locale].toLocaleUpperCase(locale)}</p>
          <div className="guide-book-title">
            <OverviewIcon name="sprout" size={36} />
            <h2>{vi ? 'Cùng bạn\nbắt đầu' : 'Your journey\nstarts here'}</h2>
            <p>{t[role]}</p>
          </div>
          <p className="guide-reading-hint">
            {vi
              ? 'Chọn một chương để mở hướng dẫn. Đọc theo thứ tự nếu đây là lần đầu bạn dùng VYGO.'
              : 'Select a chapter to open it. Start from the beginning if this is your first visit to VYGO.'}
          </p>
          <nav className="guide-index" aria-label={vi ? 'Mục lục hướng dẫn' : 'Guide contents'}>
            {steps.map(({ title }, index) => (
              <button
                type="button"
                key={title}
                disabled={!!turning}
                onClick={() => turnPage(Math.floor((index + 1) / sheetsPerView))}
              >
                <span>{pageNumber(index)}</span>
                <span>{title}</span>
                <OverviewIcon name="arrow" size={15} />
              </button>
            ))}
          </nav>
          <a
            className="guide-faq-link"
            href="#guide-faq"
            onClick={() => {
              if (fullscreen) void toggleFullscreen()
            }}
          >
            {t.faq}
            <OverviewIcon name="arrow" size={16} />
          </a>
          <div className="guide-colophon">
            <span>VYGO</span>
            <span>{vi ? 'Gieo kết nối · Gặt giá trị' : 'Rooted in connection · Grown in trust'}</span>
          </div>
        </>
      )
    if (sheet > steps.length)
      return (
        <div className="guide-book-end">
          <OverviewIcon name="sprout" size={48} />
          <p className="guide-kicker">VYGO</p>
          <h2>{vi ? 'Sẵn sàng kết nối' : 'Ready to connect'}</h2>
          <p>{vi ? 'Bắt đầu hành trình tìm nguồn hàng cùng VYGO.' : 'Start your sourcing journey with VYGO.'}</p>
          <Link className="text-link" to="/suppliers">
            {t.suppliers}
            <OverviewIcon name="arrow" size={17} />
          </Link>
        </div>
      )
    const index = sheet - 1
    const chapter = steps[index]
    return (
      <>
        <p className="guide-kicker">
          {vi ? 'LỘ TRÌNH BẮT ĐẦU' : 'GETTING STARTED'} · {t[role]}
        </p>
        <header className="guide-record-heading">
          <span className="guide-record-number" aria-hidden="true">
            {pageNumber(index)}
          </span>
          <h2>{chapter.title}</h2>
          <p>
            {vi ? 'Chương' : 'Chapter'} {index + 1} / {steps.length}
          </p>
        </header>
        <div className="guide-record-content">
          <p className="guide-location">
            <OverviewIcon name={chapter.icon} size={17} />
            <span>{chapter.location}</span>
          </p>
          <p className="guide-chapter-intro">{chapter.intro}</p>
          <ol className="guide-instructions">
            {chapter.actions.map((action) => (
              <li key={action}>{action}</li>
            ))}
          </ol>
          <aside className="guide-chapter-tip">
            <strong>{vi ? 'Ghi nhớ' : 'Remember'}</strong>
            <p>{chapter.tip}</p>
          </aside>
          <Link className="guide-chapter-link" to={chapter.href}>
            {chapter.link}
            <OverviewIcon name="arrow" size={16} />
          </Link>
        </div>
        <div className="guide-page-number" aria-hidden="true">
          <span>VYGO · {guideLabels[locale].toLocaleUpperCase(locale)}</span>
          <span>{pageNumber(index)}</span>
        </div>
      </>
    )
  }
  const sheet = (index: number) => (
    <div className={`guide-sheet ${index % 2 === 0 ? 'guide-sheet-left' : 'guide-sheet-right'}`}>
      {sheetContent(index)}
    </div>
  )
  return (
    <div className="guide-page">
      <div className="overview-container">
        <h1 className="sr-only">{guideLabels[locale]}</h1>
        <div ref={reader} className="guide-reader" data-fullscreen={fullscreen}>
          <div className="guide-toolbar">
            <div className="guide-role-options" role="group" aria-label={vi ? 'Chọn vai trò' : 'Choose your role'}>
              {roles.map((value) => (
                <button
                  type="button"
                  key={value}
                  className="guide-role"
                  aria-pressed={role === value}
                  aria-controls="guide-instructions"
                  onClick={() => {
                    setRole(value)
                    setPage(0)
                    setTurning(null)
                  }}
                >
                  <OverviewIcon name={value === 'seller' ? 'sprout' : 'briefcase'} size={18} />
                  <span>{t[value]}</span>
                </button>
              ))}
            </div>
            <div className="guide-reader-tools">
              <button
                type="button"
                className="guide-fullscreen-toggle"
                aria-pressed={fullscreen}
                aria-controls="guide-instructions"
                onClick={() => {
                  void toggleFullscreen()
                }}
              >
                <OverviewIcon name={fullscreen ? 'close' : 'expand'} size={17} />
                {vi
                  ? fullscreen
                    ? 'Thoát toàn màn hình'
                    : 'Toàn màn hình'
                  : fullscreen
                    ? 'Exit full screen'
                    : 'Full screen'}
              </button>
            </div>
          </div>
          <div className="guide-book-stage" id="guide-start">
            <div
              className="guide-notebook"
              id="guide-instructions"
              data-compact={compact}
              data-direction={turning?.direction}
              tabIndex={0}
              role="region"
              aria-label={guideLabels[locale]}
              aria-busy={!!turning}
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight') {
                  event.preventDefault()
                  turnPage(page + 1)
                }
                if (event.key === 'ArrowLeft') {
                  event.preventDefault()
                  turnPage(page - 1)
                }
                if (event.key === 'Home') {
                  event.preventDefault()
                  turnPage(0)
                }
                if (event.key === 'End') {
                  event.preventDefault()
                  turnPage(spreadCount - 1)
                }
              }}
              onTouchStart={(event) => {
                const touch = event.touches[0]
                touchStart.current = { x: touch.clientX, y: touch.clientY }
              }}
              onTouchEnd={(event) => {
                const start = touchStart.current
                touchStart.current = null
                if (!start) return
                const touch = event.changedTouches[0]
                const dx = touch.clientX - start.x
                if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(touch.clientY - start.y) * 1.5)
                  turnPage(page + (dx < 0 ? 1 : -1))
              }}
              onTouchCancel={() => {
                touchStart.current = null
              }}
            >
              {sheet(firstSheet)}
              {!compact && sheet(firstSheet + 1)}
              {turning && (
                <>
                  {!compact && (
                    <div
                      className={`guide-stationary-sheet guide-stationary-${turning.direction}`}
                      aria-hidden="true"
                      inert
                    >
                      {sheet(turning.from * 2 + (turning.direction === 'next' ? 0 : 1))}
                    </div>
                  )}
                  <GuideTurningSheet
                    direction={turning.direction}
                    onComplete={finishTurn}
                    front={sheet(turning.from * sheetsPerView + (!compact && turning.direction === 'next' ? 1 : 0))}
                    back={sheet(firstSheet + (!compact && turning.direction === 'previous' ? 1 : 0))}
                  />
                </>
              )}
            </div>
            <button
              type="button"
              className="guide-edge guide-edge-previous"
              aria-label={vi ? 'Trang trước' : 'Previous page'}
              disabled={page === 0 || !!turning}
              onClick={() => turnPage(page - 1)}
            >
              <OverviewIcon name="chevron" size={32} />
            </button>
            <button
              type="button"
              className="guide-edge guide-edge-next"
              aria-label={vi ? 'Trang sau' : 'Next page'}
              disabled={page === spreadCount - 1 || !!turning}
              onClick={() => turnPage(page + 1)}
            >
              <OverviewIcon name="chevron" size={32} />
            </button>
          </div>
          <nav className="guide-pagination" aria-label={vi ? 'Lật trang hướng dẫn' : 'Turn guide pages'}>
            <button type="button" disabled={page === 0 || !!turning} onClick={() => turnPage(page - 1)}>
              <OverviewIcon name="arrow" size={17} />
              {vi ? 'Trang trước' : 'Previous'}
            </button>
            <span role="status" aria-live="polite">
              {vi ? 'Trang' : 'Page'} {firstSheet + 1}
              {!compact ? `–${firstSheet + 2}` : ''} / {compact ? steps.length + 1 : spreadCount * 2}
              <small>{t[role]}</small>
            </span>
            <button type="button" disabled={page === spreadCount - 1 || !!turning} onClick={() => turnPage(page + 1)}>
              {vi ? 'Trang sau' : 'Next'}
              <OverviewIcon name="arrow" size={17} />
            </button>
          </nav>
          <button
            type="button"
            className="guide-contents-button"
            disabled={page === 0 || !!turning}
            onClick={() => turnPage(0)}
          >
            <OverviewIcon name="list" size={15} />
            {vi ? 'Về mục lục' : 'Back to contents'}
          </button>
        </div>
        <section className="guide-faq" id="guide-faq" aria-labelledby="guide-faq-title">
          <div>
            <p className="guide-kicker">VYGO · FAQ</p>
            <h2 id="guide-faq-title">{t.faq}</h2>
            <p className="guide-muted">
              {vi
                ? 'Một vài giải đáp giúp bạn sử dụng VYGO thuận tiện hơn.'
                : 'A few answers to help you get more from VYGO.'}
            </p>
          </div>
          <div className="guide-faq-list">
            {t.questions.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <span className="guide-faq-plus">
                    <OverviewIcon name="plus" size={18} />
                  </span>
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="guide-bottom">
          <div>
            <h2>{vi ? 'Sẵn sàng bắt đầu cùng VYGO?' : 'Ready to get started with VYGO?'}</h2>
            <p>
              {vi ? 'Mở khu vực của bạn và thực hiện bước đầu tiên.' : 'Open your workspace and take the first step.'}
            </p>
          </div>
          <div className="guide-actions">
            <Link className="button" to="/account">
              {t.account}
              <OverviewIcon name="arrow" size={17} />
            </Link>
            <Link className="text-link" to="/suppliers">
              {t.suppliers}
            </Link>
          </div>
        </section>
      </div>
    </div>
  )
}
