import type { Dispatch, ReactNode, SetStateAction } from 'react'
import { Link, useNavigate } from 'react-router'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import LocalizedDateTimeInput from '../../../shared/components/forms/LocalizedDateTimeInput'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'
import { isCash } from '../api/salesTypes'
import type { SalesDoc, SalesInput, SalesKind } from '../api/salesTypes'
import { dayTime } from '../model/salesDraft'
import PaymentScheduleTermsInput from './inputs/PaymentScheduleTermsInput'
import PaymentTermsInput from './inputs/PaymentTermsInput'

type Props = {
  vi: boolean
  base: string
  doc: SalesDoc | null
  input: SalesInput
  currentKind: SalesKind
  isNew: boolean
  documentDialog: boolean
  parties: { buyer: string; seller: string }
  reservedNumber: string
  deadlineInvalid: boolean
  lockedPrice: boolean | undefined
  setDeadlineInvalid: (invalid: boolean) => void
  setInput: Dispatch<SetStateAction<SalesInput | null>>
  setTab: (tab: string) => void
  requestLeave: (proceed: () => void) => void
  update: <K extends keyof SalesInput>(key: K, value: SalesInput[K]) => void
  quoteControl: (key: string, children: ReactNode, required?: boolean) => ReactNode
  field: (label: string, key: keyof SalesInput, type?: string, size?: string) => ReactNode
}

