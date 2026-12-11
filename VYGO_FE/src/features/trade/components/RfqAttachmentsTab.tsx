import { useRef } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { Rfq } from '../api/tradeApi'
import { MAX_ATTACHMENTS } from '../model/attachmentRules'

export type PendingRfqFile = { key: string; file: File }

type Props = {
  saved: Rfq | undefined
  pendingFiles: PendingRfqFile[]
  busy: boolean
  readOnly: boolean
  amend: boolean
  vi: boolean
  onSelect: (files: File[]) => void
  onDownload: (file: { id: string; name: string }) => void
  onRemovePending: (key: string) => void
}

/** RFQ attachments: saved files (downloadable) and files queued for upload with the request. */
export default function RfqAttachmentsTab({
  saved,
  pendingFiles,
  busy,
  readOnly,
  amend,
  vi,
  onSelect,
  onDownload,
  onRemovePending,
}: Props) {
  const attachmentInput = useRef<HTMLInputElement>(null)
  const full = (saved?.files?.length || 0) + pendingFiles.length >= MAX_ATTACHMENTS
  return (
    <div className="sales-tab-content rfq-attachments">
      <div className="rfq-attachment-toolbar">
        <span>{vi ? 'PDF, PNG, JPEG · Tối đa 5 MB/tệp · 10 tệp' : 'PDF, PNG, JPEG · Up to 5 MB/file · 10 files'}</span>
        {!readOnly && !amend && (!saved || saved.status === 'Draft') && (
          <>
            <input
              ref={attachmentInput}
              hidden
              aria-label={vi ? 'Chọn tệp đính kèm' : 'Choose attachments'}
              type="file"
              multiple
              accept="application/pdf,image/png,image/jpeg"
              disabled={busy || full}
              onChange={(event) => {
                onSelect(Array.from(event.target.files || []))
                event.target.value = ''
              }}
            />
            <button type="button" disabled={busy || full} onClick={() => attachmentInput.current?.click()}>
              <OverviewIcon name="plus" size={15} />
              {vi ? 'Thêm tệp' : 'Add files'}
            </button>
          </>
        )}
      </div>
      <div className="rfq-attachment-list">
        <table>
          <caption className="rfq-visually-hidden">{vi ? 'Tệp đính kèm' : 'Attachments'}</caption>
          <colgroup>
            <col />
            <col className="rfq-attachment-size-column" />
            <col className="rfq-attachment-action-column" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{vi ? 'Tên tệp' : 'File name'}</th>
              <th scope="col">{vi ? 'Dung lượng' : 'Size'}</th>
              <th scope="col">
                <span className="rfq-visually-hidden">{vi ? 'Thao tác' : 'Actions'}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {saved?.files?.map((file) => (
              <tr key={file.id}>
                <td>
                  <div className="rfq-attachment-name">
                    <OverviewIcon name="document" size={16} />
                    <button type="button" title={file.name} onClick={() => onDownload(file)}>
                      {file.name}
                    </button>
                  </div>
                </td>
                <td>—</td>
                <td />
              </tr>
            ))}
            {pendingFiles.map((attachment) => (
              <tr key={attachment.key}>
                <td>
                  <div className="rfq-attachment-name">
                    <OverviewIcon name="document" size={16} />
                    <span title={attachment.file.name}>{attachment.file.name}</span>
                  </div>
                </td>
                <td>{(attachment.file.size / 1_000_000).toFixed(2)} MB</td>
                <td>
                  <button
                    className="rfq-attachment-remove"
                    type="button"
                    disabled={busy}
                    aria-label={`${vi ? 'Bỏ tệp' : 'Remove file'} ${attachment.file.name}`}
                    onClick={() => onRemovePending(attachment.key)}
                  >
                    <OverviewIcon name="trash" size={15} />
                  </button>
                </td>
              </tr>
            ))}
            {!saved?.files?.length && !pendingFiles.length && (
              <tr>
                <td className="rfq-attachment-empty" colSpan={3}>
                  {vi ? 'Chưa có tệp đính kèm' : 'No attachments yet'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pendingFiles.length > 0 && (
        <p className="rfq-attachment-note" role="status">
          {busy
            ? vi
              ? 'Đang tải tệp…'
              : 'Uploading files…'
            : vi
              ? 'Tệp sẽ được tải lên và gửi cùng yêu cầu.'
              : 'Files will upload and be shared with the supplier when you send the request.'}
        </p>
      )}
      {!readOnly && amend && (
        <p>
          {vi
            ? 'Tệp đã gửi được giữ nguyên trong bản điều chỉnh.'
            : 'Published attachments are retained in the amendment.'}
        </p>
      )}
    </div>
  )
}
