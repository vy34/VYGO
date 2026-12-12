import type { L3Detail, L3Draft, L3OrderPage, L3Review, L3Row } from '../api/l3Api'

/** Review form before anything is entered. */
export const emptyL3Review: L3Review = {
  verifiedCategory: '',
  verifiedCountry: '',
  verifiedScope: '',
  independentSource: '',
  contactChannel: '',
  confirmedBy: '',
  method: '',
  findings: '',
  checkedOn: null,
  evidenceId: null,
  identityChecked: false,
  tradeChecked: false,
  scopeChecked: false,
}

/** Draft from the API with defaults for fields older applications may not have. */
export const normalizedL3Draft = (value: L3Detail): L3Draft => ({
  ...value.draft,
  country: value.state === 'Draft' && value.draft.tradeType === 'Domestic' ? 'VN' : value.draft.country,
  category: value.draft.category ?? '',
  tradeType: value.draft.tradeType ?? 'Export',
  source: value.draft.source ?? 'External',
  orderId: value.draft.orderId ?? null,
  agreementId: value.draft.agreementId ?? null,
  deliveryProofId: value.draft.deliveryProofId ?? null,
})

/** Next page of eligible orders appended to the loaded ones, de-duplicated by id. */
export const mergeL3OrderPages = (current: L3OrderPage | null, result: L3OrderPage): L3OrderPage =>
  result.page === 1 || !current
    ? result
    : {
        ...result,
        items: [...new Map([...current.items, ...result.items].map((order) => [order.id, order])).values()],
      }

type PayloadInput = {
  action: string
  row: L3Row | undefined
  current: L3Detail | null
  draft: L3Draft | null
  review: L3Review
  reason: string
  until: string
  vi: boolean
}

/**
 * Request body for an L3 action. Property order is part of the idempotency fingerprint; keep it stable.
 */
export function l3ActionPayload({ action, row, current, draft, review, reason, until, vi }: PayloadInput) {
  return {
    expectedVersion: row?.version ?? (action === 'Create' ? '' : (current?.version ?? '')),
    draft: action === 'Save' ? draft : undefined,
    review:
      ['SaveReview', 'Review', 'RequestChanges', 'Reject'].includes(action) && current?.state === 'UnderReview'
        ? review
        : undefined,
    reason: ['Approve', 'Reject', 'Revoke', 'RequestChanges'].includes(action)
      ? reason ||
        (action === 'Approve'
          ? vi
            ? 'Phê duyệt theo kết quả đối chiếu giao dịch và bằng chứng xác nhận đã lưu.'
            : 'Approved based on the recorded trade assessment and confirmation evidence.'
          : (review.discrepancyNotes ?? ''))
      : '',
    validUntil: action === 'Approve' ? until || null : null,
  }
}
