import FilterableTable from '../../../../shared/components/tables/FilterableTable'
import { useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocale } from '../../../../shared/i18n/LocaleProvider'
import { selectedTax, taxCatalogue } from '../../model/taxCatalogue'
import type { TaxChoice } from '../../model/taxCatalogue'
import OverviewIcon from '../../../../shared/components/icons/OverviewIcon'
import './payment-terms-input.css'

const fold = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .trim()

export default function TaxTreatmentInput({
  code,
  treatment,
  rate,
  readOnly = false,
  onChange,
}: {
  code?: string
  treatment?: string
  rate?: number
  readOnly?: boolean
  onChange: (tax: TaxChoice) => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [query, setQuery] = useState('')
  const chosen = selectedTax(code, treatment, rate)
  const display = chosen?.code ?? (treatment === 'Rate' ? `${rate ?? 0}%` : '')
  const options = taxCatalogue.filter((option) =>
    fold(`${option.code} ${vi ? option.vi : option.en}`).includes(fold(query)),
  )
  function close() {
    dialog.current?.close()
    trigger.current?.focus()
  }
  function choose(tax: TaxChoice) {
    onChange(tax)
    close()
  }

  if (readOnly) return <input aria-label={vi ? 'Xử lý thuế' : 'Tax treatment'} readOnly value={display} />
  return (
    <div className="payment-terms-input tax-treatment-input">
      <div className="payment-terms-control">
        <input
          aria-label={vi ? 'Xử lý thuế' : 'Tax treatment'}
          readOnly
          value={display}
          title={chosen ? (vi ? chosen.vi : chosen.en) : ''}
          placeholder={vi ? 'Chọn mã thuế' : 'Select tax code'}
          onClick={() => {
            setQuery('')
            dialog.current?.showModal()
          }}
          onKeyDown={(event) => {
            if (['Enter', 'ArrowDown', ' '].includes(event.key)) {
              event.preventDefault()
              setQuery('')
              dialog.current?.showModal()
            }
          }}
        />
        <button
          ref={trigger}
          type="button"
          aria-haspopup="dialog"
          aria-controls={id}
          aria-label={vi ? 'Tra cứu xử lý thuế' : 'Look up tax treatment'}
          onClick={() => {
            setQuery('')
            dialog.current?.showModal()
          }}
        >
          <OverviewIcon name="search" size={17} />
        </button>
      </div>
      {createPortal(
        <dialog
          ref={dialog}
          id={id}
          className="sales-page payment-terms-dialog tax-treatment-dialog"
          aria-labelledby={`${id}-title`}
          onCancel={(event) => {
            event.preventDefault()
            close()
          }}
          onClick={(event) => event.stopPropagation()}
        >
          <header>
            <h2 id={`${id}-title`}>{vi ? 'Danh mục thuế suất thuế giá trị gia tăng' : 'VAT tax catalogue'}</h2>
            <button type="button" aria-label={vi ? 'Đóng danh mục thuế' : 'Close tax catalogue'} onClick={close}>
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
              aria-label={vi ? 'Tìm nhanh mã thuế' : 'Search tax codes'}
              placeholder={vi ? 'Tìm nhanh theo mã hoặc tên thuế' : 'Search code or tax name'}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="payment-terms-table">
            <FilterableTable vi={vi} searchableColumns={[0, 1]}>
              <thead>
                <tr>
                  <th>{vi ? 'Mã thuế' : 'Tax code'}</th>
                  <th>{vi ? 'Tên thuế' : 'Tax name'}</th>
                </tr>
              </thead>
              <tbody>
                {options.map((option) => (
                  <tr
                    key={option.code}
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      choose(option)
                    }}
                  >
                    <td>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.preventDefault()
                          event.stopPropagation()
                          choose(option)
                        }}
                      >
                        {option.code}
                      </button>
                    </td>
                    <td>{vi ? option.vi : option.en}</td>
                  </tr>
                ))}
              </tbody>
            </FilterableTable>
            {!options.length && <p role="status">{vi ? 'Không tìm thấy mã thuế.' : 'No matching tax code.'}</p>}
          </div>
          <footer>
            <span>
              {options.length} / {taxCatalogue.length} {vi ? 'bản ghi' : 'records'}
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
