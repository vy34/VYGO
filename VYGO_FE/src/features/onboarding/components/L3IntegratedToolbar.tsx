import OverviewIcon from '../../../shared/components/icons/OverviewIcon'

type Props = { busy: boolean; enabled: boolean; activeState?: string; vi: boolean; onApplication: () => void }

export default function L3IntegratedToolbar({ busy, enabled, activeState, vi, onApplication }: Props) {
  const label =
    activeState === 'Draft'
      ? vi
        ? 'Mở bản nháp L3'
        : 'Open L3 draft'
      : activeState
        ? vi
          ? 'Mở hồ sơ L3 đang xử lý'
          : 'Open active L3 application'
        : vi
          ? 'Tạo hồ sơ L3'
          : 'New L3 application'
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
        disabled={busy || (!activeState && !enabled)}
        onClick={onApplication}
      >
        <OverviewIcon name={activeState ? 'document' : 'plus'} size={17} />
        {label}
      </button>
    </div>
  )
}
