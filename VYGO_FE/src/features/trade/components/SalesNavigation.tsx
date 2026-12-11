import type { SalesKind } from '../api/salesTypes'
import '../styles/sales-navigation.css'

export default function SalesNavigation({
  selected,
  seller,
  vi,
  onSelect,
}: {
  selected: SalesKind
  seller: boolean
  vi: boolean
  onSelect: (kind: SalesKind) => void
}) {
  return (
    <nav className="sales-menu sales-navigation" aria-label={vi ? 'Giao dịch của tôi' : 'My transactions'}>
      <div className="sales-navigation-primary">
        <button type="button" aria-pressed={selected === 'Order'} onClick={() => onSelect('Order')}>
          {vi ? (seller ? 'Đơn bán' : 'Đơn mua') : seller ? 'Sales orders' : 'My orders'}
        </button>
        <button type="button" aria-pressed={selected === 'Contract'} onClick={() => onSelect('Contract')}>
          {vi ? 'Hợp đồng' : 'Contracts'}
        </button>
        <button type="button" aria-pressed={selected === 'Quotation'} onClick={() => onSelect('Quotation')}>
          {vi ? (seller ? 'Báo giá đã gửi' : 'Báo giá nhận được') : seller ? 'Sent quotations' : 'Received quotations'}
        </button>
      </div>
    </nav>
  )
}
