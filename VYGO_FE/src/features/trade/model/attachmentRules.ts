/** Shared limits for files attached to RFQs and sales documents. */
export const MAX_ATTACHMENTS = 10
const MAX_ATTACHMENT_BYTES = 5_000_000
const MIN_ATTACHMENT_BYTES = 4
const MAX_ATTACHMENT_NAME = 200
const allowedAttachmentTypes = ['application/pdf', 'image/png', 'image/jpeg']

export const isInvalidAttachment = (file: File) =>
  !allowedAttachmentTypes.includes(file.type) ||
  file.size <= MIN_ATTACHMENT_BYTES ||
  file.size > MAX_ATTACHMENT_BYTES ||
  file.name.length > MAX_ATTACHMENT_NAME

/** Returns a user-facing error when the selection would break attachment limits, otherwise an empty string. */
export function attachmentSelectionError(files: File[], existingCount: number, vi: boolean) {
  if (existingCount + files.length > MAX_ATTACHMENTS)
    return vi ? 'Tối đa 10 tệp đính kèm.' : 'A maximum of 10 attachments is allowed.'
  if (files.some(isInvalidAttachment))
    return vi
      ? 'Chọn tệp PDF, PNG hoặc JPEG hợp lệ, tối đa 5 MB/tệp, tên tối đa 200 ký tự.'
      : 'Choose valid PDF, PNG or JPEG files up to 5 MB each, with names up to 200 characters.'
  return ''
}
