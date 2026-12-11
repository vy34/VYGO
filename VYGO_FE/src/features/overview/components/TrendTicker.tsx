import OverviewIcon, { type OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import type { Locale } from '../../../shared/i18n/messages'
import { trendMessages } from '../i18n/trendMessages'
import TrendGrowthBadge from './TrendGrowthBadge'

export default function TrendTicker({
  icon,
  label,
  value,
  previous,
  note,
  number,
  locale,
}: {
  icon: OverviewIconName
  label: string
  value: number
  previous?: number
  note?: string
  number: Intl.NumberFormat
  locale: Locale
}) {
  const copy = trendMessages[locale]
  const growth = previous ? ((value - previous) * 100) / previous : null
  const showGrowth = previous !== undefined && (previous > 0 || value > 0)
  return (
    <div className="trend-ticker-item">
      <dt>
        <OverviewIcon name={icon} size={15} />
        {label}
      </dt>
      <dd>
        <strong>{number.format(value)}</strong>
        {showGrowth && <TrendGrowthBadge growth={growth} active={value > 0} locale={locale} />}
        {(note || (showGrowth && growth !== null)) && <small>{note ?? copy.versus}</small>}
      </dd>
    </div>
  )
}
