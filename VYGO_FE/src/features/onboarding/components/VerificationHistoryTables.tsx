import SubmissionCertificates from './SubmissionCertificates'
import type { Locale } from '../../../shared/i18n/messages'
import type { VerificationCase } from '../api/onboardingApi'

type Props = {
  companyCases: VerificationCase[]
  matchingCompanies: [string, VerificationCase[]][]
  selected: string
  vi: boolean
  locale: Locale
  label: (status: string) => string
  onOpenCompany: (id: string) => void
  onBack: () => void
  onSelect: (id: string) => void
}

/** Admin history: the company list, or the submissions of the opened company. */
export default function VerificationHistoryTables({
  companyCases,
  matchingCompanies,
  selected,
  vi,
  locale,
  label,
  onOpenCompany,
  onBack,
  onSelect,
}: Props) {
  return (
    <div className="verification-company-history">
      {!companyCases.length ? (
        <>
          <div className="verification-history-table-scroll">
            <table
              className="verification-companies-table"
              aria-label={vi ? 'Lịch sử thẩm định theo công ty' : 'Review history by company'}
            >
              <colgroup>
                <col style={{ width: '32%' }} />
                <col style={{ width: '16%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '12%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>{vi ? 'Công ty' : 'Company'}</th>
                  <th>{vi ? 'Mã số thuế' : 'Tax ID'}</th>
                  <th>{vi ? 'Số hồ sơ' : 'Cases'}</th>
                  <th>{vi ? 'Gửi gần nhất' : 'Last submitted'}</th>
                  <th>{vi ? 'Kết quả gần nhất' : 'Latest result'}</th>
                  <th>{vi ? 'Thao tác' : 'Action'}</th>
                </tr>
              </thead>
              <tbody>
                {matchingCompanies.map(([id, submissions]) => {
                  const latest = submissions[0]
                  return (
                    <tr key={id}>
                      <td>
                        <strong>{latest.companyName}</strong>
                      </td>
                      <td>{latest.snapshot.company.taxId || '—'}</td>
                      <td>{submissions.length}</td>
                      <td>
                        <time dateTime={latest.createdAt}>{new Date(latest.createdAt).toLocaleDateString(locale)}</time>
                      </td>
                      <td>
                        <span className={`verification-status is-${latest.status.toLowerCase()}`}>
                          {label(latest.status)}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => onOpenCompany(id)}
                          aria-label={`${vi ? 'Xem lịch sử' : 'View history'}: ${latest.companyName}`}
                        >
                          {vi ? 'Xem lịch sử' : 'View history'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
                {!matchingCompanies.length && (
                  <tr>
                    <td colSpan={6} className="verification-table-empty" role="status">
                      {vi ? 'Không tìm thấy công ty phù hợp.' : 'No matching companies.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <>
          <div className="verification-company-heading">
            <button type="button" onClick={onBack}>
              {vi ? '← Danh sách công ty' : '← Company list'}
            </button>
            <h3>{companyCases[0].companyName}</h3>
            <span>{companyCases[0].snapshot.company.taxId || '—'}</span>
          </div>
          <div className="verification-history-table-scroll">
            <table aria-label={vi ? 'Hồ sơ của công ty' : 'Company submissions'}>
              <thead>
                <tr>
                  <th>{vi ? 'Ngày gửi' : 'Submitted'}</th>
                  <th>{vi ? 'Mã hồ sơ' : 'Case ID'}</th>
                  <th>{vi ? 'Nội dung' : 'Documents'}</th>
                  <th>{vi ? 'Đề nghị cấp' : 'Requested level'}</th>
                  <th>{vi ? 'Kết quả' : 'Result'}</th>
                  <th>{vi ? 'Chi tiết' : 'Details'}</th>
                </tr>
              </thead>
              <tbody>
                {companyCases.map((c) => (
                  <tr key={c.id} className={c.id === selected ? 'is-selected' : undefined}>
                    <td>
                      <time dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleString(locale)}</time>
                    </td>
                    <td>#{c.id.slice(0, 8).toUpperCase()}</td>
                    <td>
                      {c.requestedLevel >= 2 ? (
                        <SubmissionCertificates submission={c} vi={vi} />
                      ) : vi ? (
                        'Giấy tờ pháp lý'
                      ) : (
                        'Legal documents'
                      )}
                    </td>
                    <td>L{c.requestedLevel}</td>
                    <td>
                      <span className={`verification-status is-${c.status.toLowerCase()}`}>{label(c.status)}</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        aria-pressed={c.id === selected}
                        aria-label={`${vi ? 'Xem hồ sơ' : 'View submission'} #${c.id.slice(0, 8).toUpperCase()}`}
                        onClick={() => onSelect(c.id)}
                      >
                        {vi ? 'Xem hồ sơ' : 'View submission'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
