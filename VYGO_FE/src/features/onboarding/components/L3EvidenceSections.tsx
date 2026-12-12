import type { ChangeEvent } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { L3Detail, L3Draft, L3Evidence } from '../api/l3Api'
import { l3ScanText } from '../model/l3Workspace'
import L3DraftField from './L3DraftField'
import L3EvidenceSelect from './L3EvidenceSelect'

type Props = {
  detail: L3Detail
  draft: L3Draft
  onChange: (draft: L3Draft) => void
  busy: boolean
  canEdit: boolean
  canRescan: boolean
  vi: boolean
  onUpload: (event: ChangeEvent<HTMLInputElement>, kind: string) => void
  onView: (file: L3Evidence) => void
  onRescan: (file: L3Evidence) => void
}

type EvidenceRow = {
  kind: string
  label: string
  field: 'agreementId' | 'deliveryProofId' | 'billOfLadingId' | 'certificateOfOriginId'
}

const evidenceRows = (domestic: boolean, vi: boolean): EvidenceRow[] =>
  domestic
    ? [
        {
          kind: 'Agreement',
          label: vi ? 'Hợp đồng / đơn mua hàng *' : 'Agreement / purchase order *',
          field: 'agreementId',
        },
        {
          kind: 'DeliveryProof',
          label: vi ? 'Bằng chứng giao nhận *' : 'Delivery evidence *',
          field: 'deliveryProofId',
        },
      ]
    : [
        { kind: 'BillOfLading', label: 'Bill of Lading *', field: 'billOfLadingId' },
        { kind: 'CertificateOfOrigin', label: 'C/O *', field: 'certificateOfOriginId' },
      ]

/** Sections 03–04 of the seller's L3 application: partner reference, trade documents, consent and uploaded files. */
export default function L3EvidenceSections({
  detail,
  draft,
  onChange,
  busy,
  canEdit,
  canRescan,
  vi,
  onUpload,
  onView,
  onRescan,
}: Props) {
  const fieldDisabled = busy || !canEdit
  const textField = (name: keyof L3Draft, label: string, size = 'text', type = 'text', maxLength = 200) => (
    <L3DraftField
      draft={draft}
      onChange={onChange}
      disabled={fieldDisabled}
      name={name}
      label={label}
      size={size}
      type={type}
      maxLength={maxLength}
    />
  )
  return (
    <>
      <fieldset
        className="verification-detail-section l3-document-section"
        disabled={busy}
        aria-labelledby="l3-section-03"
      >
        <h4 id="l3-section-03" className="verification-section-title">
          <span className="verification-section-number" aria-hidden="true">
            03
          </span>
          {vi ? 'Đối tác tham chiếu' : 'Partner reference'}
          <OverviewIcon name="briefcase" size={20} />
        </h4>
        {textField('partnerCompany', vi ? 'Tên pháp nhân đối tác *' : 'Partner legal name *')}
        {textField('partnerWebsite', vi ? 'Website đối tác' : 'Partner website', 'text', 'url', 500)}
        {textField('contactName', vi ? 'Người liên hệ đối tác *' : 'Partner contact name *')}
        {textField('contactRole', vi ? 'Chức vụ / vai trò *' : 'Position / role *')}
        {textField('contactEmail', vi ? 'Email công việc *' : 'Business email *', 'standard', 'email', 254)}
      </fieldset>
      <fieldset
        className="verification-detail-section l3-document-section"
        disabled={busy}
        aria-labelledby="l3-section-04"
      >
        <h4 id="l3-section-04" className="verification-section-title">
          <span className="verification-section-number" aria-hidden="true">
            04
          </span>
          {vi ? 'Chứng từ & tài liệu' : 'Evidence & documents'}
          <OverviewIcon name="document" size={20} />
        </h4>
        {evidenceRows(draft.tradeType === 'Domestic', vi).map((row) => (
          <div key={row.kind} className="verification-attachment-row">
            <span>{row.label}</span>
            <div>
              <L3EvidenceSelect
                name={row.field}
                kind={row.kind}
                value={draft[row.field]}
                evidence={detail.evidence}
                onChange={(id) => onChange({ ...draft, [row.field]: id })}
                editable={canEdit}
                busy={busy}
                vi={vi}
                onUpload={onUpload}
              />
            </div>
          </div>
        ))}
        <p>
          {vi
            ? 'Cung cấp hai bằng chứng khác nội dung. Có thể che giá; giữ đủ chủ thể, số/ngày và thông tin giao dịch để đối chiếu. Đơn VYGO không tự động được cấp L3.'
            : 'Provide two distinct documents. Prices may be redacted; retain the entity, document number/date and trade details. VYGO orders do not automatically receive L3.'}
        </p>
        <label className="l3-check">
          <input
            name="consent"
            type="checkbox"
            checked={draft.consent}
            disabled={!canEdit}
            onChange={(e) => onChange({ ...draft, consent: e.target.checked })}
          />
          {vi
            ? 'Tôi có quyền cung cấp các bằng chứng và thông tin liên hệ này để VYGO thẩm định. *'
            : 'I am authorized to provide this evidence and contact information for VYGO’s review. *'}
        </label>
      </fieldset>
      <ul className="l3-files">
        {detail.evidence.map((file) => (
          <li key={file.id}>
            <span>
              {file.name} · {l3ScanText(file.scanState, vi)}
            </span>
            <button
              type="button"
              disabled={busy || !['Clean', 'Skipped'].includes(file.scanState)}
              onClick={() => onView(file)}
            >
              {vi ? 'Xem tệp' : 'View file'}
            </button>
            {file.scanState === 'Pending' && canRescan && (
              <button disabled={busy} onClick={() => onRescan(file)}>
                {vi ? 'Quét lại' : 'Retry scan'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
