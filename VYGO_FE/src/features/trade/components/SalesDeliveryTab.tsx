import type { ReactNode } from 'react'
import type { SalesDoc, SalesInput } from '../api/salesApi'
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
}: Props) {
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
          {field(vi ? 'Ngày cần hàng' : 'Required date', 'neededOn', 'date', 'short')}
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
          <dd>{doc?.neededOn ?? ''}</dd>
        </dl>
      )}
    </fieldset>
  )
}
