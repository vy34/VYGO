import type { ReactNode } from 'react'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import type { SalesDoc, SalesInput } from '../api/salesTypes'
import type { DeliveryMode } from '../api/salesOrderTypes'
import {
  deliveryAfterDays,
  quotationDeliveryDescription,
  shipmentDateLabel,
  shipmentToday,
  suggestShipByOn,
} from '../model/shipmentDeadline'
import DapPlaceChoice from './inputs/DapPlaceChoice'
import DeliveryMethodInput from './inputs/DeliveryMethodInput'
import IncotermInput from './inputs/IncotermInput'

type Props = {
  vi: boolean
  doc: SalesDoc | null
  input: SalesInput | null
  readOnlyQuotation: boolean
  showFormControls: boolean
  quotationDialog: boolean
  showSeparateDapPlace: boolean
  lockedPrice: boolean | undefined
  chooseDapPlace: (separate: boolean) => void
  update: <K extends keyof SalesInput>(key: K, value: SalesInput[K]) => void
  field: (label: string, key: keyof SalesInput, type?: string, size?: string) => ReactNode
  onChoose: (action: string) => void
  orderDeliveryDate: string
  orderDeliveryError: string
  onOrderDeliveryDateChange: (date: string) => void
  onViewOrderChanges: () => void
}

