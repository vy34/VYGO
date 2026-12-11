import ConfirmDialog from '../../../shared/components/dialogs/ConfirmDialog'
import { l3ConfirmationLabels } from '../model/l3Workspace'

type Props = {
  action: string
  companyName: string | undefined
  vi: boolean
  onCancel: () => void
  onConfirm: () => void
}

/** Confirmation before an L3 decision or the local approval preview. */
export default function L3ActionConfirm({ action, companyName, vi, onCancel, onConfirm }: Props) {
  const confirmationLabels = l3ConfirmationLabels(vi)
  const pendingAction = { action }
  return (
    <ConfirmDialog
      title={confirmationLabels[pendingAction.action]}
      message={
        pendingAction.action === 'PreviewApproval'
          ? vi
            ? 'Xác nhận thử thao tác phê duyệt L3 trên giao diện. Kết quả thử chỉ hiển thị trong phiên này.'
            : 'Confirm the L3 approval test. The test result is shown only in this session.'
          : vi
            ? `Bạn có chắc muốn thực hiện thao tác này trên hồ sơ của ${companyName ?? ''}?`
            : `Confirm “${confirmationLabels[pendingAction.action]}” for ${companyName ?? 'this application'}?`
      }
      confirmLabel={confirmationLabels[pendingAction.action]}
      cancelLabel={vi ? 'Quay lại' : 'Back'}
      onCancel={onCancel}
      onConfirm={() => {
        onConfirm()
      }}
    />
  )
}
