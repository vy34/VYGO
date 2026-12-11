import { useState, type KeyboardEvent } from 'react'
import { donutSegments } from '../model/adminOverview'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { MarketplaceOrder as Order } from '../../trade/api/marketplaceApi'

const colors = ['#2c805b', '#8eac4b', '#d6a328', '#aeafa0']

type Props = {
  orders: Order[] | null
  groups: number[]
  labels: string[]
  attempt: number
  loading: boolean
  vi: boolean
  number: (n: number | undefined) => string
  unavailable: string
}

/** Donut of order status groups; hovering or focusing a segment or legend row highlights it. */
export default function AdminOrderStatusChart({
  orders,
  groups,
  labels,
  attempt,
  loading,
  vi,
  number,
  unavailable,
}: Props) {
  const [activeGroup, setActiveGroup] = useState<number | null>(null)
  const completionRate = orders?.length ? Math.round((groups[0] / orders.length) * 100) : 0
  const segments = donutSegments(groups, orders?.length ?? 0, colors)
  const groupEvents = (index: number) => ({
    onPointerEnter: () => setActiveGroup(index),
    onPointerLeave: () => setActiveGroup(null),
    onFocus: () => setActiveGroup(index),
    onBlur: () => setActiveGroup(null),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActiveGroup(null)
    },
  })
  return (
    <section className="ad-panel ad-distribution" aria-labelledby="ad-distribution-title" aria-busy={loading}>
      <header className="ad-panel-heading">
        <div>
          <span className="ad-section-index">03 / {vi ? 'TIẾN ĐỘ' : 'PROGRESS'}</span>
          <h2 id="ad-distribution-title">{vi ? 'Trạng thái đơn hàng' : 'Order status'}</h2>
          <p>{vi ? 'Cơ cấu trạng thái · toàn bộ thời gian' : 'Status distribution · all time'}</p>
        </div>
        <OverviewIcon name="box" size={19} />
      </header>
      {orders ? (
        <>
          <div className="ad-donut" role="group" aria-label={vi ? 'Biểu đồ trạng thái đơn hàng' : 'Order status chart'}>
            <svg key={attempt} viewBox="0 0 172 172" className="ad-donut-ring">
              <circle cx="86" cy="86" r="75.5" fill="none" stroke="#edf0e9" strokeWidth="21" />
              {segments.map(
                (segment, index) =>
                  segment.length > 0 && (
                    <circle
                      className="ad-donut-segment"
                      key={labels[index]}
                      cx="86"
                      cy="86"
                      r="75.5"
                      fill="none"
                      stroke={segment.color}
                      strokeWidth="21"
                      pathLength="100"
                      strokeDasharray={`${segment.length} 100`}
                      strokeDashoffset={-segment.start}
                      transform="rotate(-90 86 86)"
                      tabIndex={0}
                      role="img"
                      aria-label={`${labels[index]}: ${groups[index]} (${Math.round(segment.length)}%)`}
                      data-muted={activeGroup !== null && activeGroup !== index}
                      {...groupEvents(index)}
                      style={{ animationDelay: `${index * 85}ms` }}
                    />
                  ),
              )}
            </svg>
            <div>
              <strong>{activeGroup === null ? `${completionRate}%` : number(groups[activeGroup])}</strong>
              <span>
                {activeGroup === null ? (vi ? 'giao dịch đã hoàn thành' : 'trades completed') : labels[activeGroup]}
              </span>
            </div>
            {activeGroup !== null && (
              <aside className="ad-chart-tooltip ad-donut-tooltip" role="tooltip">
                <strong>{labels[activeGroup]}</strong>
                <span>
                  {vi ? 'Số đơn hàng' : 'Orders'}
                  <b>{number(groups[activeGroup])}</b>
                </span>
                <span>
                  {vi ? 'Tỷ trọng' : 'Share'}
                  <b>{orders.length ? Math.round((groups[activeGroup] / orders.length) * 100) : 0}%</b>
                </span>
              </aside>
            )}
          </div>
          <ul className="ad-status-list">
            {labels.map((label, index) => (
              <li key={label} tabIndex={0} {...groupEvents(index)} data-active={activeGroup === index}>
                <span>
                  <i style={{ background: colors[index] }} />
                  {label}
                </span>
                <strong>
                  {number(groups[index])}
                  <small>{orders.length ? Math.round((groups[index] / orders.length) * 100) : 0}%</small>
                </strong>
              </li>
            ))}
          </ul>
          {orders.length === 0 ? (
            <p className="ad-chart-empty">{vi ? 'Chưa có đơn hàng trên sàn.' : 'No marketplace orders yet.'}</p>
          ) : (
            <p className="ad-chart-insight" data-attention={groups[2] > 0}>
              <span className="ad-insight-mark">{groups[2] > 0 ? '!' : '✓'}</span>
              {groups[2] > 0
                ? vi
                  ? `${number(groups[2])} đơn đang tạm dừng. Cần kiểm tra vụ việc.`
                  : `${number(groups[2])} orders on hold. Review open cases.`
                : groups[1] > 0
                  ? vi
                    ? `${number(groups[1])} đơn đang thực hiện, không có đơn tạm dừng.`
                    : `${number(groups[1])} orders in progress; none on hold.`
                  : vi
                    ? `${number(groups[0])}/${number(orders.length)} giao dịch đã hoàn thành, không có đơn đang thực hiện.`
                    : `${number(groups[0])}/${number(orders.length)} trades completed; none in progress.`}
            </p>
          )}
        </>
      ) : (
        <div className="ad-placeholder">{unavailable}</div>
      )}
    </section>
  )
}
