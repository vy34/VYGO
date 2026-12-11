import OverviewIcon from '../../../shared/components/icons/OverviewIcon'

type Props = { busy: boolean; canCreate: boolean; vi: boolean; onCreate: () => void }

/** L3 guide link and create action shown in the combined verification toolbar. */
export default function L3IntegratedToolbar({ busy, canCreate, vi, onCreate }: Props) {
  return (
    <div className="l3-workspace l3-integrated-actions">
      <div className="l3-guide-actions">
        <a
          href={`/guides/l3-verification-${vi ? 'vi' : 'en'}.pdf`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={vi ? 'Hướng dẫn L3 (PDF, mở trong tab mới)' : 'L3 guide (PDF, opens in a new tab)'}
        >
          {vi ? 'Hướng dẫn L3' : 'L3 guide'}
          <span aria-hidden="true">↗</span>
        </a>
      </div>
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
    </div>
  )
}
