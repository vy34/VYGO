import type { L3Detail, L3Review } from '../api/l3Api'
import { countries } from '../../../shared/data/countries'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'

export function suggestedReview(detail: L3Detail, vi = true): L3Review {
  const draft = detail.draft
  const locale = vi ? 'vi' : 'en'
  const country = countries.find((item) => item.code === draft.country)?.[locale] ?? draft.country
  const category =
    onboardingMessages[locale].choices.category.find(([code]) => code === draft.category)?.[1] ?? draft.category
  const date = draft.tradeDate ? (vi ? draft.tradeDate.split('-').reverse().join('/') : draft.tradeDate) : ''
  const referenceFiles = detail.evidence.filter(
    (file) => file.kind === 'ReferenceCheck' && ['Clean', 'Skipped'].includes(file.scanState),
  )
  const review: L3Review = {
    verifiedCategory: draft.category,
    verifiedCountry: draft.country,
    verifiedScope: (vi
      ? `Đã đối chiếu chứng từ và xác nhận với đối tác về giao dịch ${draft.tradeReference} (${category}) giữa ${detail.legalIdentity?.companyName ?? detail.companyName} và ${draft.partnerCompany}, tại ${country}${date ? `, ngày ${date}` : ''}.`
      : `Documents and partner confirmation checked for transaction ${draft.tradeReference} (${category}) between ${detail.legalIdentity?.companyName ?? detail.companyName} and ${draft.partnerCompany}, in ${country}${date ? `, dated ${date}` : ''}.`
    ).slice(0, 1000),
    independentSource: '',
    contactChannel: draft.contactEmail,
    confirmedBy: [draft.contactName, draft.contactRole].filter(Boolean).join(' · '),
    method: 'Email',
    findings: '',
    checkedOn: new Date().toISOString().slice(0, 10),
    evidenceId: referenceFiles.length === 1 ? referenceFiles[0].id : null,
    identityChecked: false,
    tradeChecked: false,
    scopeChecked: false,
    identityResult: '',
    tradeResult: '',
    scopeResult: '',
    discrepancyNotes: '',
    ...detail.review,
  }
  if (review.checkedOn && review.findings === reviewFindings(review, review.checkedOn)) {
    review.findings = reviewFindings(review)
  }
  return review
}

export function firstReviewIssue(review: L3Review, detail: L3Detail, vi: boolean) {
  const today = new Date().toISOString().slice(0, 10)
  const earliest = new Date(`${today}T00:00:00Z`)
  const referenceAgeDays = detail.policy?.referenceAgeDays ?? 90
  earliest.setUTCDate(earliest.getUTCDate() - referenceAgeDays)
  const matches = (checked: boolean, result?: string) => checked && (!result || result === 'Matched')
  const checks = [
    {
      field: 'identityResult',
      valid: matches(review.identityChecked, review.identityResult),
      message: vi
        ? 'Đối chiếu chủ thể và đối tác. Kết quả cần là Khớp để chuyển phê duyệt.'
        : 'Check the entities and partner. The result must be Matched to request approval.',
    },
    {
      field: 'tradeResult',
      valid: matches(review.tradeChecked, review.tradeResult),
      message: vi
        ? 'Đối chiếu chứng từ giao dịch. Kết quả cần là Khớp để chuyển phê duyệt.'
        : 'Check the trade documents. The result must be Matched to request approval.',
    },
    {
      field: 'scopeResult',
      valid: matches(review.scopeChecked, review.scopeResult),
      message: vi
        ? 'Đối chiếu mặt hàng và nơi giao dịch. Kết quả cần là Khớp để chuyển phê duyệt.'
        : 'Check the products and destination. The result must be Matched to request approval.',
    },
    {
      field: 'confirmedBy',
      valid: review.confirmedBy.trim().length >= 3,
      message: vi
        ? 'Nhập tên người xác nhận hoặc vai trò, tối thiểu 3 ký tự.'
        : 'Enter the confirming person or role, at least 3 characters.',
    },
    {
      field: 'method',
      valid: review.method.trim().length >= 3 && review.method !== 'Other',
      message: vi
        ? 'Chọn cách liên hệ. Nếu chọn Khác, nhập phương thức cụ thể (tối thiểu 3 ký tự).'
        : 'Select a contact method. If you choose Other, specify the method (at least 3 characters).',
    },
    {
      field: 'contactChannel',
      valid: review.contactChannel.trim().length >= 5,
      message: vi
        ? 'Nhập email hoặc số đã liên hệ, tối thiểu 5 ký tự.'
        : 'Enter the contacted email or number, at least 5 characters.',
    },
    {
      field: 'checkedOn',
      valid: !!review.checkedOn && review.checkedOn <= today && review.checkedOn >= earliest.toISOString().slice(0, 10),
      message: vi
        ? `Nhập ngày liên hệ trong ${referenceAgeDays} ngày qua, tính đến hôm nay.`
        : `Enter a contact date within the last ${referenceAgeDays} days, through today.`,
    },
    {
      field: 'independentSource',
      valid: review.independentSource.trim().length >= 10,
      message: vi
        ? 'Nhập nguồn liên hệ độc lập, chẳng hạn website chính thức hoặc danh bạ đã kiểm tra (tối thiểu 10 ký tự).'
        : 'Enter an independent source, such as the official website or a directory you checked (at least 10 characters).',
    },
    {
      field: 'evidenceId',
      valid: detail.evidence.some(
        (file) =>
          file.id === review.evidenceId &&
          file.kind === 'ReferenceCheck' &&
          ['Clean', 'Skipped'].includes(file.scanState),
      ),
      message: vi
        ? 'Tải lên hoặc chọn một tệp bằng chứng xác nhận có thể mở được.'
        : 'Upload or select a confirmation evidence file that can be opened.',
    },
    {
      field: 'findings',
      valid: review.findings.trim().length >= 20,
      message: vi
        ? 'Nhập kết quả xác nhận, tối thiểu 20 ký tự.'
        : 'Enter the confirmation findings, at least 20 characters.',
    },
    {
      field: 'verifiedScope',
      valid: review.verifiedScope.trim().length >= 10,
      message: vi
        ? 'Phạm vi công khai chưa đủ thông tin. Kiểm tra lại thông tin giao dịch trong hồ sơ.'
        : 'The public scope is incomplete. Check the transaction details in the application.',
    },
  ]
  return checks.find((check) => !check.valid)
}

export function reviewFindings(review: L3Review, date = formatCalendarDate(review.checkedOn ?? '', 'vi')) {
  if (!review.identityChecked || !review.tradeChecked || !review.scopeChecked) return ''
  return `Đã đối chiếu chủ thể, chứng từ và phạm vi của giao dịch. Xác nhận với ${review.confirmedBy} qua ${review.method} (${review.contactChannel})${date ? ` ngày ${date}` : ''}. Bằng chứng xác nhận được đính kèm.`
}
