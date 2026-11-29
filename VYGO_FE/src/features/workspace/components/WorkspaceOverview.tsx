import type { ReactNode } from 'react'
import { Link } from 'react-router'
import OverviewIcon, { type OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OrderActivityCharts from './OrderActivityCharts'
import '../styles/workspace-overview.css'

type WorkspaceOverviewProps = {
  workspace: 'buyer' | 'seller'
  title: [string, string]
  account?: { name: string; to: string }
  artwork: { src: string; width: number; height: number }
  navigationLabel: string
  links: { to: string; label: string; icon: OverviewIconName }[]
  metricsLabel: string
  metrics: { to: string; label: string; note: string; count?: number }[]
  loading: boolean
  work: ReactNode
  children?: ReactNode
}

export default function WorkspaceOverview({
  workspace,
  title,
  account,
  artwork,
  navigationLabel,
  links,
  metricsLabel,
  metrics,
  loading,
  work,
  children,
}: WorkspaceOverviewProps) {
  const { locale } = useLocale()
  const number = new Intl.NumberFormat(locale)
  const attentionLabel = locale === 'vi' ? 'Thông báo công việc' : 'Work updates'
  const workHeadingId = `${workspace}-work-heading`

  return (
    <div className={`workspace-overview workspace-overview--${workspace}`}>
      <header className="workspace-overview-heading workspace-overview-inner">
        <div className="workspace-overview-identity">
          {account && (
            <Link to={account.to} className="workspace-overview-account">
              <OverviewIcon name="briefcase" size={17} />
              {account.name}
            </Link>
          )}
        </div>
        <div className="workspace-overview-lead">
          <div className="workspace-overview-intro">
            <h1>
              {title[0]} <em>{title[1]}</em>
            </h1>
            <nav className="workspace-overview-links" aria-label={navigationLabel}>
              {links.map(({ to, label, icon }, index) => (
                <Link to={to} key={to} className={index === 0 ? 'workspace-overview-primary' : undefined}>
                  <OverviewIcon name={icon} size={index === 0 ? 19 : 17} />
                  {label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="workspace-overview-landscape" aria-hidden="true">
            <img {...artwork} alt="" />
          </div>
        </div>
        <div className="workspace-overview-register">
          <ul className="workspace-overview-metrics" aria-label={metricsLabel} aria-busy={loading}>
            {metrics.map(({ to, label, note, count }) => (
              <li key={to}>
                <Link to={to}>
                  <span className="workspace-metric-value">
                    {count !== undefined ? number.format(count) : <span aria-hidden="true">—</span>}
                  </span>
                  <span className="workspace-metric-caption">
                    <strong>{label}</strong>
                    <small>{note}</small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <a href={`#${workHeadingId}`}>
            <OverviewIcon name="bell" size={18} />
            {attentionLabel}
          </a>
        </div>
        {children}
      </header>
      <section className="workspace-work-queue" aria-labelledby={workHeadingId}>
        <div className="workspace-overview-inner">
          <h2 id={workHeadingId} className="workspace-work-heading" tabIndex={-1}>
            <OverviewIcon name="bell" size={18} />
            {attentionLabel}
          </h2>
          <div className="workspace-work-items">{work}</div>
        </div>
      </section>
      <div className="workspace-overview-activity workspace-overview-inner">
        <OrderActivityCharts workspace={workspace} />
      </div>
    </div>
  )
}