/** Header fields for editing contracts, orders and other priced sales documents. */
export default function DocumentHeaderFields({
  vi,
  base,
  doc,
  input,
  currentKind,
  isNew,
  documentDialog,
  parties,
  reservedNumber,
  deadlineInvalid,
  lockedPrice,
  setDeadlineInvalid,
  setInput,
  setTab,
  requestLeave,
  update,
  quoteControl,
  field,
}: Props) {
  const navigate = useNavigate()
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
      <label data-field-size="standard">
        <span>{vi ? 'Loại giao dịch' : 'Market'}</span>
        <select value={input.market} onChange={(e) => update('market', e.target.value)}>
          <option value="Domestic">{vi ? 'Nội địa' : 'Domestic'}</option>
          <option value="International">{vi ? 'Quốc tế' : 'International'}</option>
        </select>
      </label>
      <label data-field-size="short">
        <span>{vi ? 'Tiền tệ' : 'Currency'}</span>
        <select
          value={input.currency}
          disabled={!!input.sourceId}
          onChange={(e) =>
            setInput((current) =>
              current
                ? {
                    ...current,
                    currency: e.target.value,
                    exchangeRate: null,
                    exchangeRateDate: null,
                    exchangeRateSource: '',
                  }
                : current,
            )
          }
        >
          {['VND', 'USD', 'EUR'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      {currentKind === 'Contract' && (
        <>
          <label data-field-size="short" data-quotation-field="effectiveFrom">
            <span>{vi ? 'Ngày hiệu lực' : 'Effective from'} *</span>
            <LocalizedDateInput
              id="contract-effective-from"
              value={input.effectiveFrom ?? ''}
              required
              max={input.effectiveUntil || undefined}
              onChange={(value) => update('effectiveFrom', value || null)}
            />
          </label>
          <label data-field-size="short" data-quotation-field="effectiveUntil">
            <span>{vi ? 'Ngày hết hiệu lực' : 'Effective until'} *</span>
            <LocalizedDateInput
              id="contract-effective-until"
              value={input.effectiveUntil ?? ''}
              required
              min={input.effectiveFrom || undefined}
              onChange={(value) => update('effectiveUntil', value || null)}
            />
          </label>
        </>
      )}
      {currentKind === 'Contract' ? (
        <label data-field-size="short">
          <span>{vi ? 'Số hợp đồng' : 'Contract number'}</span>
          <input readOnly value={doc && !isNew ? doc.number : reservedNumber} />
        </label>
      ) : (
        <label data-field-size="standard">
          <span>{vi ? 'Hạn xác nhận điều kiện' : 'Terms confirmation deadline'}</span>
          {documentDialog ? (
            <LocalizedDateTimeInput
              value={dayTime(input.validUntil)}
              invalid={deadlineInvalid}
              onInvalidChange={setDeadlineInvalid}
              onChange={(value) => update('validUntil', value ? new Date(value).toISOString() : null)}
            />
          ) : (
            <input
              type="datetime-local"
              value={dayTime(input.validUntil)}
              onChange={(e) => update('validUntil', e.target.value ? new Date(e.target.value).toISOString() : null)}
            />
          )}
        </label>
      )}
      {input.currency !== 'VND' && (
        <>
          {field(vi ? 'Tỷ giá VND / 1 ngoại tệ' : 'VND per currency unit', 'exchangeRate', 'number', 'short')}
          {field(vi ? 'Ngày tỷ giá' : 'Rate date', 'exchangeRateDate', 'date', 'short')}
          {field(vi ? 'Nguồn tỷ giá tham chiếu' : 'Reference rate source', 'exchangeRateSource')}
        </>
      )}
      <label data-field-size={['Quotation', 'Contract', 'Order'].includes(currentKind) ? 'standard' : 'text'}>
        <span>{vi ? 'Điều kiện thanh toán' : 'Payment terms'}</span>
        {quoteControl(
          'paymentTerms',
          ['Quotation', 'Contract', 'Order'].includes(currentKind) ? (
            <PaymentScheduleTermsInput
              value={input.paymentTerms}
              terms={input.paymentScheduleTerms}
              onChange={(paymentTerms, paymentScheduleTerms) =>
                setInput((current) => (current ? { ...current, paymentTerms, paymentScheduleTerms } : current))
              }
              onCustomize={() => setTab('payment')}
              vi={vi}
              readOnly={!!lockedPrice}
            />
          ) : (
            <PaymentTermsInput
              value={input.paymentTerms}
              onChange={(value) => update('paymentTerms', value)}
              readOnly={!!lockedPrice}
            />
          ),
        )}
      </label>
      {currentKind === 'Contract' && (
        <>
          <div className="contract-description">
            {field(vi ? 'Diễn giải' : 'Description', 'notes', 'text', 'standard')}
          </div>
          <div className="contract-quotation-source">
            <span>{vi ? 'Báo giá nguồn' : 'Source quotation'}</span>
            {isNew && doc?.kind === 'Quotation' ? (
              <Link
                to={`${base}/${doc.id}`}
                onClick={(event) => {
                  event.preventDefault()
                  requestLeave(() => {
                    void navigate(`${base}/${doc.id}`)
                  })
                }}
              >
                {doc.number}
              </Link>
            ) : (
              <strong>
                {doc?.sources
                  ?.filter((source) => source.kind === 'Quotation')
                  .map((source) => source.number)
                  .join(', ') || ''}
              </strong>
            )}
          </div>
        </>
      )}
      {currentKind !== 'Contract' && (
        <>
          {field(vi ? 'Số tham chiếu ERP / ngân hàng' : 'ERP / bank reference', 'externalReference', 'text', 'code')}
          {field(vi ? 'Đơn vị phát hành / nguồn xác nhận' : 'Issuer / confirmation source', 'issuer', 'text', 'text')}
        </>
      )}
      {currentKind === 'Order' && !(input.deliveryMode && lockedPrice) && (
        <label data-field-size="short" htmlFor="order-ship-by">
          <span>
            {input.deliveryMode
              ? vi
                ? 'Ngày bàn giao đề xuất'
                : 'Proposed delivery date'
              : vi
                ? 'Hạn bàn giao'
                : 'Ship by'}
            {!lockedPrice && ' *'}
          </span>
          {lockedPrice ? (
            <input
              id="order-ship-by"
              readOnly
              value={formatCalendarDate(input.shipByOn ?? '', vi ? 'vi' : 'en')}
              placeholder={vi ? 'Chờ bên bán đề xuất' : 'Awaiting seller proposal'}
            />
          ) : (
            <LocalizedDateInput
              id="order-ship-by"
              value={input.shipByOn ?? ''}
              onChange={(value) => update('shipByOn', value || null)}
            />
          )}
        </label>
      )}
      {isCash(currentKind) && (
        <>
          {field(vi ? 'Số tiền' : 'Amount', 'paidAmount', 'number', 'short')}
          <label data-field-size="short">
            <span>{vi ? 'Ngày chuyển / nhận tiền' : 'Transfer / receipt date'}</span>
            <LocalizedDateInput
              id="cash-payment-date"
              value={input.paymentDate ?? ''}
              dayFirst
              onChange={(value) => update('paymentDate', value || null)}
            />
          </label>
        </>
      )}
    </>
  )
}
