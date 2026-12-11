import type { Dispatch, SetStateAction } from 'react'
import { Link } from 'react-router'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { SupplierConversationPage } from '../api/supplierChatApi'
import { readProductMessage } from './SupplierChatProduct'
import { avatarTone, INBOX_PAGE_SIZE, initials } from '../model/supplierChatView'

type Props = {
  inbox: SupplierConversationPage | null
  inboxError: string
  search: string
  debouncedSearch: string
  page: number
  setPage: Dispatch<SetStateAction<number>>
  base: string
  activeId: string | undefined
  embedded: boolean
  vi: boolean
  onSearch: (value: string) => void
  onOpen: (id: string) => void
}

/** Searchable, paged conversation list. */
export default function SupplierChatInbox({
  inbox,
  inboxError,
  search,
  debouncedSearch,
  page,
  setPage,
  base,
  activeId,
  embedded,
  vi,
  onSearch,
  onOpen,
}: Props) {
  const id = activeId
  return (
    <aside className="supplier-message-inbox" aria-label={vi ? 'Cuộc trao đổi' : 'Conversations'}>
      <header className="supplier-inbox-heading">
        <h2>{vi ? 'Tin nhắn' : 'Messages'}</h2>
        <span>{inbox?.totalCount ?? 0}</span>
      </header>
      <label className="supplier-inbox-search">
        <OverviewIcon name="search" size={18} />
        <input
          type="search"
          aria-label={vi ? 'Tìm hội thoại' : 'Search conversations'}
          placeholder={vi ? 'Tìm hội thoại' : 'Search conversations'}
          maxLength={200}
          value={search}
          onChange={(event) => {
            onSearch(event.target.value)
          }}
        />
      </label>
      {inboxError && <ToastNotice variant="error">{inboxError}</ToastNotice>}
      {!inbox && !inboxError && <p role="status">{vi ? 'Đang tải…' : 'Loading…'}</p>}
      {inbox?.items.map((item) => (
        <Link
          to={`${base}/${item.id}`}
          onClick={(event) => {
            if (embedded) {
              event.preventDefault()
              onOpen(item.id)
            }
          }}
          key={item.id}
          aria-current={id === item.id ? 'page' : undefined}
        >
          <span className="supplier-chat-avatar" data-tone={avatarTone(item.partnerName)} aria-hidden="true">
            {initials(item.partnerName)}
          </span>
          <div className="supplier-inbox-copy">
            <strong>{item.partnerName}</strong>
            <span>
              {readProductMessage(item.lastMessage)?.product.name ||
                item.lastMessage ||
                (vi ? 'Chưa có tin nhắn' : 'No messages yet')}
            </span>
          </div>
          <time dateTime={item.updatedAt}>
            {new Date(item.updatedAt).toLocaleDateString(vi ? 'vi-VN' : 'en-GB', {
              day: '2-digit',
              month: '2-digit',
            })}
          </time>
        </Link>
      ))}
      {inbox && !inbox.items.length && (
        <p>
          {debouncedSearch
            ? vi
              ? 'Không tìm thấy hội thoại phù hợp.'
              : 'No matching conversations.'
            : vi
              ? 'Chưa có cuộc trao đổi. Bạn có thể bắt đầu từ trang nhà cung cấp.'
              : 'No conversations yet. Start from a supplier profile.'}
        </p>
      )}
      {inbox && inbox.totalCount > INBOX_PAGE_SIZE && (
        <footer>
          <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>
            {vi ? 'Trước' : 'Previous'}
          </button>
          <span>{page}</span>
          <button
            type="button"
            disabled={page * INBOX_PAGE_SIZE >= inbox.totalCount}
            onClick={() => setPage((current) => current + 1)}
          >
            {vi ? 'Sau' : 'Next'}
          </button>
        </footer>
      )}
    </aside>
  )
}
