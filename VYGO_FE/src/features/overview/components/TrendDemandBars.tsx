import type { Locale } from '../../../shared/i18n/messages'
import { tagName } from '../../suppliers/api/suppliersApi'
import type { NextTrend } from '../api/marketTrendsApi'
import { trendMessages } from '../i18n/trendMessages'
import { monthLabels } from '../model/marketTrendView'

/**
 * Monthly demand as bars: completed months solid, the current month as what has come in inside its estimate, and the
 * forecast months as outlined bars.
 */
export default function TrendDemandBars({ item, end, locale }: { item: NextTrend; end: string; locale: Locale }) {
  const copy = trendMessages[locale]
  const completed = item.monthly.slice(0, -1)
  const sofar = item.monthly[item.monthly.length - 1] ?? 0
  const labels = [
    ...monthLabels(item.monthly.length, end, locale),
    ...item.forecast.map((month) => monthLabels(1, `${month.month}-01T00:00:00Z`, locale)[0]),
  ]
  const bars = [
    ...completed.map((value) => ({ kind: 'actual' as const, value })),
    { kind: 'current' as const, value: item.currentMonthEstimate },
    ...item.forecast.map((month) => ({ kind: 'forecast' as const, value: month.expected })),
  ]
  const width = 120
  const height = 36
  const gap = 3
  const barWidth = (width - gap * (bars.length - 1)) / bars.length
  const max = Math.max(1, ...bars.map((bar) => bar.value))
  const h = (value: number) => Math.max(value > 0 ? 2 : 0, (value / max) * (height - 2))
  return (
    <svg
      className="trend-bars"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={copy.next.chartLabel(tagName(item.category, locale))}
    >
      {bars.map((bar, index) => {
        const x = index * (barWidth + gap)
        const forecast = item.forecast[index - completed.length - 1]
        return (
          <g key={index} className={`trend-bar-${bar.kind}`}>
            <title>
              {bar.kind === 'actual'
                ? copy.next.point.actual(labels[index], bar.value)
                : bar.kind === 'current'
                  ? copy.next.point.estimate(labels[index], bar.value, sofar)
                  : copy.next.point.forecast(labels[index], bar.value, forecast.low, forecast.high)}
            </title>
            <rect x={x} y={height - h(bar.value)} width={barWidth} height={h(bar.value)} rx={1.5} />
            {bar.kind === 'current' && (
              <rect
                className="trend-bar-sofar"
                x={x}
                y={height - h(Math.min(sofar, bar.value))}
                width={barWidth}
                height={h(Math.min(sofar, bar.value))}
                rx={1.5}
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}
