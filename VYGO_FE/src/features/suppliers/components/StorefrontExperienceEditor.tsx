import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import type { StorefrontExperience } from '../model/storefrontContent'

export default function StorefrontExperienceEditor({
  rows,
  vi,
  onChange,
}: {
  rows: StorefrontExperience[]
  vi: boolean
  onChange: (rows: StorefrontExperience[]) => void
}) {
  const [editing, setEditing] = useState<{ index: number; initial: StorefrontExperience } | null>(null)
  const title = vi ? 'Lần cung ứng tiêu biểu' : 'Supply case study'
  return (
    <section className="sp-evidence-editor">
      <div className="sp-subsection-heading">
        <h3>{title}</h3>
        <span>{rows.length}/6</span>
      </div>
      {rows.map((row, index) => (
        <div className="sp-experience-entry" key={index}>
          <div>
            <strong>{row.title || `${title} ${index + 1}`}</strong>
            <p>{row.description}</p>
            {row.market && <small>{row.market}</small>}
          </div>
          <div className="sp-experience-actions">
            <button
              type="button"
              className="sp-text-button"
              aria-label={`${vi ? 'Sửa' : 'Edit'} ${row.title || `${title} ${index + 1}`}`}
              onClick={() => setEditing({ index, initial: { ...row } })}
            >
              {vi ? 'Sửa' : 'Edit'}
            </button>
            <button
              type="button"
              className="sp-text-button"
              aria-label={`${vi ? 'Xóa' : 'Remove'} ${row.title || `${title} ${index + 1}`}`}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            >
              {vi ? 'Xóa' : 'Remove'}
            </button>
          </div>
        </div>
      ))}
      {rows.length < 6 && (
        <button
          type="button"
          className="catalog-secondary"
          onClick={() =>
            setEditing({
              index: -1,
              initial: { title: '', description: '', market: '', deliveredOn: null, evidenceUrl: '' },
            })
          }
        >
          {vi ? '+ Thêm lần cung ứng tiêu biểu' : '+ Add supply case study'}
        </button>
      )}
      {editing && (
        <ExperienceDialog
          initial={editing.initial}
          editing={editing.index >= 0}
          vi={vi}
          onClose={() => setEditing(null)}
          onSave={(row) => {
            onChange(editing.index < 0 ? [...rows, row] : rows.map((item, i) => (i === editing.index ? row : item)))
            setEditing(null)
          }}
        />
      )}
    </section>
  )
}

function ExperienceDialog({
  initial,
  editing,
  vi,
  onSave,
  onClose,
}: {
  initial: StorefrontExperience
  editing: boolean
  vi: boolean
  onSave: (row: StorefrontExperience) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [draft, setDraft] = useState(initial)
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  const [dateError, setDateError] = useState(false)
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
    { key: 'title', label: vi ? 'Tiêu đề' : 'Title', required: true, max: 200 },
    {
      key: 'description',
      label: vi ? 'Sản phẩm, số lượng & kết quả cung ứng' : 'Products, quantity & delivery outcome',
      required: true,
      max: 1000,
    },
    { key: 'market', label: vi ? 'Thị trường' : 'Market', max: 200 },
    { key: 'evidenceUrl', label: vi ? 'Liên kết bằng chứng công khai' : 'Public evidence link', max: 1000 },
  ] as const
  return createPortal(
    <div className="seller-onboarding">
      <dialog
        ref={dialog}
        className="seller-certificate-dialog sp-experience-dialog"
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
                  ? 'Sửa lần cung ứng tiêu biểu'
                  : 'Edit supply case study'
                : vi
                  ? 'Thêm lần cung ứng tiêu biểu'
                  : 'Add supply case study'}
            </h2>
          </div>
        </header>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            if (!draft.title.trim() || !draft.description.trim()) return
            if (draft.deliveredOn && draft.deliveredOn > today) {
              setDateError(true)
              document.getElementById(`${id}-date`)?.focus()
              return
            }
            onSave({
              ...draft,
              title: draft.title.trim(),
              description: draft.description.trim(),
              market: draft.market.trim(),
              evidenceUrl: draft.evidenceUrl.trim(),
            })
          }}
        >
          <fieldset className="certificate-form-content">
            <div className="seller-form-grid">
              {fields.map((field) => (
                <div className="seller-field" data-field-size="text" key={field.key}>
                  <label htmlFor={`${id}-${field.key}`}>
                    {field.label}
                    {'required' in field && (
                      <span className="form-required" aria-hidden="true">
                        *
                      </span>
                    )}
                  </label>
                  {field.key === 'description' ? (
                    <textarea
                      id={`${id}-${field.key}`}
                      rows={3}
                      required
                      maxLength={field.max}
                      value={draft.description}
                      onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                    />
                  ) : (
                    <input
                      id={`${id}-${field.key}`}
                      type={field.key === 'evidenceUrl' ? 'url' : 'text'}
                      required={'required' in field}
                      maxLength={field.max}
                      value={draft[field.key]}
                      onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
                    />
                  )}
                </div>
              ))}
              <div className="seller-field" data-field-size="short">
                <label htmlFor={`${id}-date`}>{vi ? 'Ngày giao hàng' : 'Delivery date'}</label>
                <LocalizedDateInput
                  dayFirst
                  id={`${id}-date`}
                  max={today}
                  value={draft.deliveredOn ?? ''}
                  invalid={dateError}
                  describedBy={dateError ? `${id}-date-error` : undefined}
                  onChange={(value) => {
                    setDraft({ ...draft, deliveredOn: value || null })
                    setDateError(false)
                  }}
                />
                {dateError && (
                  <span id={`${id}-date-error`} className="seller-error" role="alert">
                    {vi ? 'Ngày giao hàng không được vượt quá hôm nay.' : 'Delivery date cannot be in the future.'}
                  </span>
                )}
              </div>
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
