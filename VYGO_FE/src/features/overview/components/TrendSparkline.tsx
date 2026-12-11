import type { Locale } from '../../../shared/i18n/messages'
import { trendMessages } from '../i18n/trendMessages'
import { monthLabels } from '../model/marketTrendView'

export default function TrendSparkline({
  values,
  end,
  locale,
  falling = false,
}: {
  values: number[]
  end: string
  locale: Locale
  falling?: boolean
}) {
  const copy = trendMessages[locale]
  const labels = monthLabels(values.length, end, locale)
  const width = 112
  const height = 34
  const pad = 4
  const max = Math.max(1, ...values)
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0
  const points = values.map((value, index) => [pad + index * step, height - pad - (value / max) * (height - pad * 2)])
  const line = points.map((point) => point.join(',')).join(' ')
  const last = points[points.length - 1]
  return (
    <svg
      className={`trend-sparkline${falling ? ' trend-sparkline--down' : ''}`}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={copy.monthlyLabel(values.map((value, index) => `${labels[index]}: ${value}`).join(', '))}
    >
      {points.length > 1 && (
        <polygon
          className="trend-sparkline-area"
          points={`${pad},${height - pad} ${line} ${width - pad},${height - pad}`}
        />
      )}
      <polyline points={line} />
      {last && <circle className="trend-sparkline-last" cx={last[0]} cy={last[1]} r={3} />}
      {points.map(([x, y], index) => (
        <g key={index} className="trend-sparkline-hit">
          <title>{copy.month(labels[index], values[index])}</title>
          <rect x={x - step / 2} y={0} width={Math.max(step, 8)} height={height} />
          <circle cx={x} cy={y} r={3} />
        </g>
      ))}
    </svg>
  )
}
