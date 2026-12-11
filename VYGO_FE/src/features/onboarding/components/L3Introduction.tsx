import OverviewIcon from '../../../shared/components/icons/OverviewIcon'

type Props = {
  admin: boolean
  count: number | undefined
  loading: boolean
  busy: boolean
  canCreate: boolean
  vi: boolean
  onRefresh: () => void
  onCreate: () => void
}

/** Title, PDF guide links, refresh and create actions of the L3 dashboard. */
export default function L3Introduction({ admin, count, loading, busy, canCreate, vi, onRefresh, onCreate }: Props) {
  return (
    <header className="l3-introduction">
      <div>
        <h2 id="l3-title">
          <OverviewIcon name="handshake" size={20} />
          {admin
            ? vi
              ? 'Thẩm định hồ sơ L3'
              : 'L3 application reviews'
            : vi
              ? 'L3 · Xác minh giao dịch'
              : 'L3 · Trade verification'}
          {count !== undefined && <span className="l3-count">{count}</span>}
        </h2>
      </div>
      <div className="l3-guide-actions">
        <a href={`/guides/l3-verification-${vi ? 'vi' : 'en'}.pdf`} target="_blank" rel="noopener noreferrer">
          <OverviewIcon name="document" size={17} />
          {vi ? 'Hướng dẫn (PDF)' : 'Guide (PDF)'}
        </a>
        <a
          href={`/guides/l3-verification-${vi ? 'vi' : 'en'}.pdf`}
          download
          aria-label={vi ? 'Tải hướng dẫn PDF' : 'Download PDF guide'}
          title={vi ? 'Tải hướng dẫn PDF' : 'Download PDF guide'}
        >
          <OverviewIcon name="down" size={17} />
        </a>
      </div>
      <div className="l3-actions">
        <button
          type="button"
          className="l3-refresh-action"
          title={vi ? 'Tải lại' : 'Refresh'}
          disabled={loading || busy}
          onClick={() => {
            onRefresh()
          }}
        >
          <OverviewIcon name="refresh" size={17} />
          <span className="sr-only">{vi ? 'Tải lại' : 'Refresh'}</span>
        </button>
        {!admin && (
          <button
            type="button"
            className="l3-create-action"
            disabled={busy || !canCreate}
            onClick={() => {
              onCreate()
            }}
          >
            <OverviewIcon name="plus" size={17} />
            {vi ? 'Tạo hồ sơ L3' : 'New L3 application'}
          </button>
        )}
      </div>
    </header>
  )
}
