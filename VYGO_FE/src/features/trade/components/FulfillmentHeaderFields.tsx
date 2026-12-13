import type { ReactNode } from 'react'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { isCash } from '../api/salesTypes'
import type { SalesDoc, SalesInput, SalesKind } from '../api/salesTypes'

type Props = {
  vi: boolean
  doc: SalesDoc | null
  input: SalesInput
  currentKind: SalesKind
  parties: { buyer: string; seller: string }
  shipmentDate: { value: string; today: string; onChange: (value: string) => void }
  update: <K extends keyof SalesInput>(key: K, value: SalesInput[K]) => void
  field: (label: string, key: keyof SalesInput, type?: string, size?: string) => ReactNode
  paymentDateError?: string
}

/** Header fields for delivery, payment, advance, refund, return and inspection documents. */
export default function FulfillmentHeaderFields({
  vi,
  doc,
  input,
  currentKind,
  parties,
  shipmentDate,
  update,
  field,
  paymentDateError,
}: Props) {
  return (
    <>
      <div>
        <span>{vi ? 'Bên mua' : 'Buyer'}</span>
        <strong>{doc?.buyerName || parties.buyer}</strong>
      </div>
      <div>
        <span>{vi ? 'Bên bán' : 'Seller'}</span>
        <strong>{doc?.sellerName || parties.seller}</strong>
      </div>
      {doc && (
        <div>
          <span>{vi ? 'Nguồn giao dịch' : 'Source transaction'}</span>
          <strong>
            {doc.number} · {input.currency}
          </strong>
        </div>
      )}
      {isCash(currentKind) && (
        <>
          {field(vi ? 'Số tiền' : 'Amount', 'paidAmount', 'number', 'short')}
          <label data-field-size="short" data-sales-field="paymentDate" htmlFor="cash-payment-date">
            <span>{vi ? 'Ngày chuyển / nhận tiền' : 'Transfer / receipt date'}</span>
            <LocalizedDateInput
              id="cash-payment-date"
              value={input.paymentDate ?? ''}
              dayFirst
              invalid={!!paymentDateError}
              describedBy={paymentDateError ? 'cash-payment-date-error' : undefined}
              onChange={(value) => update('paymentDate', value || null)}
            />
            {paymentDateError && (
              <small id="cash-payment-date-error" className="field-error sales-field-error" role="alert">
                {paymentDateError}
              </small>
            )}
          </label>
          {field(vi ? 'Mã giao dịch ngân hàng' : 'Bank transaction reference', 'externalReference', 'text', 'code')}
          {(!doc?.isBuyer || currentKind === 'Refund' || currentKind === 'Advance') &&
            field(vi ? 'Ngân hàng / Nguồn xác nhận' : 'Bank / Confirmation source', 'issuer', 'text', 'text')}
        </>
      )}
      {currentKind === 'Return' && (
        <label data-field-size="standard">
          <span>{vi ? 'Phương án trả hàng' : 'Return resolution'}</span>
          <select
            value={input.returnTreatment ?? 'Refund'}
            onChange={(event) => update('returnTreatment', event.target.value as 'Refund' | 'Replacement')}
          >
            <option value="Refund">
              {vi ? 'Trả hàng, giảm tiền phải trả / hoàn tiền' : 'Return and reduce balance / refund'}
            </option>
            <option value="Replacement">
              {vi ? 'Đổi hàng, giao thay thế cùng mặt hàng' : 'Exchange for replacement goods'}
            </option>
          </select>
        </label>
      )}
      {currentKind === 'Delivery' && (
        <>
          {field(vi ? 'Nơi giao hàng' : 'Delivery destination', 'destination', 'text', 'text')}
          {field(vi ? 'Ngày giao dự kiến' : 'Expected delivery date', 'neededOn', 'date', 'short')}
          <label data-field-size="short" htmlFor="delivery-actual-shipment-date">
            <span>{vi ? 'Ngày bàn giao thực tế' : 'Actual shipment date'}</span>
            <LocalizedDateInput
              id="delivery-actual-shipment-date"
              value={shipmentDate.value}
              max={shipmentDate.today}
              dayFirst
              required
              onChange={shipmentDate.onChange}
            />
          </label>
          {field(
            vi ? 'Thông tin vận chuyển (nếu có)' : 'Shipping reference (optional)',
            'externalReference',
            'text',
            'text',
          )}
        </>
      )}
    </>
  )
}
