import FilterableTable from '../../../shared/components/tables/FilterableTable'
import type { SalesDoc } from '../api/salesApi'
import '../styles/contract-order-progress.css'

export default function ContractOrderProgress({ doc, vi }: { doc: SalesDoc; vi: boolean }) {
  const number = (value: number) =>
    new Intl.NumberFormat(vi ? 'vi-VN' : 'en', { maximumFractionDigits: 6 }).format(value)
  const unit = (value: string) =>
    vi
      ? (({ tons: 'tấn', containers: 'container', pieces: 'cái', boxes: 'thùng' } as Record<string, string>)[value] ??
        value)
      : value
  return (
    <section
      className="sales-tab-content contract-order-progress"
      aria-label={vi ? 'Theo dõi đặt hàng theo hợp đồng' : 'Contract order allocation'}
    >
      <h3>{vi ? 'Đặt hàng theo từng đợt' : 'Order in batches'}</h3>
      <p>
        {vi
          ? 'Theo dõi số lượng của từng mặt hàng trong hợp đồng. Đã chốt là lượng trên các đơn hai bên đã xác nhận; giữ chỗ là lượng trên các đơn đang xử lý. Đơn bị hủy hoặc từ chối sẽ trả lại lượng có thể đặt.'
          : 'Track each contract item. Confirmed quantities belong to orders accepted by both parties; reserved quantities belong to orders still being processed. Cancelled or declined orders release their quantities.'}
      </p>
      <div className="sales-grid">
        <FilterableTable
          vi={vi}
          searchableColumns={[0, 1]}
          aria-label={
            vi
              ? 'Số lượng cam kết, đã chốt, giữ chỗ và còn có thể đặt theo từng mặt hàng'
              : 'Contracted, confirmed, reserved and available quantities by item'
          }
        >
          <thead>
            <tr>
              {[
                vi ? 'Mặt hàng / Quy cách' : 'Item / Specifications',
                vi ? 'ĐVT' : 'Unit',
                vi ? 'Lượng hợp đồng' : 'Contract quantity',
                vi ? 'Đã chốt đơn' : 'Confirmed orders',
                vi ? 'Đang giữ chỗ' : 'Reserved',
                vi ? 'Còn có thể đặt' : 'Available to order',
              ].map((title, index) => (
                <th key={title} scope="col" className={index > 1 ? 'sales-number' : undefined}>
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((line) => {
              const ordered = line.orderedQuantity
              const reserved = ordered === undefined ? null : Math.max(0, line.reserved - ordered)
              const available = Math.max(0, line.quantity - line.reserved)
              return (
                <tr key={line.id}>
                  <td>
                    <strong>{line.name}</strong>
                    {line.specifications && <small>{line.specifications}</small>}
                  </td>
                  <td>{unit(line.unit)}</td>
                  <td className="sales-number">{number(line.quantity)}</td>
                  <td className="sales-number">{ordered === undefined ? '' : number(ordered)}</td>
                  <td className="sales-number">{reserved === null ? '' : number(reserved)}</td>
                  <td className="sales-number contract-available">{number(available)}</td>
                </tr>
              )
            })}
          </tbody>
        </FilterableTable>
      </div>
      <p>
        {vi
          ? 'Chọn “Lập đơn từ hợp đồng” để nhập lượng cần đặt cho đợt tiếp theo. Tiến độ giao nhận và thanh toán được theo dõi trên từng đơn hàng.'
          : 'Choose “Create order from contract” to enter quantities for the next batch. Track delivery and payment progress on each order.'}
      </p>
    </section>
  )
}
