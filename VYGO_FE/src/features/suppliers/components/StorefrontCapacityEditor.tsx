import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import CodeLookup from '../../../shared/components/forms/CodeLookup'
import { useSupplierFilters } from '../hooks/useSupplierFilters'
import type { StorefrontCapacity } from '../model/storefrontContent'

export default function StorefrontCapacityEditor({
  rows,
  vi,
  onChange,
}: {
  rows: StorefrontCapacity[]
  vi: boolean
  onChange: (rows: StorefrontCapacity[]) => void
}) {
  const [editing, setEditing] = useState<{ index: number; initial: StorefrontCapacity } | null>(null)
  const title = vi ? 'Công suất theo nhóm hàng' : 'Capacity by product group'
  return (
    <section className="sp-evidence-editor">
      <div className="sp-subsection-heading">
        <h3>{title}</h3>
        <span>{rows.length}/16</span>
      </div>
      {rows.map((row, index) => (
        <div className="sp-experience-entry" key={index}>
          <div>
            <strong>{row.productGroup}</strong>
            <p>
              {row.monthlyTons.toLocaleString(vi ? 'vi-VN' : 'en-US')} {vi ? 'tấn/tháng' : 'tons/month'}
            </p>
            {row.season && (
              <p>
                {vi ? 'Mùa vụ / thời gian có hàng' : 'Season / availability'}: {row.season}
              </p>
            )}
            {row.leadTime && (
              <p>
                {vi ? 'Thời gian chuẩn bị hàng' : 'Order lead time'}: {row.leadTime}
              </p>
            )}
          </div>
          <div className="sp-experience-actions">
            <button
              id={`capacity-${index}-productGroup`}
              type="button"
              className="sp-text-button"
              aria-label={`${vi ? 'Sửa' : 'Edit'} ${row.productGroup}`}
              onClick={() => setEditing({ index, initial: { ...row } })}
            >
              {vi ? 'Sửa' : 'Edit'}
            </button>
            <button
              type="button"
              className="sp-text-button"
              aria-label={`${vi ? 'Xóa' : 'Remove'} ${row.productGroup}`}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            >
              {vi ? 'Xóa' : 'Remove'}
            </button>
          </div>
        </div>
      ))}
      {rows.length < 16 && (
        <button
          id={!rows.length ? 'capacity-0-productGroup' : undefined}
          type="button"
          className="catalog-secondary"
          onClick={() =>
            setEditing({ index: -1, initial: { productGroup: '', monthlyTons: 1, season: '', leadTime: '' } })
          }
        >
          {vi ? '+ Thêm công suất theo nhóm hàng' : '+ Add capacity by product group'}
        </button>
      )}
      {editing && (
        <CapacityDialog
          initial={editing.initial}
          editing={editing.index >= 0}
          vi={vi}
          onClose={() => setEditing(null)}
          onSave={(row) => {
            onChange(
              editing.index < 0 ? [...rows, row] : rows.map((item, index) => (index === editing.index ? row : item)),
            )
            setEditing(null)
          }}
        />
      )}
    </section>
  )
}

