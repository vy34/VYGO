import SubmissionCertificates from './SubmissionCertificates'
import type { Locale } from '../../../shared/i18n/messages'
import type { VerificationCase } from '../api/onboardingApi'
import type { IntegratedL3Workspace } from './L3Workspace'
import { l3States } from '../api/l3Api'

const dateTimeFormat: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
}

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
  const entries = [
    ...visible.map((record) => ({ kind: 'base' as const, record, timestamp: record.createdAt })),
    ...visibleL3.map((record) => ({ kind: 'l3' as const, record, timestamp: record.updatedAt })),
  ].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
  return (
    <aside className="verification-sidebar">
      <div className="verification-list" aria-label={vi ? 'Danh sách hồ sơ' : 'Submissions'}>
        {entries.map(({ kind, record, timestamp }) => {
          const isL3 = kind === 'l3'
          const selected = isL3 ? showL3 && l3?.selectedId === record.id : !showL3 && current?.id === record.id
          const status = isL3 ? record.state : record.status
          const statusLabel = isL3 ? (l3States[status]?.[vi ? 0 : 1] ?? status) : label(status)
          return (
            <button
              key={`${kind}-${record.id}`}
              type="button"
              disabled={isL3 && l3?.busy}
              className={selected ? 'is-selected' : ''}
              aria-pressed={selected}
              onClick={() => {
                if (isL3) onSelectL3(record.id)
                else onSelect(record.id)
              }}
            >
              <span className="verification-entry-date">
                <time dateTime={timestamp}>{new Date(timestamp).toLocaleString(locale, dateTimeFormat)}</time>
              </span>
              {isL3 ? (
                <strong>{vi ? 'Xác minh giao dịch' : 'Trade verification'}</strong>
              ) : (
                <>
                  {admin && <strong>{record.companyName}</strong>}
                  {record.requestedLevel >= 2 ? (
                    <SubmissionCertificates submission={record} vi={vi} />
                  ) : (
                    !admin && <strong>{vi ? 'Xác minh pháp lý' : 'Legal verification'}</strong>
                  )}
                </>
              )}
              <span className="verification-list-level">
                <span className="verification-entry-level">L{isL3 ? 3 : record.requestedLevel}</span>
                <span className={`verification-status is-${status.toLowerCase()}`}>{statusLabel}</span>
              </span>
            </button>
          )
        })}
      </div>
      {l3?.pagination}
    </aside>
  )
}
