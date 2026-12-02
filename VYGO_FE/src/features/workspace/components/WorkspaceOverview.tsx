import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'
import OverviewIcon, { type OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OrderActivityCharts from './OrderActivityCharts'
import '../styles/workspace-overview.css'

type WorkspaceOverviewProps = {
  workspace: 'buyer' | 'seller'
  title: [string, string]
  account?: { name: string; to: string }
  navigationLabel: string
  links: { to: string; label: string; icon: OverviewIconName }[]
  metricsLabel: string
  metrics: { to: string; label: string; note: string; count?: number }[]
  loading: boolean
  work: ReactNode
  children?: ReactNode
}

const heroPhoto = '/images/overview/buyer-scallion-harvest.webp'

function greeting(vi: boolean, hour: number) {
  if (hour < 11) return vi ? 'Chào buổi sáng' : 'Good morning'
  if (hour < 18) return vi ? 'Chào buổi chiều' : 'Good afternoon'
  return vi ? 'Chào buổi tối' : 'Good evening'
}

export default function WorkspaceOverview({
  workspace,
  title,
  account,
  navigationLabel,
  links,
  metricsLabel,
  metrics,
  loading,
  work,
  children,
}: WorkspaceOverviewProps) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const number = new Intl.NumberFormat(locale)
  const now = new Date()
  const today = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(now)
  const workHeadingId = `${workspace}-work-heading`
  const [primary, ...secondary] = links

  return (
    <div className={`workspace-overview workspace-overview--${workspace}`}>
      <header className="workspace-overview-heading">
        <div className="workspace-overview-identity workspace-overview-inner">
          {account ? (
            <Link to={account.to} className="workspace-overview-account">
              <OverviewIcon name="briefcase" size={15} />
              <span>{account.name}</span>
            </Link>
          ) : (
            <span />
          )}
          <time className="workspace-overview-date" dateTime={now.toISOString().slice(0, 10)}>
            {today}
          </time>
        </div>

        <div className="workspace-overview-hero">
          <figure className="workspace-overview-photo" aria-hidden="true">
            <img src={heroPhoto} width={1800} height={1200} alt="" />
          </figure>
          <div className="workspace-overview-lead workspace-overview-inner">
            <div className="workspace-overview-intro">
              <p className="workspace-overview-greeting">{greeting(vi, now.getHours())}</p>
              <h1>
                {title[0]} <em>{title[1]}</em>
              </h1>
              <nav className="workspace-overview-links" aria-label={navigationLabel}>
                {primary && (
                  <Link to={primary.to} className="workspace-overview-primary">
                    {primary.label}
                    <OverviewIcon name="arrow" size={16} />
                  </Link>
                )}
                {secondary.map(({ to, label, icon }) => (
                  <Link to={to} key={to}>
                    <OverviewIcon name={icon} size={16} />
                    {label}
                  </Link>
                ))}
              </nav>
            </div>
          </div>
        </div>

        <div className="workspace-overview-inner">
          <ul
            className="workspace-overview-metrics"
            aria-label={metricsLabel}
            aria-busy={loading}
            style={{ '--metric-count': metrics.length } as CSSProperties}
          >
            {metrics.map(({ to, label, note, count }) => (
              <li key={label}>
                <Link to={to}>
                  <span className="workspace-metric-label">
                    {label}
                    <OverviewIcon name="arrow" size={14} />
                  </span>
                  <span className="workspace-metric-value">
                    {count !== undefined ? number.format(count) : <span aria-hidden="true">—</span>}
                  </span>
                  <small className="workspace-metric-note">{note}</small>
                </Link>
              </li>
            ))}
          </ul>
          {children}
        </div>
      </header>

      <section className="workspace-work-queue" aria-labelledby={workHeadingId}>
        <div className="workspace-overview-inner">{work}</div>
      </section>

      <div className="workspace-overview-activity workspace-overview-inner">
        <OrderActivityCharts workspace={workspace} />
      </div>
    </div>
  )
}