function CapacityDialog({
  initial,
  editing,
  vi,
  onSave,
  onClose,
}: {
  initial: StorefrontCapacity
  editing: boolean
  vi: boolean
  onSave: (row: StorefrontCapacity) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [draft, setDraft] = useState(() => ({ ...initial, monthlyTons: String(initial.monthlyTons) }))
  const [attempt, setAttempt] = useState(0)
  const { filters, error: lookupError } = useSupplierFilters(attempt)
  const [groupError, setGroupError] = useState(false)
  const categories = filters?.categories ?? []
  const selectedGroup = categories.find((item) =>
    [item.code, item.nameVi, item.nameEn].includes(draft.productGroup.trim()),
  )
  useEffect(() => {
    const element = dialog.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element?.showModal()
    return () => {
      element?.close()
      document.body.style.overflow = overflow
      previous?.focus({ preventScroll: true })
    }
  }, [])
  const fields = [
    { key: 'productGroup', label: vi ? 'Nhóm hàng' : 'Product group', required: true, max: 200 },
    { key: 'monthlyTons', label: vi ? 'Công suất (tấn/tháng)' : 'Capacity (tons/month)', required: true, max: 200 },
    { key: 'season', label: vi ? 'Mùa vụ / thời gian có hàng' : 'Season / availability', required: false, max: 500 },
    { key: 'leadTime', label: vi ? 'Thời gian chuẩn bị hàng' : 'Order lead time', required: false, max: 500 },
  ] as const
  return createPortal(
    <div className="seller-onboarding">
      <dialog
        ref={dialog}
        className="seller-certificate-dialog sp-capacity-dialog"
        aria-labelledby={`${id}-title`}
        onCancel={(event) => {
          event.preventDefault()
          onClose()
        }}
      >
        <header className="seller-dialog-heading">
          <span className="seller-dialog-icon">
            <OverviewIcon name="document" />
          </span>
          <div>
            <h2 id={`${id}-title`}>
              {editing
                ? vi
                  ? 'Sửa công suất theo nhóm hàng'
                  : 'Edit capacity by product group'
                : vi
                  ? 'Thêm công suất theo nhóm hàng'
                  : 'Add capacity by product group'}
            </h2>
          </div>
        </header>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            const monthlyTons = Number(draft.monthlyTons)
            if (!selectedGroup) {
              setGroupError(true)
              document.getElementById(`${id}-productGroup`)?.focus()
              return
            }
            if (!Number.isFinite(monthlyTons) || monthlyTons < 0.001 || monthlyTons > 1e9) return
            onSave({
              productGroup: selectedGroup.nameVi,
              monthlyTons,
              season: draft.season.trim(),
              leadTime: draft.leadTime.trim(),
            })
          }}
        >
          <fieldset className="certificate-form-content">
            <div className="seller-form-grid">
              {fields.map((field) => (
                <div
                  key={field.key}
                  className="seller-field"
                  data-field-size={
                    field.key === 'monthlyTons' ? 'short' : field.key === 'productGroup' ? 'standard' : 'text'
                  }
                >
                  <label htmlFor={`${id}-${field.key}`}>
                    {field.label}
                    {field.required && (
                      <span className="form-required" aria-hidden="true">
                        *
                      </span>
                    )}
                  </label>
                  {field.key === 'productGroup' ? (
                    <CodeLookup
                      id={`${id}-productGroup`}
                      name="productGroup"
                      value={selectedGroup?.nameVi ?? draft.productGroup}
                      labelOnly
                      floatingPopup
                      choices={categories.map((item) => ({
                        value: item.nameVi,
                        code: `${item.code} ${item.nameVi} ${item.nameEn}`,
                        label: vi ? item.nameVi : item.nameEn,
                      }))}
                      label={field.label}
                      placeholder={
                        !filters && !lookupError
                          ? vi
                            ? 'Đang tải nhóm hàng…'
                            : 'Loading product groups…'
                          : vi
                            ? 'Tìm và chọn nhóm hàng'
                            : 'Find and select a product group'
                      }
                      emptyLabel=""
                      lookupLabel={vi ? 'Tra cứu nhóm hàng' : 'Look up product group'}
                      noResults={vi ? 'Không có nhóm hàng phù hợp.' : 'No matching product groups.'}
                      invalid={groupError}
                      describedBy={groupError || lookupError ? `${id}-group-error` : undefined}
                      onChange={(value) => {
                        setDraft({ ...draft, productGroup: value })
                        setGroupError(false)
                      }}
                    />
                  ) : (
                    <input
                      id={`${id}-${field.key}`}
                      type={field.key === 'monthlyTons' ? 'number' : 'text'}
                      required={field.required}
                      maxLength={field.max}
                      min={field.key === 'monthlyTons' ? 0.001 : undefined}
                      max={field.key === 'monthlyTons' ? 1e9 : undefined}
                      step={field.key === 'monthlyTons' ? '.001' : undefined}
                      value={draft[field.key]}
                      onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
                    />
                  )}
                  {field.key === 'productGroup' && (lookupError || groupError) && (
                    <span id={`${id}-group-error`} className="seller-error" role="alert">
                      {lookupError ? (
                        <>
                          {vi ? 'Không tải được nhóm hàng.' : 'Unable to load product groups.'}{' '}
                          <button
                            type="button"
                            className="sp-text-button"
                            onClick={() => setAttempt((value) => value + 1)}
                          >
                            {vi ? 'Thử lại' : 'Retry'}
                          </button>
                        </>
                      ) : vi ? (
                        'Vui lòng chọn nhóm hàng từ danh mục.'
                      ) : (
                        'Please select a product group from the list.'
                      )}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <footer className="seller-actions">
              <button type="submit" className="seller-primary">
                {vi ? 'Lưu' : 'Save'}
              </button>
              <button type="button" className="seller-secondary" onClick={onClose}>
                {vi ? 'Hủy' : 'Cancel'}
              </button>
            </footer>
          </fieldset>
        </form>
      </dialog>
    </div>,
    document.body,
  )
}
