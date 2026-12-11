import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import OrderListDeliveryDeadline from './OrderListDeliveryDeadline'
import { quotationExpired } from '../model/quotationValidity'
import { contractExpired } from '../model/contractValidity'
import { dueReminder } from '../model/marketplaceSalesList'
import type { SalesRegisterRow } from '../api/salesApi'

type Props = {
  doc: SalesRegisterRow
  selected: boolean
  quote: boolean
  contract: boolean
  base: string
  vi: boolean
  locale: string
  money: (value: number, currency: string) => string
  statusLabel: (doc: SalesRegisterRow) => string
  onSelect: () => void
  onOpen: () => void
}

/** One transaction row with payment-due reminder, delivery deadline and status. Double-click opens it. */
export default function MarketplaceSalesRow({
  doc,
  selected,
  quote,
  contract,
  base,
  vi,
  locale,
  money,
  statusLabel,
  onSelect,
  onOpen,
}: Props) {
  const reminder = dueReminder(doc)
  return (
    <tr
      data-due={reminder?.state}
      className={selected ? 'is-selected' : undefined}
      onDoubleClick={() => {
        onOpen()
      }}
    >
      <td>
        <input
          type="radio"
          name="marketplace-transaction"
          checked={selected}
          onChange={onSelect}
          aria-label={`${vi ? 'Chọn' : 'Select'} ${doc.number}`}
        />
      </td>
      <td>
        <time dateTime={doc.createdAt}>{new Date(doc.createdAt).toLocaleDateString(locale)}</time>
      </td>
      <td>
        <Link className="marketplace-table-reference" to={`${base}/${doc.id}`}>
          {doc.number}
        </Link>
        {quote && doc.validUntil && (
          <small>
            {vi ? 'Hiệu lực đến' : 'Valid until'} {new Date(doc.validUntil).toLocaleDateString(locale)}
          </small>
        )}
        {contract && doc.effectiveFrom && (
          <small>
            {vi ? 'Hiệu lực từ' : 'Effective from'}{' '}
            {new Date(`${doc.effectiveFrom}T00:00:00`).toLocaleDateString(locale)}
          </small>
        )}
      </td>
      <td className="marketplace-table-partner">{doc.isBuyer ? doc.sellerName : doc.buyerName}</td>
      <td>{doc.destination}</td>
      <td className="marketplace-table-number">
        <strong>{money(doc.total, doc.currency)}</strong>
        {reminder && (
          <span className="payment-due-badge" data-tone={reminder.state}>
            <OverviewIcon name="bell" size={13} />
            {reminder.state === 'today'
              ? vi
                ? 'Đến hạn hôm nay'
                : 'Due today'
              : reminder.state === 'overdue'
                ? `${vi ? 'Quá hạn' : 'Overdue'}${
                    doc.paymentSchedule?.overdue ? `: ${money(doc.paymentSchedule.overdue, doc.currency)}` : ''
                  }`
                : vi
                  ? `Còn ${reminder.days} ngày`
                  : `${reminder.days} day(s) left`}
          </span>
        )}
        {doc.kind === 'Order' && doc.paymentSchedule && !reminder && (
          <small className="marketplace-payment-deadline" data-overdue={doc.paymentSchedule.overdue > 0}>
            {doc.paymentSchedule.overdue > 0
              ? `${vi ? 'Quá hạn' : 'Overdue'}: ${money(doc.paymentSchedule.overdue, doc.currency)}`
              : doc.paymentSchedule.nextDueOn
                ? `${vi ? 'Hạn tiếp' : 'Next due'}: ${new Date(`${doc.paymentSchedule.nextDueOn}T00:00:00`).toLocaleDateString(locale)}`
                : !doc.paymentSchedule.hasTerms
                  ? vi
                    ? 'Chưa xác định hạn'
                    : 'Due date not agreed'
                  : ''}
          </small>
        )}
      </td>
      {contract && (
        <td>
          {doc.effectiveUntil ? (
            <time dateTime={doc.effectiveUntil}>
              {new Date(`${doc.effectiveUntil}T00:00:00`).toLocaleDateString(locale)}
            </time>
          ) : (
            '—'
          )}
        </td>
      )}
      <td>
        <span
          className="marketplace-sales-status"
          data-state={
            quotationExpired(doc) || contractExpired(doc)
              ? 'Expired'
              : doc.isBuyer && doc.completedAt
                ? 'TransactionCompleted'
                : doc.workflowStatus || doc.state
          }
        >
          {statusLabel(doc)}
          {doc.workflowStatus !== 'OnHold' && doc.onHold && ` · ${vi ? 'Đang tạm dừng' : 'On hold'}`}
        </span>
        {doc.kind === 'Order' && doc.deliveryTiming && (
          <OrderListDeliveryDeadline
            timing={doc.deliveryTiming}
            workflowStatus={doc.workflowStatus}
            awaitingAgreement={['AwaitingSeller', 'Approved', 'ChangesRequested'].includes(doc.state)}
            amendmentPath={
              !doc.onHold && doc.workflowStatus !== 'OnHold'
                ? `${base}/${doc.id}?tab=${doc.state === 'Accepted' ? 'process' : 'flow'}`
                : undefined
            }
            vi={vi}
          />
        )}
      </td>
    </tr>
  )
}
