import type { ReactNode } from 'react'
import type { SalesDoc, SalesInput } from '../api/salesTypes'

type Props = {
  vi: boolean
  doc: SalesDoc | null
  readOnlyQuotation: boolean
  showFormControls: boolean
  quotationDialog: boolean
  field: (label: string, key: keyof SalesInput, type?: string, size?: string) => ReactNode
}

/** Shared and internal notes of a sales document. */
export default function SalesNotesTab({ vi, doc, readOnlyQuotation, showFormControls, quotationDialog, field }: Props) {
  return (
    <fieldset disabled={readOnlyQuotation} className="sales-tab-content sales-control-group">
      {showFormControls ? (
        <>
          {field(vi ? 'Ghi chú gửi đối tác' : 'Shared notes', 'notes', 'text', 'text')}
          {!doc?.isBuyer && field(vi ? 'Ghi chú nội bộ' : 'Internal notes', 'internalNotes', 'text', 'text')}
          {quotationDialog && (
            <>
              {field(vi ? 'Số tham chiếu ERP' : 'ERP reference', 'externalReference')}
              {field(vi ? 'Đơn vị phát hành' : 'Issuer', 'issuer')}
            </>
          )}
        </>
      ) : (
        <>
          <p>{doc?.notes || ''}</p>
          {!doc?.isBuyer && (
            <p>
              {vi ? 'Nội bộ: ' : 'Internal: '}
              {doc?.internalNotes || ''}
            </p>
          )}
        </>
      )}
    </fieldset>
  )
}
