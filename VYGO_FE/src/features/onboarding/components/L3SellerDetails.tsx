import type { ChangeEvent } from 'react'
import L3BusinessDetails from './L3BusinessDetails'
import L3TradeDetailsSection from './L3TradeDetailsSection'
import L3EvidenceSections from './L3EvidenceSections'
import type { Locale } from '../../../shared/i18n/messages'
import type { L3Detail, L3Draft, L3Evidence, L3OrderPage } from '../api/l3Api'

type Props = {
  detail: L3Detail
  draft: L3Draft
  setDraft: (draft: L3Draft) => void
  orders: L3OrderPage | null
  ordersLoading: boolean
  busy: boolean
  allow: (action: string) => boolean
  observedAt: number
  vi: boolean
  locale: Locale
  onLoadMoreOrders: (page: number) => void
  onUpload: (event: ChangeEvent<HTMLInputElement>, kind: string) => void
  onView: (file: L3Evidence) => void
  onRescan: (file: L3Evidence) => void
}

/** Seller view of an L3 application: business details, trade details and evidence. */
export default function L3SellerDetails({
  detail,
  draft,
  setDraft,
  orders,
  ordersLoading,
  busy,
  allow,
  observedAt,
  vi,
  locale,
  onLoadMoreOrders,
  onUpload,
  onView,
  onRescan,
}: Props) {
  return (
    <>
      <L3BusinessDetails detail={detail} vi={vi} locale={locale} observedAt={observedAt} />
      <L3TradeDetailsSection
        detail={detail}
        draft={draft}
        onChange={setDraft}
        orders={orders}
        ordersLoading={ordersLoading}
        busy={busy}
        canEdit={allow('Save')}
        vi={vi}
        locale={locale}
        onLoadMoreOrders={(nextPage) => {
          onLoadMoreOrders(nextPage)
        }}
      />
      <L3EvidenceSections
        detail={detail}
        draft={draft}
        onChange={setDraft}
        busy={busy}
        canEdit={allow('Save')}
        canRescan={allow('Save') || allow('Review')}
        vi={vi}
        onUpload={onUpload}
        onView={onView}
        onRescan={onRescan}
      />
    </>
  )
}
