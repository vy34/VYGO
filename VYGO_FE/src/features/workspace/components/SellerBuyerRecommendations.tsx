import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { supplierChatError } from '../../trade/api/supplierChatApi'
import type { SellerCustomerInsights } from '../api/workspaceApi'
import {
  countryName,
  customerStages,
  leadReason,
  leadTarget,
  leadTargetLabel,
  stageLabel,
  urgentActions,
  useConnectBuyer,
} from '../model/customerInsights'
import { WorkspaceOverviewCard } from './WorkspaceOverview'
import '../styles/seller-customers.css'

const stageKey = { Prospect: 'prospects', Requested: 'requested', Quoted: 'quoted', Customer: 'customers' } as const

/** Overview card: the seller's customer funnel and who to contact next. The overview loads the insights once. */
export default function SellerBuyerRecommendations({
  data,
  failed,
  onRetry,
}: {
  data?: SellerCustomerInsights
  failed: boolean
  onRetry: () => void
}) {
  const { locale, t } = useLocale()
  const vi = locale === 'vi'
  const number = new Intl.NumberFormat(locale)
  const { connect, connecting, error } = useConnectBuyer()

  const summary = data?.summary
  const needAction = summary?.needAction ?? 0
  const openDemands = summary?.openDemands ?? 0
  const top = data?.leads.filter((lead) => urgentActions.includes(lead.nextAction)).slice(0, 3)
  const shown = needAction > 0 ? top : data?.leads.slice(0, 3)
  const shownCount = shown?.length ?? 0

  return (
    <WorkspaceOverviewCard title={vi ? 'Khách hàng' : 'Customers'} icon="handshake" variant="buyers">
      <ul className="customer-funnel" aria-label={vi ? 'Khách hàng theo giai đoạn' : 'Customers by stage'}>
        {customerStages.map((stage) => (
          <li key={stage}>
            <Link to={`/seller/customers?stage=${stage}`}>
              <span>{stageLabel(stage, vi)}</span>
              <strong>{summary ? number.format(summary[stageKey[stage]]) : '—'}</strong>
            </Link>
          </li>
        ))}
      </ul>
      <div className="customer-overview-follow-ups">
        <h3>{needAction > 0 ? (vi ? 'Cần xử lý' : 'Needs attention') : vi ? 'Nên liên hệ' : 'Contact next'}</h3>
        {failed ? (
          <div role="alert">
            <p>{vi ? 'Chưa tải được dữ liệu khách hàng.' : 'Could not load customers.'}</p>
            <button
              type="button"
              className="text-link"
              onClick={() => {
                onRetry()
              }}
            >
              {t.retry}
            </button>
          </div>
        ) : !data ? (
          <p role="status">{vi ? 'Đang tổng hợp khách hàng…' : 'Gathering customers…'}</p>
        ) : !shown?.length ? (
          <p className="workspace-overview-note">
            {vi ? 'Chưa có khách hàng để liên hệ.' : 'No customers to contact yet.'}
          </p>
        ) : (
          <ul className="customer-mini-list">
            {shown.map((lead) => {
              const target = leadTarget(lead)
              const country = countryName(lead.country, vi)
              return (
                <li key={lead.buyerId}>
                  <Link className="customer-overview-company" to={`/seller/customers?buyer=${lead.buyerId}`}>
                    {lead.companyName}
                  </Link>
                  <small className="customer-overview-context">
                    {country && <span>{country} · </span>}
                    {leadReason(lead, locale, vi, { compact: true })}
                  </small>
                  {target &&
                    ('connect' in target ? (
                      <button
                        type="button"
                        className="customer-overview-action"
                        aria-label={vi ? `Kết nối với ${lead.companyName}` : `Connect with ${lead.companyName}`}
                        disabled={!!connecting}
                        onClick={() => void connect(lead.buyerId)}
                      >
                        {connecting === lead.buyerId ? '…' : leadTargetLabel(lead, vi)}
                      </button>
                    ) : (
                      <Link className="customer-overview-action" to={target.to}>
                        {leadTargetLabel(lead, vi)}
                        <OverviewIcon name="arrow" size={13} />
                      </Link>
                    ))}
                </li>
              )
            })}
          </ul>
        )}
        {!failed && needAction > shownCount && (
          <Link className="customer-overview-action" to="/seller/customers?stage=action">
            {vi ? 'Xem danh sách' : 'View list'}
            <OverviewIcon name="arrow" size={13} />
          </Link>
        )}
      </div>
      {openDemands > 0 && (
        <p className="workspace-overview-note">
          {number.format(openDemands)} {vi ? 'nhu cầu mua đang mở' : 'open buyer requests'}
        </p>
      )}
      {error != null && <p role="alert">{supplierChatError(error, vi)}</p>}
    </WorkspaceOverviewCard>
  )
}
