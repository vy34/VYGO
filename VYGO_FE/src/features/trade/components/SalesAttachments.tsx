import { useId, useRef } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'

export type PendingSalesFile = { id: string; file: File; shared: boolean }
export type SalesFile = { id: string; name: string; shared: boolean; size?: number }

export default function SalesAttachments({
  vi,
  files,
  pending,
  busy,
  uploading,
  canAdd,
  canDelete,
  shared,
  sharedDisabled,
  onSharedChange,
  onSelect,
  onRemovePending,
  onRemoveSaved,
  onDownload,
  required = false,
  evidenceError,
}: {
  vi: boolean
  files: SalesFile[]
  pending: PendingSalesFile[]
  busy: boolean
  uploading: string
  canAdd: boolean
  canDelete: boolean
  shared: boolean
  sharedDisabled: boolean
  onSharedChange: (shared: boolean) => void
  onSelect: (files: File[]) => void
  onRemovePending: (id: string) => void
  onRemoveSaved: (file: SalesFile) => void
  onDownload: (file: SalesFile) => void
  required?: boolean
  evidenceError?: string
}) {
  const picker = useRef<HTMLInputElement>(null)
  const evidenceErrorId = useId()
  const count = files.length + pending.length
  const size = (bytes?: number) =>
    bytes
      ? `${new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { maximumFractionDigits: 1 }).format(bytes / (bytes >= 1_000_000 ? 1_000_000 : 1000))} ${bytes >= 1_000_000 ? 'MB' : 'KB'}`
      : ''
  return (
    <div className="sales-tab-content rfq-attachments sales-attachments" data-sales-field="evidence">
      <header className="sales-attachments-heading">
        <h4>{vi ? 'Tệp đính kèm' : 'Attachments'}</h4>
        <span>
          {count} / 10 {vi ? 'tệp' : 'files'}
        </span>
      </header>
      {required && (
        <p className="sales-attachment-sharing">
          {vi
            ? 'Bắt buộc đính kèm minh chứng chuyển / nhận tiền trước khi gửi phiếu. Minh chứng được chia sẻ với đối tác để đối soát.'
            : 'Evidence of the transfer or receipt of funds is required before sending and shared with the counterparty for reconciliation.'}
        </p>
      )}
      <div className="rfq-attachment-toolbar">
        <span>{vi ? 'PDF, PNG, JPEG · Tối đa 5 MB/tệp · 10 tệp' : 'PDF, PNG, JPEG · Up to 5 MB/file · 10 files'}</span>
        {canAdd && (
          <>
            <input
              ref={picker}
              hidden
              type="file"
              multiple
              accept="application/pdf,image/png,image/jpeg"
              aria-label={vi ? 'Chọn tệp đính kèm' : 'Choose sales attachments'}
              disabled={busy || files.length + pending.length >= 10}
              onChange={(event) => {
                onSelect(Array.from(event.target.files || []))
                event.target.value = ''
              }}
            />
            <button
              type="button"
              data-add-sales-file
              aria-describedby={evidenceError ? evidenceErrorId : undefined}
              disabled={busy || files.length + pending.length >= 10}
              onClick={() => picker.current?.click()}
            >
              <OverviewIcon name="plus" size={15} />
              {vi ? 'Thêm tệp' : 'Add files'}
            </button>
          </>
        )}
      </div>
      {evidenceError && (
        <p id={evidenceErrorId} className="field-error" role="alert" tabIndex={-1}>
          {evidenceError}
        </p>
      )}
      {canAdd && !required && (
        <label className="sales-check sales-attachment-sharing">
          <input
            type="checkbox"
            checked={shared}
            disabled={busy || sharedDisabled}
            onChange={(event) => onSharedChange(event.target.checked)}
          />
          {vi
            ? 'Chia sẻ với đối tác khi chứng từ được công bố'
            : 'Share with the counterparty when the document is visible'}
        </label>
      )}
      {count > 0 ? (
        <div className="rfq-attachment-list sales-attachment-list">
          <table>
            <thead>
              <tr>
                <th>{vi ? 'Tên tệp' : 'File name'}</th>
                <th>{vi ? 'Dung lượng' : 'Size'}</th>
                <th>{vi ? 'Trạng thái' : 'Status'}</th>
                <th>
                  <span className="rfq-visually-hidden">{vi ? 'Xóa tệp' : 'Delete file'}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {files.map((file) => (
                <tr key={file.id}>
                  <td>
                    <div className="rfq-attachment-name">
                      <OverviewIcon name="document" size={16} />
                      <button type="button" disabled={busy} onClick={() => onDownload(file)}>
                        {file.name}
                      </button>
                    </div>
                  </td>
                  <td>{size(file.size)}</td>
                  <td>{file.shared ? (vi ? 'Chia sẻ đối tác' : 'Shared') : vi ? 'Nội bộ' : 'Internal'}</td>
                  <td>
                    {canDelete && (
                      <button
                        type="button"
                        className="rfq-attachment-remove"
                        disabled={busy}
                        aria-label={`${vi ? 'Xóa tệp' : 'Delete file'} ${file.name}`}
                        onClick={() => onRemoveSaved(file)}
                      >
                        <OverviewIcon name="trash" size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {pending.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <div className="rfq-attachment-name">
                      <OverviewIcon name="document" size={16} />
                      <span>{entry.file.name}</span>
                    </div>
                  </td>
                  <td>{size(entry.file.size)}</td>
                  <td>
                    {entry.id === uploading ? (vi ? 'Đang tải…' : 'Uploading…') : vi ? 'Chờ lưu' : 'Pending save'} ·{' '}
                    {entry.shared ? (vi ? 'Chia sẻ' : 'Shared') : vi ? 'Nội bộ' : 'Internal'}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="rfq-attachment-remove"
                      disabled={busy}
                      aria-label={`${vi ? 'Bỏ tệp' : 'Remove file'} ${entry.file.name}`}
                      onClick={() => onRemovePending(entry.id)}
                    >
                      <OverviewIcon name="trash" size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="sales-attachments-empty" role="status">
          <OverviewIcon name="document" size={28} />
          <strong>{vi ? 'Chưa có tệp đính kèm' : 'No attachments yet'}</strong>
          <p>
            {canAdd
              ? vi
                ? 'Chọn “Thêm tệp” để đính kèm tài liệu hoặc minh chứng.'
                : 'Choose “Add files” to attach documents or evidence.'
              : vi
                ? 'Các tài liệu đính kèm chứng từ sẽ hiển thị tại đây.'
                : 'Documents attached to this record will appear here.'}
          </p>
        </div>
      )}
      {pending.length > 0 && (
        <p className="rfq-attachment-note">
          {required
            ? vi
              ? 'Tệp đã chọn sẽ được tải lên khi gửi minh chứng thanh toán.'
              : 'Selected files will be uploaded when you submit payment proof.'
            : vi
              ? 'Tệp đã chọn sẽ được tải lên khi gửi phiếu.'
              : 'Selected files will be uploaded when you send the document.'}
        </p>
      )}
    </div>
  )
}
