import OverviewIcon from '../../../shared/components/icons/OverviewIcon'

export default function VerificationCover({ level, vi }: { level: number | null; vi: boolean }) {
  return (
    <div className="verification-cover">
      <div className="verification-cover-copy">
        <h2 id="verification-heading">
          {vi ? 'Minh bạch hôm nay.' : 'Transparency today.'}
          <br />
          <em>{vi ? 'Tin cậy dài lâu.' : 'Lasting trust.'}</em>
        </h2>
        <p>
          {vi
            ? 'Mỗi giấy tờ là một minh chứng. Mỗi minh chứng vun đắp một kết nối bền lâu.'
            : 'Every document adds evidence. Every piece of evidence builds a lasting connection.'}
        </p>
      </div>
      <svg className="verification-landscape" viewBox="0 0 480 260" fill="none" aria-hidden="true">
        <circle cx="310" cy="72" r="39" fill="currentColor" fillOpacity=".09" />
        <path
          d="M-50 230C90 66 230 102 530 187M-50 246C90 82 230 118 530 203M-50 262C90 98 230 134 530 219M-50 278C90 114 230 150 530 235M-50 294C90 130 230 166 530 251M-50 310C90 146 230 182 530 267"
          stroke="currentColor"
          strokeOpacity=".22"
        />
        <path
          d="M190 260C250 144 365 111 510 127M220 270C280 154 395 121 540 137M250 280C310 164 425 131 570 147"
          stroke="currentColor"
          strokeOpacity=".16"
        />
        <path
          d="M310 111V79m0 19c-17 0-23-10-23-22 16 0 23 8 23 22Zm0-9c0-17 10-24 23-24 0 17-9 24-23 24Z"
          stroke="currentColor"
          strokeWidth="1.5"
        />
      </svg>
      <div className="verification-cover-level">
        <div
          className="verification-trust-seal"
          aria-label={
            vi
              ? `Cấp hiện tại: ${level === null ? 'chưa tải' : `L${level}`}`
              : `Current level: ${level === null ? 'unavailable' : `L${level}`}`
          }
        >
          <OverviewIcon name="sprout" size={20} />
          <strong>{level === null ? '—' : `L${level}`}</strong>
          <span>{vi ? 'CẤP HIỆN TẠI' : 'CURRENT LEVEL'}</span>
        </div>
        <div>
          <strong>
            {level === null
              ? vi
                ? 'Hồ sơ của bạn'
                : 'Your profile'
              : level === 0
                ? vi
                  ? 'Thông tin tự khai'
                  : 'Self-declared information'
                : level === 1
                  ? vi
                    ? 'Pháp lý đã xác minh'
                    : 'Legal documents verified'
                  : vi
                    ? 'Chứng nhận đã xác minh'
                    : 'Certificates verified'}
          </strong>
          <p>
            {vi ? 'L1 · Giấy tờ pháp lý' : 'L1 · Legal documents'}
            <br />
            {vi ? 'L2 · Chứng nhận chuyên ngành' : 'L2 · Industry certificates'}
          </p>
        </div>
      </div>
    </div>
  )
}
