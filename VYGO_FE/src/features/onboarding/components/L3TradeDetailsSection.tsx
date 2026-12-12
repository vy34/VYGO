import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { countries } from '../../../shared/data/countries'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import type { Locale } from '../../../shared/i18n/messages'
import type { L3Detail, L3Draft, L3OrderPage } from '../api/l3Api'
import L3DraftField, { L3FieldLabel } from './L3DraftField'

type Props = {
  detail: L3Detail
  draft: L3Draft
  onChange: (draft: L3Draft) => void
  orders: L3OrderPage | null
  ordersLoading: boolean
  busy: boolean
  canEdit: boolean
  vi: boolean
  locale: Locale
  onLoadMoreOrders: (nextPage: number) => void
}

/** Section 02 of the seller's L3 application: category, trade type/source, VYGO order and trade facts. */
export default function L3TradeDetailsSection({
  detail,
  draft,
  onChange,
  orders,
  ordersLoading,
  busy,
  canEdit,
  vi,
  locale,
  onLoadMoreOrders,
}: Props) {
  const fieldDisabled = busy || !canEdit
  return (
    <fieldset
      className="verification-detail-section l3-document-section"
      disabled={busy}
      aria-labelledby="l3-section-02"
    >
      <h4 id="l3-section-02" className="verification-section-title">
        <span className="verification-section-number" aria-hidden="true">
          02
        </span>
        {vi ? 'Thông tin giao dịch' : 'Trade details'}
        <OverviewIcon name="handshake" size={20} />
      </h4>
      <label data-field-size="standard">
        <L3FieldLabel label={vi ? 'Nhóm hàng đề nghị *' : 'Requested category *'} />
        <select
          name="category"
          value={draft.category}
          disabled={!canEdit}
          onChange={(e) => onChange({ ...draft, category: e.target.value })}
        >
          {onboardingMessages[locale].choices.category.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
          <option value="other">{vi ? 'Nông sản khác' : 'Other agricultural products'}</option>
        </select>
      </label>
      <label data-field-size="standard">
        <L3FieldLabel label={vi ? 'Loại giao dịch *' : 'Trade type *'} />
        <select
          name="tradeType"
          value={draft.tradeType}
          disabled={!canEdit}
          onChange={(e) =>
            onChange({
              ...draft,
              tradeType: e.target.value,
              country: e.target.value === 'Domestic' ? 'VN' : draft.country,
            })
          }
        >
          <option value="Export">{vi ? 'Xuất khẩu' : 'Export'}</option>
          <option value="Domestic">{vi ? 'Trong nước' : 'Domestic'}</option>
        </select>
      </label>
      <label data-field-size="standard">
        <L3FieldLabel label={vi ? 'Nguồn giao dịch *' : 'Trade source *'} />
        <select
          name="source"
          value={draft.source}
          disabled={!canEdit}
          onChange={(e) => onChange({ ...draft, source: e.target.value, orderId: null, tradeDate: null })}
        >
          <option value="External">{vi ? 'Ngoài VYGO' : 'Outside VYGO'}</option>
          <option value="VYGO">{vi ? 'Đơn hàng trên VYGO' : 'VYGO order'}</option>
        </select>
      </label>
      {draft.source === 'VYGO' && (
        <div>
          <label data-field-size="text">
            <L3FieldLabel label={vi ? 'Đơn VYGO đã hoàn tất *' : 'Completed VYGO order *'} />
            <select
              name="orderId"
              value={draft.orderId ?? ''}
              disabled={!canEdit}
              onChange={(e) => {
                const order = orders?.items.find((o) => o.id === e.target.value)
                onChange({
                  ...draft,
                  orderId: e.target.value || null,
                  tradeReference: order?.number ?? draft.tradeReference,
                  tradeDate: order ? new Date(order.completedAt).toISOString().slice(0, 10) : null,
                })
              }}
            >
              <option value="">{vi ? 'Chọn đơn hàng' : 'Select an order'}</option>
              {draft.orderId && !orders?.items.some((o) => o.id === draft.orderId) && (
                <option value={draft.orderId}>{draft.tradeReference}</option>
              )}
              {orders?.items.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.number} · {o.buyerName} · {o.destination}
                </option>
              ))}
            </select>
          </label>
          {orders && orders.page * orders.pageSize < orders.totalCount && (
            <div className="l3-actions">
              <button type="button" disabled={ordersLoading || busy} onClick={() => onLoadMoreOrders(orders.page + 1)}>
                {ordersLoading ? (vi ? 'Đang tải…' : 'Loading…') : vi ? 'Xem thêm đơn hàng' : 'Load more orders'}
              </button>
            </div>
          )}
        </div>
      )}
      {detail.orderEvidence && (
        <aside
          className="l3-order-summary"
          aria-label={vi ? 'Đơn được đối chiếu khi nộp' : 'Order evidence at submission'}
        >
          <div className="l3-order-summary-heading">
            <span>{vi ? 'Đơn đối chiếu khi nộp' : 'Order at submission'}</span>
            <strong>{detail.orderEvidence.number}</strong>
          </div>
          <dl>
            <div>
              <dt>{vi ? 'Người mua' : 'Buyer'}</dt>
              <dd>{detail.orderEvidence.buyerName}</dd>
            </div>
            <div>
              <dt>{vi ? 'Nơi giao hàng' : 'Delivery destination'}</dt>
              <dd>{detail.orderEvidence.destination}</dd>
            </div>
            <div>
              <dt>{vi ? 'Mặt hàng' : 'Products'}</dt>
              <dd>{detail.orderEvidence.items.join(', ')}</dd>
            </div>
            <div>
              <dt>{vi ? 'Lần nhận hàng đã xác nhận' : 'Confirmed goods receipts'}</dt>
              <dd>{detail.orderEvidence.confirmedDeliveries}</dd>
            </div>
          </dl>
        </aside>
      )}
      <label data-field-size="standard">
        <L3FieldLabel label={vi ? 'Quốc gia giao dịch *' : 'Trade country *'} />
        <select
          name="country"
          value={draft.country}
          disabled={!canEdit || draft.tradeType === 'Domestic'}
          onChange={(e) => onChange({ ...draft, country: e.target.value })}
        >
          <option value="">{vi ? 'Chọn quốc gia' : 'Select country'}</option>
          {countries.map((country) => (
            <option key={country.code} value={country.code}>
              {country[locale]}
            </option>
          ))}
        </select>
      </label>
      <L3DraftField
        draft={draft}
        onChange={onChange}
        disabled={fieldDisabled}
        name="tradeReference"
        label={vi ? 'Số tham chiếu giao dịch *' : 'Trade reference *'}
        size="code"
      />
      {draft.source === 'VYGO' ? (
        <label data-field-size="short">
          <L3FieldLabel label={vi ? 'Ngày hoàn tất đơn' : 'Order completion date'} />
          <input
            id="l3-trade-date"
            type="text"
            readOnly
            value={draft.tradeDate?.split('-').reverse().join('/') ?? ''}
          />
        </label>
      ) : (
        <L3DraftField
          draft={draft}
          onChange={onChange}
          disabled={fieldDisabled}
          name="tradeDate"
          label={vi ? 'Ngày giao dịch *' : 'Trade date *'}
          size="short"
          type="date"
        />
      )}
      <L3DraftField
        draft={draft}
        onChange={onChange}
        disabled={fieldDisabled}
        name="scope"
        label={vi ? 'Ngành hàng / phạm vi đề nghị *' : 'Product / requested scope *'}
        maxLength={1000}
      />
    </fieldset>
  )
}
