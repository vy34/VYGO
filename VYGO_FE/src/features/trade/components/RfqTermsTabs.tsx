import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import type { RfqTerms } from '../api/tradeApi'
import IncotermInput from './inputs/IncotermInput'
import DapPlaceChoice from './inputs/DapPlaceChoice'
import PaymentTermsInput from './inputs/PaymentTermsInput'
import DeliveryMethodInput from './inputs/DeliveryMethodInput'
import RfqField from './RfqField'

type TermChange = <K extends keyof RfqTerms>(key: K, value: RfqTerms[K]) => void

type DeliveryProps = {
  terms: RfqTerms
  readOnly: boolean
  errors: Record<string, string>
  separateDapPlace: boolean
  vi: boolean
  onTerm: TermChange
  onChooseDapPlace: (separate: boolean) => void
}

/** RFQ delivery tab: destination, delivery method and date, packaging and Incoterms for international trade. */
export function RfqDeliveryTab({
  terms,
  readOnly,
  errors,
  separateDapPlace,
  vi,
  onTerm,
  onChooseDapPlace,
}: DeliveryProps) {
  const dapDestination = terms.incoterm === 'DAP' && !separateDapPlace
  return (
    <div className="sales-tab-content rfq-terms-fields">
      <RfqField
        title={
          dapDestination
            ? vi
              ? 'Nơi nhận hàng / Địa điểm DAP'
              : 'Destination / DAP place'
            : vi
              ? 'Nơi nhận hàng / Cảng'
              : 'Delivery destination'
        }
        size="text"
        required={!readOnly}
        errorKey="destination"
      >
        <input
          required={!readOnly}
          aria-invalid={!!errors.destination}
          value={terms.destination}
          maxLength={500}
          onChange={(e) => onTerm('destination', e.target.value)}
        />
      </RfqField>
      <RfqField title={vi ? 'Hình thức giao hàng đề nghị' : 'Requested delivery method'}>
        <DeliveryMethodInput
          value={terms.deliveryMethod || ''}
          onChange={(value) => onTerm('deliveryMethod', value)}
          readOnly={readOnly}
        />
      </RfqField>
      <RfqField title={vi ? 'Ngày cần hàng' : 'Required delivery date'} size="short">
        <LocalizedDateInput
          id="rfq-needed-on"
          dayFirst
          value={terms.neededOn || ''}
          onChange={(value) => onTerm('neededOn', value || null)}
        />
      </RfqField>
      <RfqField title={vi ? 'Đóng gói' : 'Packaging'} size="text">
        <textarea value={terms.packaging} maxLength={1000} onChange={(e) => onTerm('packaging', e.target.value)} />
      </RfqField>
      {terms.market === 'International' && (
        <>
          <RfqField title="Incoterms® 2020">
            <IncotermInput
              value={terms.incoterm || ''}
              onChange={(value) => onTerm('incoterm', value)}
              readOnly={readOnly}
              supplierProposal
            />
          </RfqField>
          {terms.incoterm === 'DAP' && !readOnly && (
            <DapPlaceChoice separate={separateDapPlace} onChange={onChooseDapPlace} />
          )}
          {(terms.incoterm !== 'DAP' || separateDapPlace) && (
            <RfqField
              title={vi ? 'Địa điểm Incoterm' : 'Incoterm named place'}
              size="text"
              required={!readOnly && !!terms.incoterm}
              errorKey="incotermPlace"
            >
              <input
                required={!readOnly && !!terms.incoterm}
                aria-invalid={!!errors.incotermPlace}
                value={terms.incotermPlace || ''}
                maxLength={300}
                onChange={(e) => onTerm('incotermPlace', e.target.value)}
              />
            </RfqField>
          )}
        </>
      )}
    </div>
  )
}

type TermsProps = {
  terms: RfqTerms
  message: string
  readOnly: boolean
  errors: Record<string, string>
  vi: boolean
  onTerm: TermChange
  onMessageChange: (value: string) => void
}

/** RFQ terms tab: requested payment terms, request notes and quality requirements. */
export function RfqTermsTab({ terms, message, readOnly, errors, vi, onTerm, onMessageChange }: TermsProps) {
  return (
    <div className="sales-tab-content rfq-terms-fields">
      <RfqField title={vi ? 'Điều kiện thanh toán đề nghị' : 'Requested payment terms'} size="text">
        <PaymentTermsInput
          value={terms.paymentTerms}
          onChange={(value) => onTerm('paymentTerms', value)}
          readOnly={readOnly}
        />
      </RfqField>
      <RfqField
        title={vi ? 'Nội dung nhu cầu / Ghi chú' : 'Request / Notes'}
        size="text"
        required={!readOnly}
        errorKey="message"
      >
        <textarea
          required={!readOnly}
          aria-invalid={!!errors.message}
          value={message}
          minLength={10}
          maxLength={3000}
          onChange={(e) => onMessageChange(e.target.value)}
        />
      </RfqField>
      <RfqField title={vi ? 'Yêu cầu chất lượng / Kiểm nghiệm' : 'Quality / Testing requirements'} size="text">
        <textarea
          value={terms.sampleRequirements}
          maxLength={1000}
          onChange={(e) => onTerm('sampleRequirements', e.target.value)}
        />
      </RfqField>
    </div>
  )
}
