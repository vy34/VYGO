import FilterableTable from '../../../../shared/components/tables/FilterableTable'
import { useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocale } from '../../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../../shared/components/icons/OverviewIcon'
import './payment-terms-input.css'

const terms = [
  ['EXW', 'Giao tại xưởng', 'Ex Works'],
  ['FCA', 'Giao cho người chuyên chở', 'Free Carrier'],
  ['CPT', 'Cước phí trả tới', 'Carriage Paid To'],
  ['CIP', 'Cước phí và bảo hiểm trả tới', 'Carriage and Insurance Paid To'],
  ['DAP', 'Giao tại nơi đến', 'Delivered at Place'],
  ['DPU', 'Giao tại nơi đến đã dỡ hàng', 'Delivered at Place Unloaded'],
  ['DDP', 'Giao đã nộp thuế', 'Delivered Duty Paid'],
  ['FAS', 'Giao dọc mạn tàu', 'Free Alongside Ship'],
  ['FOB', 'Giao lên tàu', 'Free on Board'],
  ['CFR', 'Tiền hàng và cước phí', 'Cost and Freight'],
  ['CIF', 'Tiền hàng, bảo hiểm và cước phí', 'Cost, Insurance and Freight'],
]
const fold = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .trim()

export default function IncotermInput({
  value,
  onChange,
  readOnly = false,
  supplierProposal = false,
}: {
  value: string
  onChange: (value: string) => void
  readOnly?: boolean
  supplierProposal?: boolean
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [query, setQuery] = useState('')
  const emptyLabel = supplierProposal
    ? vi
      ? 'Theo đề xuất NCC'
      : 'Supplier proposal'
    : vi
      ? 'Không áp dụng'
      : 'Not used'
  const choices = [
    { code: '', label: emptyLabel },
    ...terms.map(([code, vietnamese, english]) => ({ code, label: vi ? vietnamese : english })),
  ]
  const filtered = choices.filter((option) => fold(`${option.code} ${option.label}`).includes(fold(query)))
  const selected = choices.find((option) => option.code === value)
  function open() {
    setQuery('')
    dialog.current?.showModal()
  }
  function close() {
    dialog.current?.close()
    trigger.current?.focus()
  }
  function choose(code: string) {
    onChange(code)
    close()
  }

  if (readOnly) return <input readOnly value={value || emptyLabel} />
  return (
    <div className="payment-terms-input incoterm-input">
      <div className="payment-terms-control">
        <input
          aria-label="Incoterms 2020"
          readOnly
          value={value || emptyLabel}
          title={selected?.label}
          onClick={open}
          onKeyDown={(event) => {
            if (['Enter', 'ArrowDown', ' '].includes(event.key)) {
              event.preventDefault()
              open()
            }
          }}
        />
        <button
          ref={trigger}
          type="button"
          aria-label={vi ? 'Tra cứu Incoterms' : 'Look up Incoterms'}
          aria-haspopup="dialog"
          aria-controls={id}
          onClick={open}
        >
          <OverviewIcon name="search" size={17} />
        </button>
      </div>
      {createPortal(
        <dialog
          ref={dialog}
          id={id}
          className="sales-page payment-terms-dialog incoterm-dialog"
          aria-labelledby={`${id}-title`}
          onCancel={(event) => {
            event.preventDefault()
            close()
          }}
          onClick={(event) => event.stopPropagation()}
        >
          <header>
            <h2 id={`${id}-title`}>
              {vi ? 'Danh mục điều kiện giao hàng · Incoterms® 2020' : 'Delivery terms catalogue · Incoterms® 2020'}
            </h2>
            <button
              type="button"
              aria-label={vi ? 'Đóng danh mục Incoterms' : 'Close Incoterms catalogue'}
              onClick={close}
            >
              <OverviewIcon name="close" size={18} />
            </button>
          </header>
          <div className="payment-terms-search">
            <OverviewIcon name="search" size={17} />
            <input
              autoFocus
              type="search"
              value={query}
              maxLength={200}
              aria-label={vi ? 'Tìm nhanh Incoterms' : 'Search Incoterms'}
              placeholder={vi ? 'Tìm nhanh theo mã hoặc tên' : 'Search code or name'}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="payment-terms-table">
            <FilterableTable vi={vi} searchableColumns={[0, 1]}>
              <thead>
                <tr>
                  <th>{vi ? 'Mã điều kiện' : 'Code'}</th>
                  <th>{vi ? 'Tên điều kiện giao hàng' : 'Delivery terms'}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((option) => (
                  <tr
                    key={option.code}
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      choose(option.code)
                    }}
                  >
                    <td>
                      <button
                        type="button"
                        aria-label={option.code || emptyLabel}
                        onClick={(event) => {
                          event.preventDefault()
                          event.stopPropagation()
                          choose(option.code)
                        }}
                      >
                        {option.code || '—'}
                      </button>
                    </td>
                    <td>{option.label}</td>
                  </tr>
                ))}
              </tbody>
            </FilterableTable>
            {!filtered.length && (
              <p role="status">{vi ? 'Không tìm thấy điều kiện giao hàng.' : 'No matching delivery terms.'}</p>
            )}
          </div>
          <footer>
            <span>
              {filtered.length} / {choices.length} {vi ? 'bản ghi' : 'records'}
            </span>
            <button type="button" onClick={() => setQuery('')}>
              <OverviewIcon name="refresh" size={14} />
              {vi ? 'Làm mới' : 'Refresh'}
            </button>
          </footer>
        </dialog>,
        document.body,
      )}
    </div>
  )
}
