import type { SalesKind } from '../api/salesTypes'
import '../styles/sales-navigation.css'

export default function SalesNavigation({
  selected,
  vi,
  onSelect,
}: {
  selected: SalesKind
  vi: boolean
  onSelect: (kind: SalesKind) => void
}) {
  return (
    <nav className="sales-menu sales-navigation" aria-label={vi ? 'Giao dịch của tôi' : 'My transactions'}>
      <div className="sales-navigation-primary">
        <button type="button" aria-pressed={selected === 'Order'} onClick={() => onSelect('Order')}>
          {vi ? 'Đơn bán' : 'Sales orders'}
        </button>
        <button type="button" aria-pressed={selected === 'Contract'} onClick={() => onSelect('Contract')}>
          {vi ? 'Hợp đồng' : 'Contracts'}
        </button>
        <button type="button" aria-pressed={selected === 'Quotation'} onClick={() => onSelect('Quotation')}>
          {vi ? 'Báo giá đã gửi' : 'Sent quotations'}
        </button>
      </div>
    </nav>
  )
}
