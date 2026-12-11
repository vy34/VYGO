import type { Dispatch, ReactNode, SetStateAction } from 'react'
import LocalizedDateTimeInput from '../../../shared/components/forms/LocalizedDateTimeInput'
import { stateLabel } from '../model/salesLabels'
import type { SalesDoc, SalesInput } from '../api/salesTypes'
import { dayTime } from '../model/salesDraft'
import { quotationExpired } from '../model/quotationValidity'
import PaymentScheduleTermsInput from './inputs/PaymentScheduleTermsInput'

type Props = {
  vi: boolean
  doc: SalesDoc | null
  input: SalesInput
  isNew: boolean
  parties: { buyer: string; seller: string }
  draftDate: Date
  reservedNumber: string
  deadlineInvalid: boolean
  quotationErrors: Record<string, string>
  lockedPrice: boolean | undefined
  setDeadlineInvalid: (invalid: boolean) => void
  setInput: Dispatch<SetStateAction<SalesInput | null>>
  setTab: (tab: string) => void
  update: <K extends keyof SalesInput>(key: K, value: SalesInput[K]) => void
  quoteControl: (key: string, children: ReactNode, required?: boolean) => ReactNode
  field: (label: string, key: keyof SalesInput, type?: string, size?: string) => ReactNode
}

/** Header fields of the quotation form dialog (parties, number, validity, currency, terms). */
export default function QuotationHeaderFields({
  vi,
  doc,
  input,
  isNew,
  parties,
  draftDate,
  reservedNumber,
  deadlineInvalid,
  quotationErrors,
  lockedPrice,
  setDeadlineInvalid,
  setInput,
  setTab,
  update,
  quoteControl,
  field,
}: Props) {
  return (
    <>
      <div>
        <span>{vi ? 'Bên mua' : 'Buyer'}</span>
        <strong>{doc?.buyerName || parties.buyer}</strong>
      </div>
      <div>
        <span>{vi ? 'Ngày lập' : 'Document date'}</span>
        <strong>
          {(doc && !isNew ? new Date(doc.createdAt) : draftDate).toLocaleDateString(vi ? 'vi-VN' : 'en-GB', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
          })}
        </strong>
      </div>
      <div>
        <span>{vi ? 'Bên bán' : 'Seller'}</span>
        <strong>{doc?.sellerName || parties.seller}</strong>
      </div>
      <label data-field-size="code">
        <span>{vi ? 'Số chứng từ' : 'Document number'}</span>
        <input readOnly value={doc && !isNew ? doc.number : reservedNumber} />
      </label>
      <label data-field-size="standard">
        <span>{vi ? 'Hiệu lực đến' : 'Valid until'}</span>
        {quoteControl(
          'validUntil',
          <LocalizedDateTimeInput
            value={dayTime(input.validUntil)}
            invalid={deadlineInvalid || !!quotationErrors.validUntil}
            onInvalidChange={setDeadlineInvalid}
            onChange={(value) => update('validUntil', value ? new Date(value).toISOString() : null)}
          />,
        )}
      </label>
      <div data-field-size="standard" role="group" aria-label={vi ? 'Tỷ giá' : 'Exchange rate'}>
        <span>{vi ? 'Tỷ giá' : 'Exchange rate'}</span>
        <div className="quotation-currency-rate">
          {quoteControl(
            'currency',
            <select
              aria-label={vi ? 'Tiền tệ' : 'Currency'}
              value={input.currency}
              onChange={(e) =>
                setInput((current) =>
                  current
                    ? {
                        ...current,
                        currency: e.target.value,
                        exchangeRate: e.target.value === 'VND' ? 1 : null,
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
            </select>,
          )}
          {quoteControl(
            'exchangeRate',
            <input
              aria-label={vi ? 'Tỷ giá VND' : 'VND exchange rate'}
              type="number"
              min="0.000001"
              step="0.000001"
              readOnly={input.currency === 'VND'}
              value={input.currency === 'VND' ? 1 : (input.exchangeRate ?? '')}
              onChange={(e) => update('exchangeRate', e.target.value ? Number(e.target.value) : null)}
            />,
            input.currency !== 'VND',
          )}
        </div>
      </div>
      <label data-field-size="standard">
        <span>{vi ? 'Điều kiện thanh toán' : 'Payment terms'}</span>
        {quoteControl(
          'paymentTerms',
          <PaymentScheduleTermsInput
            value={input.paymentTerms}
            terms={input.paymentScheduleTerms}
            onChange={(paymentTerms, paymentScheduleTerms) =>
              setInput((current) => (current ? { ...current, paymentTerms, paymentScheduleTerms } : current))
            }
            onCustomize={() => setTab('payment')}
            vi={vi}
            readOnly={!!lockedPrice}
          />,
        )}
      </label>
      <label data-field-size="standard">
        <span>{vi ? 'Loại giao dịch' : 'Market'}</span>
        <select value={input.market} onChange={(e) => update('market', e.target.value)}>
          <option value="Domestic">{vi ? 'Nội địa' : 'Domestic'}</option>
          <option value="International">{vi ? 'Quốc tế' : 'International'}</option>
        </select>
      </label>
      <div className="quotation-description quotation-description-inline">
        {field(vi ? 'Diễn giải' : 'Description', 'notes', 'text', 'text')}
      </div>
      <div>
        <span>{vi ? 'Trạng thái' : 'Status'}</span>
        <strong>
          {doc && !isNew && quotationExpired(doc)
            ? vi
              ? 'Hết hiệu lực'
              : 'Expired'
            : stateLabel(doc && !isNew ? doc.state : 'Draft', vi)}
        </strong>
      </div>
    </>
  )
}
