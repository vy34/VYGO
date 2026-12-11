import type { ReactNode } from 'react'
import type { SalesDoc, SalesInput, SalesKind } from '../api/salesTypes'

type Props = {
  vi: boolean
  doc: SalesDoc | null
  input: SalesInput | null
  currentKind: SalesKind
  readOnlyQuotation: boolean
  showFormControls: boolean
  quotationDialog: boolean
  money: (value: number) => string
  field: (label: string, key: keyof SalesInput, type?: string, size?: string) => ReactNode
}

/** Document-level discount, fees and exchange-rate fields of a sales document. */
export default function SalesCostsTab({
  vi,
  doc,
  input,
  currentKind,
  readOnlyQuotation,
  showFormControls,
  quotationDialog,
  money,
  field,
}: Props) {
  return (
    <fieldset disabled={readOnlyQuotation} className="sales-tab-content sales-control-group">
      {showFormControls ? (
        <>
          <p>
            {input?.sourceId && !['Contract', 'Order'].includes(currentKind)
              ? vi
                ? 'Tiền, thuế và phí được phân bổ từ chứng từ nguồn khi lưu; phần làm tròn còn lại vào đợt cuối.'
                : 'Amounts, taxes and fees are allocated from the source on save; the final batch receives the rounding remainder.'
              : ''}
          </p>
          {quotationDialog && input?.currency !== 'VND' && (
            <>
              {field(vi ? 'Ngày tỷ giá' : 'Rate date', 'exchangeRateDate', 'date', 'short')}
              {field(vi ? 'Nguồn tỷ giá' : 'Rate source', 'exchangeRateSource')}
            </>
          )}
          {field(vi ? 'Chiết khấu toàn phiếu' : 'Document discount', 'documentDiscount', 'number', 'short')}
          {field(vi ? 'Phí khách phải trả (chưa thuế)' : 'Buyer fee (before tax)', 'fee', 'number', 'short')}
          {field(vi ? 'Thuế suất phí (%)' : 'Fee tax rate (%)', 'feeTaxRate', 'number', 'short')}
          <p>
            {vi
              ? 'Tổng chính thức được máy chủ tính khi lưu. Không nhập phí nội bộ vào khoản khách phải trả.'
              : 'The server calculates final totals on save. Do not include internal costs in buyer fees.'}
          </p>
        </>
      ) : (
        <dl>
          <dt>{vi ? 'Chiết khấu phiếu' : 'Document discount'}</dt>
          <dd>{money(doc?.documentDiscount ?? 0)}</dd>
          <dt>{vi ? 'Phí chưa thuế' : 'Fee before tax'}</dt>
          <dd>{money(doc?.fee ?? 0)}</dd>
          <dt>{vi ? 'Thuế suất phí' : 'Fee tax rate'}</dt>
          <dd>{doc?.feeTaxRate}%</dd>
        </dl>
      )}
    </fieldset>
  )
}
