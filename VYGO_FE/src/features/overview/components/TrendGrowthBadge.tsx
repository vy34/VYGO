import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { Locale } from '../../../shared/i18n/messages'
import { trendMessages } from '../i18n/trendMessages'

export default function TrendGrowthBadge({
  growth,
  active,
  locale,
}: {
  growth: number | null
  active: boolean
  locale: Locale
}) {
  const copy = trendMessages[locale]
  if (growth === null) {
    if (!active) return null
    return <span className="trend-growth trend-growth--up">{copy.newSignal}</span>
  }
  const direction = growth > 0 ? 'up' : growth < 0 ? 'down' : 'flat'
  const value = new Intl.NumberFormat(locale, { maximumFractionDigits: 0, signDisplay: 'exceptZero' }).format(growth)
  return (
    <span className={`trend-growth trend-growth--${direction}`}>
      {direction !== 'flat' && <OverviewIcon name={direction} size={12} />}
      {value}%
    </span>
  )
}
