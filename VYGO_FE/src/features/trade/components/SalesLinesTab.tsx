import type { ReactNode } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { SalesInput, SalesKind, SalesLine } from '../api/salesTypes'
import { emptyLine, salesUnits, unitLabel } from '../model/salesDraft'
import type { quotationPreview } from '../model/quotationPreview'
import { selectedTax } from '../model/taxCatalogue'
import type { TaxChoice } from '../model/taxCatalogue'
import TaxTreatmentInput from './inputs/TaxTreatmentInput'

type Props = {
  vi: boolean
  currentKind: SalesKind
  editing: boolean
  readOnlyQuotation: boolean
  showFormControls: boolean
  quotationDialog: boolean
  documentDialog: boolean
  input: SalesInput | null
  lineValues: Partial<SalesLine>[]
  lockedPrice: boolean | undefined
  preview: ReturnType<typeof quotationPreview> | null
  selectedLine: number
  setSelectedLine: (index: number) => void
  update: <K extends keyof SalesInput>(key: K, value: SalesInput[K]) => void
  line: (index: number, key: keyof SalesLine, value: unknown) => void
  moveQuotationLine: (direction: -1 | 1) => void
  quoteControl: (key: string, children: ReactNode, required?: boolean) => ReactNode
  money: (value: number) => string
  onTaxChange: (index: number, tax: TaxChoice) => void
}

