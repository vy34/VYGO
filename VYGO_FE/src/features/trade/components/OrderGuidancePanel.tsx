import { Link } from 'react-router'
import type { SalesDoc } from '../api/salesTypes'
import { guidanceStageLabel, orderTaskLabel, responsibleLabel } from '../model/orderGuidance'
import '../styles/order-guidance.css'

export default function OrderGuidancePanel({
  doc,
  base,
  vi,
  busy,
  onChoose,
  onView,
}: {
  doc: SalesDoc
  base: string
  vi: boolean
  busy: boolean
  onChoose: (action: string) => void
  onView: (tab: string) => void
}) {
  const guidance = doc.guidance
  if (!guidance) return null
  const primary = guidance.tasks.find((task) => task.canAct) ?? guidance.tasks[0]
  return (
    <section className="order-guidance" aria-label={vi ? 'Việc cần làm tiếp theo' : 'Next steps'}>
      <h3>{guidanceStageLabel(guidance.stage, vi)}</h3>
      {primary && (
        <p>
          <strong>{vi ? 'Tiếp theo' : 'Next'}: </strong>
          {responsibleLabel(primary.responsibleParty, vi)} · {orderTaskLabel(primary, doc.currency, vi)}
        </p>
      )}
      {guidance.tasks.length > 0 && (
        <details>
          <summary>{vi ? 'Các việc của hai bên' : 'Work for both parties'}</summary>
          <ul>
            {guidance.tasks.map((task, index) => (
              <li key={`${task.code}-${task.documentId}-${index}`}>
                <span>
                  <strong>{responsibleLabel(task.responsibleParty, vi)}</strong> ·{' '}
                  {orderTaskLabel(task, doc.currency, vi)}
                </span>
                {task.documentId !== doc.id ? (
                  <Link
                    to={
                      task.action?.startsWith('Create:') && task.canAct
                        ? `${base}?source=${task.documentId}&kind=${task.action.slice(7)}`
                        : `${base}/${task.documentId}`
                    }
                  >
                    {task.action?.startsWith('Create:') && task.canAct
                      ? vi
                        ? 'Thực hiện'
                        : 'Take action'
                      : task.documentNumber}
                  </Link>
                ) : (
                  task.canAct &&
                  task.action && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (task.action === 'Create:Payment') onView('payment')
                        else if (task.action === 'ViewCommission') onView('commission')
                        else if (task.action === 'ViewProgress' || task.action === 'ViewCase')
                          onView(doc.kind === 'Order' ? 'delivery' : 'flow')
                        else if (task.action) onChoose(task.action)
                      }}
                    >
                      {task.action.startsWith('View')
                        ? vi
                          ? 'Xem chi tiết'
                          : 'View details'
                        : vi
                          ? 'Thực hiện'
                          : 'Take action'}
                    </button>
                  )
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {guidance.completionBlockers.length > 0 && (
        <details>
          <summary>
            {vi
              ? `${doc.completedAt ? 'Chưa thể tất toán' : 'Chưa thể hoàn thành giao dịch'} · ${guidance.completionBlockers.length} việc cần xử lý`
              : `${doc.completedAt ? 'Settlement' : 'Trade completion'} blocked · ${guidance.completionBlockers.length} requirements`}
          </summary>
          <ul>
            {guidance.completionBlockers.map((task, index) => (
              <li key={index}>
                {responsibleLabel(task.responsibleParty, vi)} · {orderTaskLabel(task, doc.currency, vi)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
