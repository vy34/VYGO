import type { ChangeEvent, ReactNode } from 'react'
import L3ReviewPanel from './L3ReviewPanel'
import L3EvidenceSelect from './L3EvidenceSelect'
import { reviewFindings } from '../model/l3Review'
import type { firstReviewIssue } from '../model/l3Review'
import type { L3Detail, L3Evidence, L3Review } from '../api/l3Api'

type Props = {
  detail: L3Detail
  review: L3Review
  setReview: (review: L3Review) => void
  allow: (action: string) => boolean
  busy: boolean
  vi: boolean
  actionControls: ReactNode
  decisionFields: ReactNode
  approvalPreview: boolean
  reviewIssue: ReturnType<typeof firstReviewIssue>
  reviewIssueField: string | null
  onView: (file: L3Evidence) => void
  onUpload: (event: ChangeEvent<HTMLInputElement>, kind: string) => void
}

/**
 * Admin review of an L3 application. Findings are regenerated from the checklist until the reviewer edits them.
 */
export default function L3AdminReview({
  detail,
  review,
  setReview,
  allow,
  busy,
  vi,
  actionControls,
  decisionFields,
  approvalPreview,
  reviewIssue,
  reviewIssueField,
  onView,
  onUpload,
}: Props) {
  return (
    <L3ReviewPanel
      detail={detail}
      review={review}
      vi={vi}
      editable={allow('Review')}
      busy={busy}
      actions={actionControls}
      decisionFields={!approvalPreview && decisionFields}
      approvalPreview={approvalPreview}
      ready={!reviewIssue}
      issue={reviewIssue?.field === reviewIssueField ? reviewIssue : undefined}
      onView={onView}
      onChange={(value) => {
        const autoFindings = !review.findings || review.findings === reviewFindings(review)
        setReview({
          ...value,
          findings: autoFindings && value.findings === review.findings ? reviewFindings(value) : value.findings,
        })
      }}
      evidenceControl={(preview) => (
        <L3EvidenceSelect
          kind="ReferenceCheck"
          value={review.evidenceId}
          evidence={detail.evidence}
          onChange={(id) => setReview({ ...review, evidenceId: id })}
          editable={allow('Review')}
          busy={busy}
          vi={vi}
          onUpload={onUpload}
          preview={preview}
        />
      )}
    />
  )
}
