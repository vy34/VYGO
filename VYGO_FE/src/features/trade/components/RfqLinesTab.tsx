import CodeLookup from '../../../shared/components/forms/CodeLookup'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { productName } from '../../catalog/api/catalogApi'
import type { Product } from '../../catalog/api/catalogApi'
import type { Locale } from '../../../shared/i18n/messages'
import { MAX_RFQ_ITEMS, rfqUnitLabel, rfqUnits } from '../model/rfqForm'
import type { RfqRow } from '../model/rfqForm'
import RfqField from './RfqField'

type Props = {
  items: RfqRow[]
  sample: boolean
  readOnly: boolean
  loading: boolean
  selected: number
  onSelect: (index: number) => void
  errors: Record<string, string>
  products: Product[]
  vi: boolean
  locale: Locale
  onAdd: () => void
  onMove: (delta: number) => void
  onDuplicate: () => void
  onRemove: () => void
  onChooseProduct: (index: number, value: string) => void
  onItemChange: (index: number, values: Partial<RfqRow>) => void
}

/** RFQ item lines: toolbar (add / move / duplicate / remove) and one card per requested item. */
export default function RfqLinesTab({
  items,
  sample,
  readOnly,
  loading,
  selected,
  onSelect,
  errors,
  products,
  vi,
  locale,
  onAdd,
  onMove,
  onDuplicate,
  onRemove,
  onChooseProduct,
  onItemChange,
}: Props) {
  return (
    <>
      {!readOnly && (
        <div className="sales-line-tools">
          <button type="button" disabled={items.length >= MAX_RFQ_ITEMS || sample} onClick={onAdd}>
            <OverviewIcon name="plus" size={15} />
            {vi ? 'Thêm' : 'Add'}
          </button>
          <button type="button" disabled={selected <= 0} onClick={() => onMove(-1)}>
            <OverviewIcon name="up" size={15} />
            {vi ? 'Chuyển lên' : 'Move up'}
          </button>
          <button type="button" disabled={selected >= items.length - 1} onClick={() => onMove(1)}>
            <OverviewIcon name="down" size={15} />
            {vi ? 'Chuyển xuống' : 'Move down'}
          </button>
          <button type="button" disabled={items.length >= MAX_RFQ_ITEMS || sample} onClick={onDuplicate}>
            <OverviewIcon name="copy" size={15} />
            {vi ? 'Nhân dòng' : 'Duplicate line'}
          </button>
          <button type="button" disabled={items.length <= 1} onClick={onRemove}>
            <OverviewIcon name="trash" size={15} />
            {vi ? 'Xóa dòng' : 'Remove line'}
          </button>
          {loading && <span role="status">{vi ? 'Đang tải danh mục…' : 'Loading catalog…'}</span>}
        </div>
      )}
      <div className="rfq-item-fields">
        <div className="rfq-item-columns" aria-hidden="true">
          <span>STT</span>
          <span>{vi ? 'Tên mặt hàng' : 'Item name'}</span>
          <span>{vi ? 'Số lượng' : 'Quantity'}</span>
          <span>{vi ? 'ĐVT' : 'Unit'}</span>
          <span>{vi ? 'Quy cách / Chất lượng' : 'Specifications / Quality'}</span>
        </div>
        {items.map((l, i) => (
          <section
            key={l.lineKey}
            className={`rfq-item-card${selected === i ? ' is-selected' : ''}`}
            aria-label={`${vi ? 'Mặt hàng' : 'Item'} ${i + 1}`}
          >
            <h3>
              {!readOnly && (
                <input
                  type="radio"
                  name="rfq-line"
                  checked={selected === i}
                  onChange={() => onSelect(i)}
                  aria-label={`${vi ? 'Chọn dòng' : 'Select line'} ${i + 1}`}
                />
              )}
              <span>{i + 1}</span>
            </h3>
            <RfqField
              title={vi ? 'Tên mặt hàng' : 'Item name'}
              size="text"
              required={!readOnly}
              errorKey={`item-name-${i}`}
            >
              {readOnly ? (
                <input value={l.name} readOnly />
              ) : (
                <CodeLookup
                  id={`rfq-product-${i}`}
                  name={`product-${i}`}
                  value={l.productId || l.name}
                  onChange={(v) => onChooseProduct(i, v)}
                  labelOnly
                  floatingPopup
                  required
                  invalid={!!errors[`item-name-${i}`]}
                  minLength={2}
                  maxLength={200}
                  label={vi ? 'Hàng hóa' : 'Item'}
                  placeholder={vi ? 'Chọn hoặc nhập tên hàng' : 'Select or enter an item'}
                  emptyLabel={vi ? 'Chưa chọn mặt hàng' : 'No item selected'}
                  lookupLabel={vi ? 'Tra cứu mặt hàng' : 'Look up item'}
                  noResults={
                    vi ? 'Không có gợi ý. Có thể nhập tên hàng riêng.' : 'No suggestions. Enter a custom item name.'
                  }
                  choices={products.map((p) => ({
                    value: p.id,
                    code: p.id,
                    label: productName(p, locale),
                  }))}
                />
              )}
            </RfqField>
            <RfqField
              title={vi ? 'Số lượng' : 'Quantity'}
              size="short"
              required={!readOnly}
              errorKey={`item-quantity-${i}`}
            >
              <input
                required={!readOnly}
                aria-invalid={!!errors[`item-quantity-${i}`]}
                aria-label={`${vi ? 'Số lượng' : 'Quantity'} ${i + 1}`}
                type="number"
                min="0"
                step="0.001"
                value={l.quantity}
                onChange={(e) => onItemChange(i, { quantity: Number(e.target.value) })}
              />
            </RfqField>
            <RfqField title={vi ? 'Đơn vị tính' : 'Unit'}>
              <select value={l.unit} onChange={(e) => onItemChange(i, { unit: e.target.value })}>
                {!l.unit && <option value="" />}
                {rfqUnits.map((u) => (
                  <option key={u} value={u}>
                    {rfqUnitLabel(u, vi)}
                  </option>
                ))}
              </select>
            </RfqField>
            <RfqField title={vi ? 'Quy cách / Chất lượng' : 'Specifications / Quality'} size="text">
              <textarea
                value={l.specifications}
                maxLength={1000}
                onChange={(e) => onItemChange(i, { specifications: e.target.value })}
              />
            </RfqField>
          </section>
        ))}
      </div>
    </>
  )
}
