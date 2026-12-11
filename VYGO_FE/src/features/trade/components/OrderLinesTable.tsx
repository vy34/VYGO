import FilterableTable from '../../../shared/components/tables/FilterableTable'
import type { SalesLine } from '../api/salesTypes'

export default function OrderLinesTable({
  lines,
  currency,
  vi,
}: {
  lines: SalesLine[]
  currency: string
  vi: boolean
}) {
  const money = (value: number) =>
    new Intl.NumberFormat(vi ? 'vi-VN' : 'en', { style: 'currency', currency }).format(value)
  const number = (value: number) =>
    new Intl.NumberFormat(vi ? 'vi-VN' : 'en', { maximumFractionDigits: 6 }).format(value)
  const unit = (value: string) =>
    vi
      ? (({ kg: 'kg', tons: 'tấn', containers: 'container', pieces: 'cái', boxes: 'thùng' } as Record<string, string>)[
          value
        ] ?? value)
      : value
  return (
    <div className="sales-grid order-lines-grid">
      <FilterableTable
        vi={vi}
        searchableColumns={[1]}
        aria-label={vi ? 'Chi tiết hàng hóa và giá' : 'Order items and pricing'}
      >
        <colgroup>
          <col className="order-line-index" />
          <col className="order-line-item" />
          <col className="order-line-quantity" />
          <col className="order-line-price" />
          <col className="order-line-discount" />
          <col className="order-line-tax" />
          <col className="order-line-total" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">STT</th>
            <th scope="col">{vi ? 'Mặt hàng / Quy cách' : 'Item / Specifications'}</th>
            <th scope="col" className="sales-number">
              {vi ? 'Số lượng' : 'Quantity'}
            </th>
            <th scope="col" className="sales-number">
              {vi ? 'Đơn giá' : 'Unit price'}
            </th>
            <th scope="col" className="sales-number">
              {vi ? 'Chiết khấu' : 'Discount'}
            </th>
            <th scope="col" className="sales-number">
              {vi ? 'Thuế' : 'Tax'}
            </th>
            <th scope="col" className="sales-number">
              {vi ? 'Thành tiền' : 'Amount'}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <tr key={line.id}>
              <td>{index + 1}</td>
              <td>
                <strong>{line.name}</strong>
                {line.specifications && <small>{line.specifications}</small>}
              </td>
              <td className="sales-number">
                {number(line.quantity)} <span className="order-line-unit">{unit(line.unit)}</span>
              </td>
              <td className="sales-number">{money(line.unitPrice)}</td>
              <td className="sales-number">{number(line.discountRate)}%</td>
              <td className="sales-number">
                {line.taxTreatment === 'Rate'
                  ? `${number(line.taxRate)}%`
                  : line.taxTreatment === 'Exempt'
                    ? vi
                      ? 'Không chịu thuế'
                      : 'Exempt'
                    : line.taxTreatment === 'NotDeclared'
                      ? vi
                        ? 'Không kê khai'
                        : 'Not declared'
                      : vi
                        ? 'Chưa chọn'
                        : 'Unspecified'}
              </td>
              <td className="sales-number">
                <strong>{money(line.total)}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </FilterableTable>
    </div>
  )
}
