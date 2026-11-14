import type { SalesDoc, SalesTeam } from './salesApi'
import { actionLabel } from './salesApi'
import './sales-history.css'

export default function SalesHistory({ doc, team, vi }: { doc: SalesDoc | null; team: SalesTeam[]; vi: boolean }) {
  const t = (vn: string, en: string) => vi ? vn : en
  const mode = ({ Sequential: t('Tuần tự', 'Sequential'), All: t('Song song — tất cả', 'Parallel — all'), Any: t('Song song — một người', 'Parallel — any') } as Record<string, string>)[doc?.approvalMode ?? ''] ?? doc?.approvalMode
  const rounds = [...new Set(doc?.approvals.map(approval => approval.round) ?? [])].sort((a, b) => b - a)
  const displayedRounds = rounds.some(round => round > 0) ? rounds.filter(round => round > 0) : rounds
  const events = [...doc?.events ?? []].filter(event => doc?.kind !== 'Quotation' || event.action !== 'Message').reverse()
  return <div className="sales-tab-content sales-history">
    {doc?.kind !== 'Quotation' && <section className="sales-history-section" aria-label={t('Quy trình duyệt', 'Approval route')}>
      <header className="sales-history-heading"><h3>{t('Quy trình duyệt', 'Approval route')}</h3>{mode && <span className="sales-history-mode">{mode}</span>}</header>
      {displayedRounds.length ? displayedRounds.map(round => <div key={round} className="sales-history-round">
        <p className="sales-history-caption">{round === 0 ? t('Người duyệt dự kiến · Chưa trình duyệt', 'Planned reviewers · Not submitted') : `${t('Vòng duyệt', 'Approval round')} ${round}`}</p>
        <div className="sales-history-table-scroll"><table className="sales-history-table"><thead><tr><th scope="col">{t('Thứ tự', 'Order')}</th><th scope="col">{t('Người duyệt', 'Reviewer')}</th><th scope="col">{t('Trạng thái', 'Status')}</th></tr></thead><tbody>
          {doc?.approvals.filter(approval => approval.round === round).sort((a, b) => a.position - b.position).map(approval => {
            const status = approval.approved ? 'approved' : round === 0 ? 'planned' : approval.active ? 'pending' : 'ended'
            return <tr key={`${round}-${approval.userId}`}><td className="sales-history-order">{approval.position + 1}</td><td>{team.find(member => member.organizationId === doc.organizationId && member.userId === approval.userId)?.name || (approval.userId === doc.organizationId ? doc.sellerName : approval.userId)}</td><td><span className="sales-history-status" data-status={status}>{status === 'approved' ? t('Đã duyệt', 'Approved') : status === 'planned' ? t('Chưa trình duyệt', 'Not submitted') : status === 'pending' ? t('Chờ duyệt', 'Pending approval') : t('Đã kết thúc', 'Ended')}</span></td></tr>
          })}
        </tbody></table></div>
      </div>) : <p className="sales-history-empty">{t('Chưa có quy trình duyệt được ghi nhận.', 'No approval route recorded yet.')}</p>}
    </section>}
    <section className="sales-history-section" aria-label={t('Lịch sử chứng từ', 'Document history')}>
      <header className="sales-history-heading"><h3>{t('Lịch sử chứng từ', 'Document history')}</h3><span className="sales-history-caption">{events.length} {t('thao tác', 'events')}</span></header>
      {events.length ? <div className="sales-history-table-scroll"><table className="sales-history-table sales-history-events"><thead><tr><th scope="col">{t('Thời gian', 'Time')}</th><th scope="col">{t('Thao tác', 'Action')}</th><th scope="col">{t('Nội dung', 'Details')}</th></tr></thead><tbody>{events.map((event, index) => {
        const date = new Date(event.createdAt)
        return <tr key={`${event.createdAt}-${index}`}><td><time dateTime={event.createdAt}><span>{date.toLocaleDateString('en-GB')}</span><span className="sales-history-time">{date.toLocaleTimeString('en-GB', { hour12: false })}</span></time></td><td><strong>{actionLabel(event.action, vi)}</strong></td><td className="sales-history-message">{event.message}</td></tr>
      })}</tbody></table></div> : <p className="sales-history-empty">{t('Chưa có lịch sử chứng từ.', 'No document history yet.')}</p>}
    </section>
    {!!doc?.holds.length && <section className="sales-history-section" aria-label={t('Lịch sử tạm dừng', 'Hold history')}><header className="sales-history-heading"><h3>{t('Lịch sử tạm dừng', 'Hold history')}</h3></header><ul className="sales-history-holds">{doc.holds.map(hold => <li key={hold.id}><span className="sales-history-status" data-status={hold.active ? 'pending' : 'ended'}>{hold.active ? t('Đang tạm dừng', 'On hold') : t('Đã gỡ tạm dừng', 'Released')}</span><span className="sales-history-message">{hold.reason}</span></li>)}</ul></section>}
  </div>
}
