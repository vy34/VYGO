import FilterableTable from '../../../../shared/components/tables/FilterableTable'
import { useId, useRef, useState } from 'react'
import { useLocale } from '../../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../../shared/components/icons/OverviewIcon'
import './payment-terms-input.css'

export default function PaymentTermsInput({
  value,
  onChange,
  readOnly = false,
}: {
  value: string
  onChange: (value: string) => void
  readOnly?: boolean
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [query, setQuery] = useState('')
  const choices = [10, 20, 30].map((days) => ({
    code: String(days),
    label: vi ? `Hạn thanh toán trong vòng ${days} ngày` : `Payment due within ${days} days`,
  }))
  const filtered = choices.filter((option) =>
    `${option.code} ${option.label}`
      .toLocaleLowerCase(locale)
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .includes(
        query
          .toLocaleLowerCase(locale)
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '')
          .trim(),
      ),
  )
  function close() {
    dialog.current?.close()
    trigger.current?.focus()
  }
  function choose(label: string) {
    onChange(label)
    close()
  }

  if (readOnly) return <input readOnly value={value} />
  return (
    <div className="payment-terms-input">
      <div className="payment-terms-control">
        <input value={value} maxLength={1000} onChange={(event) => onChange(event.target.value)} />
        <button
          ref={trigger}
          type="button"
          aria-haspopup="dialog"
          aria-controls={id}
          aria-label={vi ? 'Tra cứu điều kiện thanh toán' : 'Look up payment terms'}
          title={vi ? 'Danh mục thanh toán' : 'Payment terms catalogue'}
          onClick={() => {
            setQuery('')
            dialog.current?.showModal()
          }}
        >
          <OverviewIcon name="search" size={17} />
        </button>
      </div>
      <dialog
        ref={dialog}
        id={id}
        className="sales-page payment-terms-dialog"
        aria-labelledby={`${id}-title`}
        onCancel={(event) => {
          event.preventDefault()
          close()
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <h2 id={`${id}-title`}>{vi ? 'Danh mục thanh toán' : 'Payment terms catalogue'}</h2>
          <button
            type="button"
            aria-label={vi ? 'Đóng danh mục thanh toán' : 'Close payment terms catalogue'}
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
            aria-label={vi ? 'Tìm nhanh điều kiện thanh toán' : 'Search payment terms'}
            placeholder={vi ? 'Tìm nhanh theo mã hoặc tên' : 'Search code or name'}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="payment-terms-table">
          <FilterableTable vi={vi} searchableColumns={[0, 1]}>
            <thead>
              <tr>
                <th>{vi ? 'Mã thanh toán' : 'Code'}</th>
                <th>{vi ? 'Tên thanh toán' : 'Payment terms'}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((option) => (
                <tr
                  key={option.code}
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    choose(option.label)
                  }}
                >
                  <td>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        choose(option.label)
                      }}
                    >
                      {option.code}
                    </button>
                  </td>
                  <td>{option.label}</td>
                </tr>
              ))}
            </tbody>
          </FilterableTable>
          {!filtered.length && (
            <p role="status">{vi ? 'Không tìm thấy điều kiện thanh toán.' : 'No matching payment terms.'}</p>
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
      </dialog>
    </div>
  )
}