/** Goods lines table of a sales document (view and edit modes). */
export default function SalesLinesTab({
  vi,
  currentKind,
  editing,
  readOnlyQuotation,
  showFormControls,
  quotationDialog,
  documentDialog,
  input,
  lineValues,
  lockedPrice,
  preview,
  selectedLine,
  setSelectedLine,
  update,
  line,
  moveQuotationLine,
  quoteControl,
  money,
  onTaxChange,
}: Props) {
  return (
    <>
      {editing &&
        !input?.sourceId &&
        (quotationDialog ? (
          <div className="sales-line-tools">
            <button
              type="button"
              onClick={() => {
                update('lines', [...(input?.lines ?? []), emptyLine()])
                setSelectedLine(input?.lines.length ?? 0)
              }}
            >
              <OverviewIcon name="plus" size={15} />
              {vi ? 'Thêm' : 'Add line'}
            </button>
            <button type="button" disabled={selectedLine <= 0} onClick={() => moveQuotationLine(-1)}>
              <OverviewIcon name="up" size={15} />
              {vi ? 'Chuyển lên' : 'Move up'}
            </button>
            <button type="button" disabled={selectedLine >= lineValues.length - 1} onClick={() => moveQuotationLine(1)}>
              <OverviewIcon name="down" size={15} />
              {vi ? 'Chuyển xuống' : 'Move down'}
            </button>
            <button
              type="button"
              disabled={!input?.lines[selectedLine]}
              onClick={() => {
                if (!input) return
                const lines = [...input.lines]
                lines.splice(selectedLine + 1, 0, { ...lines[selectedLine], id: undefined })
                update('lines', lines)
                setSelectedLine(selectedLine + 1)
              }}
            >
              <OverviewIcon name="copy" size={15} />
              {vi ? 'Nhân dòng' : 'Duplicate line'}
            </button>
            <button
              type="button"
              disabled={lineValues.length <= 1}
              onClick={() => {
                if (!input) return
                update(
                  'lines',
                  input.lines.filter((_, i) => i !== selectedLine),
                )
                setSelectedLine(Math.max(0, selectedLine - 1))
              }}
            >
              <OverviewIcon name="trash" size={15} />
              {vi ? 'Xóa dòng' : 'Remove line'}
            </button>
          </div>
        ) : (
          <div className="sales-line-tools">
            <button type="button" onClick={() => update('lines', [...(input?.lines ?? []), emptyLine()])}>
              {vi ? '+ Thêm dòng' : '+ Add line'}
            </button>
          </div>
        ))}
      <fieldset disabled={readOnlyQuotation} className="sales-control-group">
        {' '}
        <div className={`sales-grid${currentKind === 'Order' ? ' order-form-lines-grid' : ''}`}>
          <table>
            <thead>
              <tr>
                <th>STT</th>
                <th>{vi ? 'Tên hàng' : 'Item'}</th>
                <th>{vi ? 'ĐVT' : 'Unit'}</th>
                <th>
                  {currentKind === 'Receipt'
                    ? vi
                      ? 'Số lượng nhận'
                      : 'Received quantity'
                    : vi
                      ? 'Số lượng'
                      : 'Quantity'}
                </th>
                {currentKind === 'Receipt' && (
                  <>
                    <th>{vi ? 'Đạt' : 'Accepted'}</th>
                    <th>{vi ? 'Không đạt' : 'Rejected'}</th>
                  </>
                )}
                <th>{vi ? 'Giá báo' : 'Unit price'}</th>
                <th>CK %</th>
                <th>{vi ? 'Xử lý thuế' : 'Tax treatment'}</th>
                <th>{vi ? 'Thuế %' : 'Tax %'}</th>
                <th>{vi ? 'Thành tiền' : 'Amount'}</th>
                {currentKind === 'Inspection' && (
                  <>
                    <th>{vi ? 'Đạt' : 'Accepted'}</th>
                    <th>{vi ? 'Không đạt' : 'Rejected'}</th>
                  </>
                )}
                <th>{vi ? 'Quy cách' : 'Specifications'}</th>
                {editing && !quotationDialog && <th />}
              </tr>
            </thead>
            <tbody>
              {lineValues.map((l, i) => (
                <tr key={showFormControls ? i : l.id}>
                  <td>
                    {quotationDialog && editing && (
                      <input
                        type="radio"
                        name="quotation-line"
                        aria-label={`${vi ? 'Chọn dòng' : 'Select line'} ${i + 1}`}
                        checked={selectedLine === i}
                        onChange={() => setSelectedLine(i)}
                      />
                    )}
                    {i + 1}
                  </td>
                  <td>
                    {readOnlyQuotation && <span className="sales-line-read-value">{l.name}</span>}
                    {showFormControls ? (
                      <>
                        {quoteControl(
                          `lines.${i}.name`,
                          <input
                            aria-label={`${vi ? 'Tên hàng' : 'Item'} ${i + 1}`}
                            value={l.name ?? ''}
                            required
                            readOnly={!!input?.sourceId}
                            onChange={(e) => line(i, 'name', e.target.value)}
                          />,
                        )}
                      </>
                    ) : (
                      <>{l.name}</>
                    )}
                  </td>
                  <td>
                    {showFormControls
                      ? quoteControl(
                          `lines.${i}.unit`,
                          <select
                            aria-label={vi ? 'Đơn vị' : 'Unit'}
                            disabled={!!input?.sourceId}
                            value={l.unit}
                            onChange={(e) => line(i, 'unit', e.target.value)}
                          >
                            {salesUnits.map((u) => (
                              <option key={u} value={u}>
                                {unitLabel(u, vi)}
                              </option>
                            ))}
                          </select>,
                        )
                      : unitLabel(l.unit ?? '', vi)}
                  </td>
                  {(currentKind === 'Receipt'
                    ? (['quantity', 'acceptedQuantity', 'rejectedQuantity', 'unitPrice', 'discountRate'] as const)
                    : (['quantity', 'unitPrice', 'discountRate'] as const)
                  ).map((key) => (
                    <td key={key} className="sales-number">
                      {showFormControls
                        ? quoteControl(
                            `lines.${i}.${key}`,
                            <input
                              aria-label={`${key} ${i + 1}`}
                              type="number"
                              min={key === 'quantity' ? '0.000001' : 0}
                              step="0.000001"
                              max={key === 'discountRate' ? 100 : undefined}
                              readOnly={!!lockedPrice && key !== 'quantity'}
                              value={l[key] ?? 0}
                              onChange={(e) => line(i, key, Number(e.target.value))}
                              required
                            />,
                            key !== 'discountRate',
                          )
                        : key === 'unitPrice'
                          ? money(l[key] ?? 0)
                          : l[key]}
                    </td>
                  ))}
                  <td>
                    {showFormControls
                      ? quoteControl(
                          `lines.${i}.taxTreatment`,
                          <TaxTreatmentInput
                            code={l.taxCode}
                            treatment={l.taxTreatment}
                            rate={l.taxRate}
                            readOnly={!!lockedPrice}
                            onChange={(tax) => onTaxChange(i, tax)}
                          />,
                        )
                      : (selectedTax(l.taxCode, l.taxTreatment, l.taxRate)?.code ??
                        (l.taxTreatment === 'Rate'
                          ? vi
                            ? 'Thuế suất'
                            : 'Tax rate'
                          : l.taxTreatment === 'Exempt'
                            ? vi
                              ? 'Không chịu thuế'
                              : 'Exempt'
                            : l.taxTreatment === 'NotDeclared'
                              ? vi
                                ? 'Không kê khai'
                                : 'Not declared'
                              : vi
                                ? 'Ch\u01b0a ch\u1ecdn'
                                : 'Unspecified'))}
                  </td>
                  <td>
                    {showFormControls
                      ? quoteControl(
                          `lines.${i}.taxRate`,
                          <input
                            aria-label={vi ? 'Thuế suất' : 'Tax rate'}
                            type="number"
                            min="0"
                            max="100"
                            disabled={!!lockedPrice || l.taxTreatment !== 'Rate'}
                            value={l.taxRate ?? 0}
                            onChange={(e) => {
                              line(i, 'taxRate', Number(e.target.value))
                              line(i, 'taxCode', '')
                            }}
                          />,
                          l.taxTreatment === 'Rate',
                        )
                      : l.taxRate}
                  </td>
                  <td className="sales-number">
                    {editing
                      ? documentDialog && preview
                        ? money(preview.lines[i]?.total ?? 0)
                        : ''
                      : money(l.total ?? 0)}
                  </td>
                  {currentKind === 'Inspection' &&
                    (['acceptedQuantity', 'rejectedQuantity'] as const).map((key) => (
                      <td key={key}>
                        {showFormControls ? (
                          <input
                            aria-label={key}
                            type="number"
                            min="0"
                            step="0.000001"
                            value={l[key] ?? 0}
                            onChange={(e) => line(i, key, Number(e.target.value))}
                          />
                        ) : (
                          l[key]
                        )}
                      </td>
                    ))}
                  <td className="sales-specifications">
                    {readOnlyQuotation && <span className="sales-line-read-value">{l.specifications}</span>}
                    {showFormControls ? (
                      <input
                        aria-label={vi ? 'Quy cách' : 'Specifications'}
                        value={l.specifications ?? ''}
                        onChange={(e) => line(i, 'specifications', e.target.value)}
                      />
                    ) : (
                      l.specifications
                    )}
                  </td>
                  {editing && !quotationDialog && (
                    <td>
                      <button
                        type="button"
                        data-tone="danger"
                        disabled={lineValues.length === 1}
                        onClick={() =>
                          update(
                            'lines',
                            input!.lines.filter((_, n) => n !== i),
                          )
                        }
                      >
                        {vi ? 'Xóa dòng' : 'Remove'}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </fieldset>
    </>
  )
}
