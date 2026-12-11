import SubmissionCertificates from './SubmissionCertificates'
import type { Locale } from '../../../shared/i18n/messages'
import type { VerificationCase } from '../api/onboardingApi'
import type { IntegratedL3Workspace } from './L3Workspace'
import { l3States } from '../api/l3Api'

type Props = {
  visible: VerificationCase[]
  visibleL3: IntegratedL3Workspace['items']
  current: VerificationCase | undefined
  showL3: boolean
  l3: IntegratedL3Workspace | undefined
  admin: boolean
  vi: boolean
  locale: Locale
  label: (status: string) => string
  onSelect: (id: string) => void
  onSelectL3: (id: string) => void
}

/** Sidebar listing base submissions followed by L3 applications. */
export default function VerificationCaseList({
  visible,
  visibleL3,
  current,
  showL3,
  l3,
  admin,
  vi,
  locale,
  label,
  onSelect,
  onSelectL3,
}: Props) {
  return (
    <aside className="verification-sidebar">
      <div className="verification-list" aria-label={vi ? 'Danh sách hồ sơ' : 'Submissions'}>
        {visible.map((c) => (
          <button
            key={c.id}
            type="button"
            className={!showL3 && c.id === current?.id ? 'is-selected' : ''}
            aria-pressed={!showL3 && c.id === current?.id}
            onClick={() => {
              onSelect(c.id)
            }}
          >
            <span className="verification-entry-date">
              <time dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleDateString(locale)}</time>
            </span>
            {admin && <strong>{c.companyName}</strong>}
            {c.requestedLevel >= 2 ? (
              <SubmissionCertificates submission={c} vi={vi} />
            ) : (
              !admin && <strong>{vi ? 'Xác minh pháp lý' : 'Legal verification'}</strong>
            )}
            <span className="verification-list-level">
              <span className="verification-entry-level">L{c.requestedLevel}</span>
              <span className={`verification-status is-${c.status.toLowerCase()}`}>{label(c.status)}</span>
            </span>
          </button>
        ))}
        {visibleL3.map((row) => (
          <button
            key={`l3-${row.id}`}
            type="button"
            disabled={l3?.busy}
            className={showL3 && l3?.selectedId === row.id ? 'is-selected' : ''}
            aria-pressed={showL3 && l3?.selectedId === row.id}
            onClick={() => {
              onSelectL3(row.id)
            }}
          >
            <span className="verification-entry-date">
              <time dateTime={row.updatedAt}>
                {new Date(row.updatedAt).toLocaleDateString(locale, { timeZone: 'UTC' })}
              </time>
            </span>
            <strong>{vi ? 'Xác minh giao dịch' : 'Trade verification'}</strong>
            <span className="verification-list-level">
              <span className="verification-entry-level">L3</span>
              <span className={`verification-status is-${row.state.toLowerCase()}`}>
                {l3States[row.state]?.[vi ? 0 : 1] ?? row.state}
              </span>
            </span>
          </button>
        ))}
      </div>
      {l3?.pagination}
    </aside>
  )
}
