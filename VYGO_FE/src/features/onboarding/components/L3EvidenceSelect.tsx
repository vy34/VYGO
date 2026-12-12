import type { ChangeEvent, ReactNode } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { L3Evidence } from '../api/l3Api'
import { l3ScanText } from '../model/l3Workspace'

type Props = {
  kind: string
  name?: string
  value: string | null
  evidence: L3Evidence[]
  onChange: (id: string | null) => void
  editable: boolean
  busy: boolean
  vi: boolean
  onUpload: (event: ChangeEvent<HTMLInputElement>, kind: string) => void
  /** Optional preview rendered next to the select (used by the admin review panel). */
  preview?: ReactNode
}

/** Chooses one uploaded evidence file of a kind, with an inline upload button when editable. */
export default function L3EvidenceSelect({
  kind,
  name,
  value,
  evidence,
  onChange,
  editable,
  busy,
  vi,
  onUpload,
  preview,
}: Props) {
  const select = (
    <select
      name={name}
      aria-label={kind === 'ReferenceCheck' ? (vi ? 'Bằng chứng xác nhận' : 'Confirmation evidence') : kind}
      data-field-size="standard"
      value={value ?? ''}
      disabled={busy || !editable}
      onChange={(e) => onChange(e.target.value || null)}
    >
      <option value="">{vi ? 'Chọn bằng chứng' : 'Select evidence'}</option>
      {evidence
        .filter((f) => f.kind === kind)
        .map((f) => (
          <option key={f.id} value={f.id}>
            {f.name} · {l3ScanText(f.scanState, vi)}
          </option>
        ))}
    </select>
  )
  return (
    <div className="l3-evidence-field">
      <div className="l3-evidence-select">
        {preview ? (
          <div className="l3-review-evidence-choice">
            {select}
            {preview}
          </div>
        ) : (
          select
        )}
        {editable && (
          <label className="l3-upload">
            <OverviewIcon name="up" size={16} />
            <span>{vi ? 'Tải tệp mới' : 'Upload file'}</span>
            <input
              type="file"
              aria-label={`${vi ? 'Tải tệp mới' : 'Upload file'}: ${kind}`}
              accept="application/pdf,image/png,image/jpeg"
              disabled={busy}
              onChange={(e) => onUpload(e, kind)}
            />
          </label>
        )}
      </div>
      {editable && <small className="l3-upload-hint">PDF / PNG / JPEG · {vi ? 'Tối đa 15 MB' : 'Up to 15 MB'}</small>}
    </div>
  )
}
