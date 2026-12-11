import type { Dispatch, RefObject, SetStateAction } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import type { SalesKind } from '../api/salesTypes'

export type SalesSearchDraft = { query: string; state: string; work: string; from: string; to: string }

type Props = {
  dialogRef: RefObject<HTMLDialogElement | null>
  draft: SalesSearchDraft
  setDraft: Dispatch<SetStateAction<SalesSearchDraft>>
  kind: SalesKind
  seller: boolean
  vi: boolean
  states: string[]
  statusLabel: (state: string) => string
  onSubmit: () => void
}

/** Modal search over expiry dates, work queue, reference/partner and status. Applies only on submit. */
export default function MarketplaceSalesSearchDialog({
  dialogRef,
  draft,
  setDraft,
  kind,
  seller,
  vi,
  states,
  statusLabel,
  onSubmit,
}: Props) {
  const contract = kind === 'Contract'
  return (
    <dialog
      ref={dialogRef}
      className="list-search-dialog"
      aria-labelledby="marketplace-search-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) dialogRef.current?.close()
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
          dialogRef.current?.close()
        }}
      >
        <header>
          <OverviewIcon name="search" size={22} />
          <h2 id="marketplace-search-title">{vi ? 'Tìm giao dịch' : 'Search transactions'}</h2>
        </header>
        <div className="list-search-fields">
          {!contract && (
            <>
              <label data-field-size="short">
                <span>{vi ? 'Hiệu lực từ ngày' : 'Expiry from'}</span>
                <LocalizedDateInput
                  id="marketplace-expiry-from"
                  dayFirst
                  value={draft.from}
                  max={draft.to || undefined}
                  onChange={(from) => setDraft((value) => ({ ...value, from }))}
                />
              </label>
              <label data-field-size="short">
                <span>{vi ? 'Hiệu lực đến ngày' : 'Expiry through'}</span>
                <LocalizedDateInput
                  id="marketplace-expiry-to"
                  dayFirst
                  value={draft.to}
                  min={draft.from || undefined}
                  onChange={(to) => setDraft((value) => ({ ...value, to }))}
                />
              </label>
            </>
          )}
          {kind === 'Order' && (
            <label data-field-size="standard">
              <span>{vi ? 'Công việc cần xử lý' : 'Work to handle'}</span>
              <select
                value={draft.work}
                onChange={(event) => setDraft((value) => ({ ...value, work: event.target.value }))}
              >
                {[
                  ['', vi ? 'Tất cả' : 'All'],
                  ['Mine', vi ? 'Cần tôi xử lý' : 'My work'],
                  ['Waiting', vi ? 'Chờ đối tác' : 'Waiting'],
                  ['DueSoon', vi ? 'Sắp / Đến hạn' : 'Due soon'],
                  ['Overdue', vi ? 'Quá hạn' : 'Overdue'],
                  ['Issues', vi ? 'Có vấn đề' : 'Issues'],
                  ...(seller
                    ? [
                        [
                          'Commission',
                          vi ? 'Đã hoàn thành · Chờ tất toán hoa hồng' : 'Trade completed · Commission unsettled',
                        ],
                      ]
                    : []),
                ].map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label data-field-size="text">
            <span>{vi ? 'Mã giao dịch / Đối tác' : 'Reference / Partner'}</span>
            <input
              type="search"
              maxLength={200}
              value={draft.query}
              onChange={(event) => setDraft((value) => ({ ...value, query: event.target.value }))}
            />
          </label>
          <label data-field-size="standard">
            <span>{vi ? 'Trạng thái' : 'Status'}</span>
            <select
              value={draft.state}
              onChange={(event) => setDraft((value) => ({ ...value, state: event.target.value }))}
            >
              <option value="">{vi ? 'Tất cả' : 'All'}</option>
              {states.map((value) => (
                <option key={value} value={value}>
                  {statusLabel(value)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <footer>
          <button type="button" onClick={() => setDraft({ query: '', state: '', work: '', from: '', to: '' })}>
            {vi ? 'Xóa điều kiện' : 'Clear conditions'}
          </button>
          <button type="submit" data-tone="primary">
            {vi ? 'Tìm' : 'Search'}
          </button>
          <button type="button" onClick={() => dialogRef.current?.close()}>
            {vi ? 'Hủy' : 'Cancel'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
