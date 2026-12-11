import CodeLookup from '../../../shared/components/forms/CodeLookup'
import LocalizedDateTimeInput from '../../../shared/components/forms/LocalizedDateTimeInput'
import type { Supplier } from '../../suppliers/api/suppliersApi'
import type { RfqTerms } from '../api/tradeApi'
import { localDateTimeInput } from '../model/rfqForm'
import RfqField from './RfqField'

type Props = {
  vi: boolean
  readOnly: boolean
  supplierLocked: boolean
  buyerName: string
  documentDate: string
  statusLabel: string
  sellerId: string
  supplierName: string
  suppliers: Supplier[]
  subject: string
  terms: RfqTerms
  errors: Record<string, string>
  deadlineInvalid: boolean
  onDeadlineInvalidChange: (invalid: boolean) => void
  onSupplierSearch: (query: string) => void
  onSupplierChange: (value: string) => void
  onSubjectChange: (value: string) => void
  onTerm: <K extends keyof RfqTerms>(key: K, value: RfqTerms[K]) => void
}

/** Header of the RFQ form: parties, document date, status, contact, market, currency, subject and deadline. */
export default function RfqHeaderFields({
  vi,
  readOnly,
  supplierLocked,
  buyerName,
  documentDate,
  statusLabel,
  sellerId,
  supplierName,
  suppliers,
  subject,
  terms,
  errors,
  deadlineInvalid,
  onDeadlineInvalidChange,
  onSupplierSearch,
  onSupplierChange,
  onSubjectChange,
  onTerm,
}: Props) {
  return (
    <div className="sales-header-fields">
      <RfqField title={vi ? 'Bên mua' : 'Buyer'} size="text">
        <input value={buyerName} readOnly />
      </RfqField>
      <RfqField title={vi ? 'Ngày lập' : 'Document date'} size="short">
        <input value={documentDate} readOnly />
      </RfqField>
      <RfqField title={vi ? 'Nhà cung cấp' : 'Supplier'} size="text" required={!supplierLocked} errorKey="seller">
        {supplierLocked ? (
          <input value={supplierName} readOnly />
        ) : (
          <CodeLookup
            id="rfq-supplier"
            name="supplier"
            value={sellerId || supplierName}
            labelOnly
            floatingPopup
            required
            invalid={!!errors.seller}
            label={vi ? 'Nhà cung cấp' : 'Supplier'}
            placeholder={vi ? 'Chọn nhà cung cấp' : 'Select a supplier'}
            emptyLabel={vi ? 'Chưa chọn nhà cung cấp' : 'No supplier selected'}
            lookupLabel={vi ? 'Tra cứu nhà cung cấp' : 'Look up supplier'}
            noResults={vi ? 'Không tìm thấy nhà cung cấp.' : 'No suppliers found.'}
            maxLength={200}
            onSearchChange={onSupplierSearch}
            choices={[
              ...(sellerId ? [{ value: sellerId, code: sellerId, label: supplierName }] : []),
              ...suppliers
                .filter((s) => s.id !== sellerId)
                .map((s) => ({ value: s.id, code: s.id, label: s.displayName })),
            ]}
            onChange={onSupplierChange}
          />
        )}
      </RfqField>
      <RfqField title={vi ? 'Trạng thái' : 'Status'}>
        <input value={statusLabel} readOnly />
      </RfqField>
      <RfqField title={vi ? 'Người liên hệ' : 'Contact'} size="text">
        <input
          value={terms.contactName || ''}
          maxLength={200}
          onChange={(e) => onTerm('contactName', e.target.value)}
        />
      </RfqField>
      <RfqField title={vi ? 'Loại giao dịch' : 'Market'}>
        <select value={terms.market} onChange={(e) => onTerm('market', e.target.value)}>
          {!terms.market && <option value="" />}
          <option value="Domestic">{vi ? 'Nội địa' : 'Domestic'}</option>
          <option value="International">{vi ? 'Quốc tế' : 'International'}</option>
        </select>
      </RfqField>
      <RfqField title="Email" errorKey="email">
        <input
          type="email"
          aria-invalid={!!errors.email}
          value={terms.contactEmail || ''}
          maxLength={200}
          onChange={(e) => onTerm('contactEmail', e.target.value)}
        />
      </RfqField>
      <RfqField title={vi ? 'Tiền tệ đề nghị' : 'Requested currency'} size="short">
        <select value={terms.currency} onChange={(e) => onTerm('currency', e.target.value)}>
          <option value="">{vi ? 'Theo đề xuất NCC' : 'Supplier proposal'}</option>
          {['VND', 'USD', 'EUR'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </RfqField>
      <RfqField title={vi ? 'Tiêu đề / Diễn giải' : 'Subject'} size="text" required={!readOnly} errorKey="subject">
        <input
          required={!readOnly}
          aria-invalid={!!errors.subject}
          value={subject}
          minLength={3}
          maxLength={200}
          onChange={(e) => onSubjectChange(e.target.value)}
        />
      </RfqField>
      <RfqField title={vi ? 'Hạn nhận báo giá' : 'Response deadline'} errorKey="deadline">
        <LocalizedDateTimeInput
          invalid={deadlineInvalid || !!errors.deadline}
          value={localDateTimeInput(terms.responseDeadline)}
          onInvalidChange={onDeadlineInvalidChange}
          onChange={(value) => onTerm('responseDeadline', value ? new Date(value).toISOString() : null)}
        />
      </RfqField>
    </div>
  )
}