/** Delivery terms (destination, method, Incoterms, packaging) of a sales document. */
export default function SalesDeliveryTab({
  vi,
  doc,
  input,
  readOnlyQuotation,
  showFormControls,
  quotationDialog,
  showSeparateDapPlace,
  lockedPrice,
  chooseDapPlace,
  update,
  field,
  onChoose,
  orderDeliveryDate,
  orderDeliveryError,
  onOrderDeliveryDateChange,
  onViewOrderChanges,
}: Props) {
  const kind = input?.kind ?? doc?.kind
  const quote = kind === 'Quotation'
  const quoteOrder = kind === 'Order' && (input?.deliveryMode ?? doc?.deliveryMode)
  const commercial = kind === 'Contract' || kind === 'Order'
  const deliveryOn = quoteOrder ? doc?.officialDeliveryOn : doc?.shipByOn
  const suggested =
    showFormControls && commercial && !lockedPrice && !readOnlyQuotation
      ? suggestShipByOn(input?.paymentScheduleTerms)
      : null
  const awaitingSeller = doc?.kind === 'Order' && doc.state === 'AwaitingSeller'
  const canEnterDeliveryDate = awaitingSeller && doc.allowedActions.includes('ConfirmOrder')
  const canEditProposal = doc?.kind === 'Order' && doc.sellerEditingProposal && doc.allowedActions.includes('Edit')
  const amendment = doc?.kind === 'Order' ? doc.orderChanges : null
  return (
    <fieldset
      disabled={readOnlyQuotation}
      className={`sales-tab-content sales-control-group${quotationDialog ? ' quotation-delivery-fields' : ''}`}
    >
      {showFormControls ? (
        <>
          {field(
            input?.incoterm === 'DAP' && !showSeparateDapPlace
              ? vi
                ? 'Nơi nhận hàng / Địa điểm DAP'
                : 'Destination / DAP place'
              : vi
                ? 'Nơi nhận hàng'
                : 'Destination',
            'destination',
            'text',
            'text',
          )}
          <label data-field-size="standard">
            <span>{vi ? 'Hình thức giao hàng' : 'Delivery method'}</span>
            <DeliveryMethodInput
              value={input?.deliveryMethod ?? ''}
              onChange={(value) => update('deliveryMethod', value)}
              readOnly={!!lockedPrice}
            />
          </label>
          {quoteOrder && input && lockedPrice && (
            <>
              <label className="sales-delivery-date" data-field-size="short" htmlFor="order-requested-delivery">
                <span>{vi ? 'Ngày bàn giao mong muốn *' : 'Requested delivery date *'}</span>
                <LocalizedDateInput
                  id="order-requested-delivery"
                  value={input.requestedDeliveryOn ?? ''}
                  min={shipmentToday(input.paymentScheduleTerms)}
                  dayFirst
                  required
                  onChange={(date) => update('requestedDeliveryOn', date || null)}
                />
              </label>
              {input.deliveryMode === 'ProcessingTime' && input.deliveryLeadDays != null && (
                <small>
                  {vi ? 'Ngày dự kiến nếu xác nhận hôm nay' : 'Estimate if confirmed today'} ·{' '}
                  {shipmentDateLabel(
                    deliveryAfterDays(shipmentToday(input.paymentScheduleTerms), input.deliveryLeadDays),
                    vi,
                  )}
                </small>
              )}
              {input.deliveryMode === 'EstimatedDate' && input.quotedDeliveryOn && (
                <small>
                  {vi ? 'Ngày tham khảo trên báo giá' : 'Estimated date on quotation'} ·{' '}
                  {shipmentDateLabel(input.quotedDeliveryOn, vi)}
                </small>
              )}
            </>
          )}
          {quote && (
            <>
              <label data-field-size="standard">
                <span>{vi ? 'Cách xác định ngày bàn giao' : 'Delivery timing'}</span>
                <select
                  value={input?.deliveryMode ?? 'AtOrder'}
                  onChange={(event) => update('deliveryMode', event.target.value as DeliveryMode)}
                >
                  <option value="ProcessingTime">
                    {vi ? 'Theo thời gian xử lý đơn hàng' : 'By order processing time'}
                  </option>
                  <option value="EstimatedDate">
                    {vi ? 'Theo ngày bàn giao dự kiến' : 'By estimated delivery date'}
                  </option>
                  <option value="AtOrder">{vi ? 'Thỏa thuận khi đặt hàng' : 'Agree when ordering'}</option>
                </select>
              </label>
              {input?.deliveryMode === 'ProcessingTime' &&
                field(
                  vi ? 'Số ngày từ khi xác nhận đơn *' : 'Days from order confirmation *',
                  'deliveryLeadDays',
                  'number',
                  'short',
                )}
              {input?.deliveryMode === 'EstimatedDate' &&
                field(
                  vi ? 'Ngày bàn giao dự kiến *' : 'Estimated delivery date *',
                  'quotedDeliveryOn',
                  'date',
                  'short',
                )}
              {input?.deliveryMode === 'EstimatedDate' && (
                <small>
                  {vi
                    ? 'Ngày tham khảo có thể thỏa thuận lại khi đặt hàng.'
                    : 'This reference date can be revised when ordering.'}
                </small>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={!!input?.limitOrderQuantity}
                  onChange={(event) => update('limitOrderQuantity', event.target.checked)}
                />
                <span>
                  {vi
                    ? 'Giới hạn tổng lượng đặt theo số lượng báo giá của từng mặt hàng'
                    : 'Cap total orders at the quoted quantity per item'}
                </span>
              </label>
            </>
          )}
          {field(vi ? 'Ngày cần hàng' : 'Required date', 'neededOn', 'date', 'short')}
          {commercial && !(quoteOrder && lockedPrice) && (
            <div className="sales-ship-by-row">
              {field(
                `${quoteOrder ? (vi ? 'Ngày bàn giao đề xuất' : 'Proposed delivery date') : vi ? 'Hạn bàn giao' : 'Ship by'}${kind === 'Order' && !lockedPrice ? ' *' : ''}`,
                'shipByOn',
                'date',
                'short',
              )}
              {suggested && !input?.shipByOn && (
                <button
                  type="button"
                  aria-label={`${vi ? 'Dùng ngày gợi ý' : 'Use suggested date'} ${shipmentDateLabel(suggested, vi)}`}
                  onClick={(event) => {
                    update('shipByOn', suggested)
                    event.currentTarget.parentElement?.querySelector('input')?.focus()
                  }}
                >
                  {vi ? 'Gợi ý' : 'Suggested'} <time dateTime={suggested}>{shipmentDateLabel(suggested, vi)}</time>
                </button>
              )}
            </div>
          )}
          {field(vi ? 'Đóng gói' : 'Packaging', 'packaging', 'text', 'text')}
          <label data-field-size="standard">
            <span>Incoterms® 2020</span>
            <IncotermInput
              value={input?.incoterm ?? ''}
              onChange={(value) => update('incoterm', value)}
              readOnly={!!lockedPrice}
            />
          </label>
          {input?.incoterm === 'DAP' && (
            <DapPlaceChoice separate={showSeparateDapPlace} onChange={chooseDapPlace} disabled={!!lockedPrice} />
          )}
          {(input?.incoterm !== 'DAP' || showSeparateDapPlace) &&
            field(vi ? 'Địa điểm / Cảng Incoterm' : 'Incoterm named place', 'incotermPlace', 'text', 'text')}
        </>
      ) : (
        <dl>
          <dt>{vi ? 'Nơi giao' : 'Destination'}</dt>
          <dd>{doc?.destination}</dd>
          <dt>{vi ? 'Hình thức giao hàng' : 'Delivery method'}</dt>
          <dd>{doc?.deliveryMethod || ''}</dd>
          <dt>{vi ? 'Đóng gói' : 'Packaging'}</dt>
          <dd>{doc?.packaging}</dd>
          <dt>Incoterms® 2020</dt>
          <dd>
            {doc?.incoterm} {doc?.incotermPlace}
          </dd>
          <dt>{vi ? 'Ngày cần hàng' : 'Required date'}</dt>
          <dd>{doc?.neededOn ? shipmentDateLabel(doc.neededOn, vi) : ''}</dd>
          {quoteOrder && doc && (
            <>
              <dt>{vi ? 'Điều kiện bàn giao từ báo giá' : 'Quoted delivery terms'}</dt>
              <dd>{quotationDeliveryDescription(doc.deliveryMode, doc.deliveryLeadDays, doc.quotedDeliveryOn, vi)}</dd>
              <dt>{vi ? 'Ngày bàn giao mong muốn' : 'Requested delivery date'}</dt>
              <dd>{doc.requestedDeliveryOn ? shipmentDateLabel(doc.requestedDeliveryOn, vi) : '—'}</dd>
              {doc.expectedDeliveryOn && (
                <>
                  <dt>
                    {doc.officialDeliveryOn
                      ? vi
                        ? 'Ngày dự kiến theo thời gian xử lý'
                        : 'Processing-time estimate'
                      : vi
                        ? 'Ngày dự kiến nếu xác nhận hôm nay'
                        : 'Estimate if confirmed today'}
                  </dt>
                  <dd>
                    {shipmentDateLabel(doc.expectedDeliveryOn, vi)}
                    {doc.requestedDeliveryBeforeLeadTime && !doc.isBuyer && awaitingSeller && (
                      <p role="status">
                        {vi
                          ? 'Ngày mong muốn sớm hơn thời gian xử lý đã báo. Vui lòng kiểm tra khả năng đáp ứng.'
                          : 'The requested date is earlier than the quoted processing time. Check whether you can meet it.'}
                      </p>
                    )}
                  </dd>
                </>
              )}
              {doc.proposedDeliveryOn && (
                <>
                  <dt>{vi ? 'Ngày bên bán đề xuất' : 'Seller’s proposed date'}</dt>
                  <dd>{shipmentDateLabel(doc.proposedDeliveryOn, vi)}</dd>
                </>
              )}
            </>
          )}
          {commercial && (
            <>
              <dt>
                {canEnterDeliveryDate ? (
                  <label htmlFor="order-confirmation-delivery-date">{vi ? 'Ngày bàn giao *' : 'Delivery date *'}</label>
                ) : quoteOrder ? (
                  vi ? (
                    'Ngày hẹn bàn giao'
                  ) : (
                    'Agreed delivery date'
                  )
                ) : vi ? (
                  'Hạn bàn giao'
                ) : (
                  'Ship by'
                )}
              </dt>
              <dd>
                {canEnterDeliveryDate ? (
                  <div className="sales-delivery-date order-delivery-date" data-field-size="short">
                    <LocalizedDateInput
                      id="order-confirmation-delivery-date"
                      dayFirst
                      required
                      min={shipmentToday(doc.paymentSchedule?.terms)}
                      value={orderDeliveryDate}
                      invalid={!!orderDeliveryError}
                      describedBy={orderDeliveryError ? 'order-delivery-date-error' : undefined}
                      onChange={onOrderDeliveryDateChange}
                    />
                    {orderDeliveryError && (
                      <small id="order-delivery-date-error" role="alert">
                        {orderDeliveryError}
                      </small>
                    )}
                  </div>
                ) : deliveryOn ? (
                  shipmentDateLabel(deliveryOn, vi)
                ) : (
                  <div className="order-delivery-deadline">
                    <span>
                      {!quoteOrder && doc?.shipByOn
                        ? shipmentDateLabel(doc.shipByOn, vi)
                        : vi
                          ? 'Chưa chốt'
                          : 'Not agreed'}
                    </span>
                    {canEditProposal ? (
                      <>
                        <button type="button" onClick={() => onChoose('Edit')}>
                          {vi ? 'Nhập ngày bàn giao' : 'Enter delivery date'}
                        </button>
                        <small>
                          {vi
                            ? 'Bên bán gửi ngày đề xuất, bên mua chấp thuận để chốt.'
                            : 'The seller proposes a date and the buyer accepts it.'}
                        </small>
                      </>
                    ) : awaitingSeller ? (
                      <small>
                        {vi
                          ? 'Chờ bên bán xác nhận đơn và ngày bàn giao.'
                          : 'Awaiting seller confirmation of the order and delivery date.'}
                      </small>
                    ) : (
                      (amendment?.canPropose || amendment?.proposal) && (
                        <>
                          <button type="button" onClick={onViewOrderChanges}>
                            {vi ? 'Mở đề xuất điều chỉnh đơn' : 'Open order amendments'}
                          </button>
                          <small>
                            {vi
                              ? 'Một bên đề xuất ngày, bên còn lại chấp thuận để chốt.'
                              : 'Either party can propose a date for the other party to accept.'}
                          </small>
                        </>
                      )
                    )}
                  </div>
                )}
              </dd>
            </>
          )}
          {kind === 'Order' && (
            <>
              <dt>{vi ? 'Ngày nhận hàng cuối' : 'Last receipt date'}</dt>
              <dd>{doc?.actualDeliveryOn ? shipmentDateLabel(doc.actualDeliveryOn, vi) : '—'}</dd>
            </>
          )}
        </dl>
      )}
    </fieldset>
  )
}
