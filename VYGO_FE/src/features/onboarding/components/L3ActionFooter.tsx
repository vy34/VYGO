import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { L3Detail } from '../api/l3Api'
import { l3ActionLabels, l3ConfirmationLabels } from '../model/l3Workspace'

type Props = {
  detail: L3Detail | null
  vi: boolean
  admin: boolean
  busy: boolean
  unsaved: boolean
  approvalPreview: boolean
  canPreviewApproval: boolean
  mfaRecent: boolean
  policyApproved: boolean
  onAction: (action: string) => void
  onEndPreview: () => void
}

/** Footer with the actions allowed on the open L3 application (or the button that ends an approval simulation). */
export default function L3ActionFooter({
  detail,
  vi,
  admin,
  busy,
  unsaved,
  approvalPreview,
  canPreviewApproval,
  mfaRecent,
  policyApproved,
  onAction,
  onEndPreview,
}: Props) {
  if (approvalPreview)
    return (
      <footer className="l3-detail-footer">
        <div className="l3-actions l3-detail-actions">
          <button type="button" onClick={onEndPreview}>
            {vi ? 'Kết thúc mô phỏng' : 'End simulation'}
          </button>
        </div>
      </footer>
    )
  if (!detail || !(unsaved || canPreviewApproval || detail.allowedActions.some((action) => action !== 'Claim')))
    return null
  const labels = l3ActionLabels(vi)
  return (
    <footer className="l3-detail-footer">
      {unsaved && (
        <p className="l3-unsaved-note" role="status">
          <OverviewIcon name="info" size={15} />
          {vi ? 'Có nội dung chưa lưu.' : 'There are unsaved entries.'}
        </p>
      )}
      <div className="l3-actions l3-detail-actions">
        {canPreviewApproval && (
          <button
            type="button"
            data-action="PreviewApproval"
            disabled={busy || !mfaRecent}
            onClick={() => onAction('PreviewApproval')}
          >
            {l3ConfirmationLabels(vi).PreviewApproval}
          </button>
        )}
        {detail.allowedActions
          .filter((action) => action !== 'Claim')
          .map((action) => (
            <button
              type="button"
              key={action}
              data-action={action}
              disabled={busy || (admin && !mfaRecent) || (action === 'Submit' && !policyApproved)}
              onClick={() => onAction(action)}
            >
              {action === 'Save' && <OverviewIcon name="edit" size={15} />}
              {action === 'Submit' && <OverviewIcon name="send" size={15} />}
              {labels[action] ?? action}
            </button>
          ))}
      </div>
    </footer>
  )
}
