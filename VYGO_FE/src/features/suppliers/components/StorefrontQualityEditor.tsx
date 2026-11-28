import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { parseCalendarDate } from '../../../shared/i18n/calendarDate'
import { publicWebUrl } from '../model/storefrontContent'
import { productExperienceApi } from '../../catalog/model/productContent'
import type { StorefrontQualityReport } from '../model/storefrontContent'

export default function StorefrontQualityEditor({
  rows,
  vi,
  onChange,
}: {
  rows: StorefrontQualityReport[]
  vi: boolean
  onChange: (rows: StorefrontQualityReport[]) => void
}) {
  const [editing, setEditing] = useState<{ index: number; initial: StorefrontQualityReport } | null>(null)
  const title = vi ? 'Kết quả kiểm nghiệm' : 'Laboratory reports'
  return (
    <section className="sp-evidence-editor">
      <div className="sp-subsection-heading">
        <h3>{title}</h3>
        <span>{rows.length}/8</span>
      </div>
      {rows.map((row, index) => (
        <div className="sp-experience-entry" key={index}>
          <div>
            <strong>{row.name}</strong>
            <p>{row.laboratory}</p>
            <p>{row.scope}</p>
          </div>
          <div className="sp-experience-actions">
            <button
              type="button"
              className="sp-text-button"
              aria-label={`${vi ? 'Sửa' : 'Edit'} ${row.name}`}
              onClick={() => setEditing({ index, initial: { ...row } })}
            >
              {vi ? 'Sửa' : 'Edit'}
            </button>
            <button
              type="button"
              className="sp-text-button"
              aria-label={`${vi ? 'Xóa' : 'Remove'} ${row.name}`}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            >
              {vi ? 'Xóa' : 'Remove'}
            </button>
          </div>
        </div>
      ))}
      {rows.length < 8 && (
        <button
          type="button"
          className="catalog-secondary"
          onClick={() =>
            setEditing({ index: -1, initial: { name: '', laboratory: '', scope: '', testedOn: null, reportUrl: '' } })
          }
        >
          {vi ? '+ Thêm kết quả kiểm nghiệm' : '+ Add laboratory report'}
        </button>
      )}
      {editing && (
        <QualityDialog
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

function QualityDialog({
  initial,
  editing,
  vi,
  onSave,
  onClose,
}: {
  initial: StorefrontQualityReport
  editing: boolean
  vi: boolean
  onSave: (row: StorefrontQualityReport) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [draft, setDraft] = useState(initial)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(null)
  const [today] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  })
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
    { key: 'name', label: vi ? 'Tên / mã phiếu kiểm nghiệm' : 'Report name / number', max: 200 },
    { key: 'laboratory', label: vi ? 'Đơn vị kiểm nghiệm' : 'Laboratory', max: 200 },
    {
      key: 'scope',
      label: vi ? 'Sản phẩm, lô hàng & chỉ tiêu kiểm nghiệm' : 'Product, lot & tested parameters',
      max: 500,
    },
  ] as const
  function fail(key: string, message: string) {
    setError({ key, message })
    document.getElementById(`${id}-${key}`)?.focus()
  }
  return createPortal(
    <div className="seller-onboarding">
      <dialog
        ref={dialog}
        className="seller-certificate-dialog sp-quality-dialog"
        aria-labelledby={`${id}-title`}
        aria-busy={busy}
        onCancel={(event) => {
          event.preventDefault()
          if (!busy) onClose()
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
                  ? 'Sửa kết quả kiểm nghiệm'
                  : 'Edit laboratory report'
                : vi
                  ? 'Thêm kết quả kiểm nghiệm'
                  : 'Add laboratory report'}
            </h2>
          </div>
        </header>
        <form
          onSubmit={async (event) => {
            event.preventDefault()
            event.stopPropagation()
            if (busy) return
            for (const field of fields)
              if (!draft[field.key].trim()) {
                fail(field.key, vi ? 'Vui lòng nhập thông tin này.' : 'Please complete this field.')
                return
              }
            if (!file && !draft.assetId && !draft.reportUrl.trim()) {
              fail(
                'file',
                vi
                  ? 'Vui lòng chọn tệp phiếu kiểm nghiệm hoặc nhập đường dẫn đến phiếu.'
                  : 'Choose a report file or enter a report link.',
              )
              return
            }
            if (draft.reportUrl.trim() && !publicWebUrl(draft.reportUrl.trim())) {
              fail(
                'reportUrl',
                vi
                  ? 'Vui lòng nhập liên kết http:// hoặc https://, không chứa thông tin đăng nhập.'
                  : 'Enter an http:// or https:// link without login credentials.',
              )
              return
            }
            const dateText = (document.getElementById(`${id}-testedOn`) as HTMLInputElement).value.trim()
            const testedOn = dateText ? parseCalendarDate(dateText, 'vi') : null
            if (dateText && (!testedOn || testedOn > today)) {
              fail(
                'testedOn',
                vi ? 'Nhập ngày hợp lệ và không vượt quá hôm nay.' : 'Enter a valid date that is not in the future.',
              )
              return
            }
            setBusy(true)
            try {
              const asset = file
                ? await productExperienceApi.upload(
                    file,
                    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf') ? 'document' : 'image',
                  )
                : null
              onSave({
                name: draft.name.trim(),
                laboratory: draft.laboratory.trim(),
                scope: draft.scope.trim(),
                reportUrl: draft.reportUrl.trim(),
                testedOn,
                assetId: asset?.id ?? draft.assetId ?? null,
                fileName: file?.name ?? draft.fileName ?? '',
              })
            } catch {
              fail(
                'file',
                vi
                  ? 'Chưa tải được tệp. Vui lòng thử lại và đảm bảo gian hàng đã được lưu.'
                  : 'Could not upload the file. Please retry and ensure the storefront has been saved.',
              )
            } finally {
              setBusy(false)
            }
          }}
        >
          <fieldset className="certificate-form-content" disabled={busy}>
            <div className="seller-form-grid">
              {fields.map((field) => (
                <div className="seller-field" data-field-size="text" key={field.key}>
                  <label htmlFor={`${id}-${field.key}`}>
                    {field.label}
                    <span className="form-required" aria-hidden="true">
                      *
                    </span>
                  </label>
                  {field.key === 'scope' ? (
                    <textarea
                      id={`${id}-${field.key}`}
                      rows={3}
                      required
                      maxLength={field.max}
                      value={draft.scope}
                      aria-invalid={error?.key === field.key}
                      aria-describedby={error?.key === field.key ? `${id}-error` : undefined}
                      onChange={(event) => {
                        setDraft({ ...draft, scope: event.target.value })
                        setError(null)
                      }}
                    />
                  ) : (
                    <input
                      id={`${id}-${field.key}`}
                      type="text"
                      required
                      maxLength={field.max}
                      value={draft[field.key]}
                      aria-invalid={error?.key === field.key}
                      aria-describedby={error?.key === field.key ? `${id}-error` : undefined}
                      onChange={(event) => {
                        setDraft({ ...draft, [field.key]: event.target.value })
                        setError(null)
                      }}
                    />
                  )}
                </div>
              ))}
              <div className="seller-field" data-field-size="short">
                <label htmlFor={`${id}-testedOn`}>{vi ? 'Ngày kiểm nghiệm' : 'Test date'}</label>
                <LocalizedDateInput
                  dayFirst
                  id={`${id}-testedOn`}
                  value={draft.testedOn ?? ''}
                  max={today}
                  invalid={error?.key === 'testedOn'}
                  describedBy={error?.key === 'testedOn' ? `${id}-error` : undefined}
                  onChange={(value) => {
                    setDraft({ ...draft, testedOn: value || null })
                    setError(null)
                  }}
                />
              </div>
              <div className="seller-field" data-field-size="standard">
                <label htmlFor={`${id}-file`}>{vi ? 'Tệp phiếu kiểm nghiệm' : 'Report file'}</label>
                <div className="sp-report-upload">
                  <input
                    ref={fileInput}
                    id={`${id}-file-input`}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    hidden
                    onChange={(event) => {
                      const selected = event.target.files?.[0]
                      event.target.value = ''
                      if (!selected) return
                      const pdf = selected.type === 'application/pdf' || selected.name.toLowerCase().endsWith('.pdf')
                      if (
                        (!pdf && !['image/jpeg', 'image/png', 'image/webp'].includes(selected.type)) ||
                        !selected.size ||
                        selected.size > (pdf ? 10 : 5) * 1024 * 1024
                      ) {
                        fail(
                          'file',
                          vi
                            ? 'Chọn PDF tối đa 10 MB hoặc ảnh JPG, PNG, WebP tối đa 5 MB.'
                            : 'Choose a PDF up to 10 MB or a JPG, PNG, WebP image up to 5 MB.',
                        )
                        return
                      }
                      setFile(selected)
                      setError(null)
                    }}
                  />
                  <button
                    id={`${id}-file`}
                    type="button"
                    className="catalog-secondary"
                    aria-invalid={error?.key === 'file'}
                    aria-describedby={`${id}-file-hint${error?.key === 'file' ? ` ${id}-error` : ''}`}
                    onClick={() => fileInput.current?.click()}
                  >
                    {file || draft.assetId
                      ? vi
                        ? 'Đổi tệp'
                        : 'Replace file'
                      : vi
                        ? 'Chọn tệp PDF / ảnh'
                        : 'Choose PDF / image'}
                  </button>
                  {(file || draft.assetId) && (
                    <>
                      <span className="sp-report-file-name">
                        {file?.name || draft.fileName || (vi ? 'Phiếu đã tải lên' : 'Uploaded report')}
                      </span>
                      <button
                        type="button"
                        className="sp-text-button"
                        onClick={() => {
                          setFile(null)
                          setDraft({ ...draft, assetId: null, fileName: '' })
                          setError(null)
                        }}
                      >
                        {vi ? 'Bỏ tệp' : 'Remove file'}
                      </button>
                    </>
                  )}
                  <small id={`${id}-file-hint`}>
                    {vi
                      ? 'PDF ≤ 10 MB · JPG, PNG, WebP ≤ 5 MB. Tệp sẽ hiển thị trên gian hàng khi bạn lưu gian hàng.'
                      : 'PDF ≤ 10 MB · JPG, PNG, WebP ≤ 5 MB. The file appears publicly after you save the storefront.'}
                  </small>
                </div>
              </div>
              <div className="seller-field" data-field-size="text">
                <label htmlFor={`${id}-reportUrl`}>{vi ? 'Hoặc đường dẫn đến phiếu' : 'Or link to the report'}</label>
                <input
                  id={`${id}-reportUrl`}
                  type="url"
                  maxLength={1000}
                  placeholder="https://…"
                  value={draft.reportUrl}
                  aria-invalid={error?.key === 'reportUrl'}
                  aria-describedby={`${id}-url-hint${error?.key === 'reportUrl' ? ` ${id}-error` : ''}`}
                  onChange={(event) => {
                    setDraft({ ...draft, reportUrl: event.target.value })
                    setError(null)
                  }}
                />
                <small id={`${id}-url-hint`} className="sp-report-link-hint">
                  {vi
                    ? 'Dùng khi phiếu đã có trên website. Không cần nhập nếu đã chọn tệp.'
                    : 'Use this if the report is already on a website. Leave blank when uploading a file.'}
                </small>
              </div>
            </div>
            {error && (
              <p id={`${id}-error`} className="seller-error" role="alert">
                {error.message}
              </p>
            )}
            <footer className="seller-actions">
              <button type="submit" className="seller-primary">
                {busy ? (vi ? 'Đang tải…' : 'Uploading…') : vi ? 'Lưu' : 'Save'}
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
