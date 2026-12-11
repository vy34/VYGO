import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { ProfileMilestone } from '../model/sellerProfileForm'

type Props = {
  milestones: ProfileMilestone[]
  completion: number
  onOpen: (panel: number) => void
  vi: boolean
}

/** "Ready to connect" checklist; each item opens its panel and focuses the matching field. */
export default function SellerProfileCompletion({ milestones, completion, onOpen, vi }: Props) {
  return (
    <section className="sp-completion">
      <div className="sp-completion-title">
        <h2>{vi ? 'Sẵn sàng kết nối' : 'Ready to connect'}</h2>
        <strong>{completion}%</strong>
      </div>
      <progress
        value={completion}
        max={100}
        aria-label={vi ? 'Mức độ hoàn thiện gian hàng' : 'Required profile information completed'}
      />
      <p>
        {vi
          ? 'Hoàn thiện 7 nhóm nội dung để đối tác hiểu bạn hơn. Mức độ hoàn thiện không phải cấp xác minh.'
          : 'Complete these 7 sections to introduce your business. Profile completeness is separate from verification.'}
      </p>
      <ul>
        {milestones.map((item) => (
          <li key={item.target} className={item.complete ? 'is-complete' : ''}>
            <span>{item.complete ? <OverviewIcon name="check" size={12} /> : null}</span>
            <a
              href={`#${item.target}`}
              onClick={(event) => {
                event.preventDefault()
                onOpen(item.panel)
                requestAnimationFrame(() => document.getElementById(item.target)?.focus())
              }}
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
