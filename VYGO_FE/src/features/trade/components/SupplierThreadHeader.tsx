import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { SupplierConversation } from '../api/supplierChatApi'
import { avatarTone, initials } from '../model/supplierChatView'

type Props = {
  thread: SupplierConversation
  partnerName: string
  connected: boolean
  presence: Record<string, boolean | undefined>
  vi: boolean
  onBack: () => void
}

/** Partner identity, presence and storefront link above the message log. */
export default function SupplierThreadHeader({ thread, partnerName, connected, presence, vi, onBack }: Props) {
  return (
    <header>
      <button
        type="button"
        className="supplier-thread-back"
        aria-label={vi ? 'Quay lại hội thoại' : 'Back to conversations'}
        onClick={() => {
          onBack()
        }}
      >
        <OverviewIcon name="arrow" size={20} />
      </button>
      <span className="supplier-chat-avatar" data-tone={avatarTone(partnerName)} aria-hidden="true">
        {initials(partnerName)}
      </span>
      <div className="supplier-thread-identity">
        <strong>{partnerName}</strong>
        <span>{thread.isBuyer ? (vi ? 'Nhà cung cấp' : 'Supplier') : vi ? 'Khách hàng' : 'Customer'}</span>
        <span className="supplier-thread-presence" data-online={connected && presence[thread.id] === true}>
          {!connected || presence[thread.id] === undefined
            ? vi
              ? 'Đang kết nối…'
              : 'Connecting…'
            : presence[thread.id]
              ? vi
                ? 'Đang hoạt động'
                : 'Online'
              : vi
                ? 'Ngoại tuyến'
                : 'Offline'}
        </span>
      </div>
      <Link className="supplier-thread-profile" to={`/suppliers/${thread.sellerId}`}>
        <OverviewIcon name="briefcase" size={19} />
        <span>{vi ? 'Hồ sơ nhà cung cấp' : 'Supplier profile'}</span>
      </Link>
    </header>
  )
}
