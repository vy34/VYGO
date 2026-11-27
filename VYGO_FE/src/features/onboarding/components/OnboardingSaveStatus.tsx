import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useLocale } from '../../../shared/i18n/LocaleProvider'

export default function OnboardingSaveStatus({
  status,
  retry,
  reload,
}: {
  status: 'saving' | 'saved' | 'error' | 'conflict'
  retry: () => void
  reload: () => void
}) {
  const { locale } = useLocale()
  if (status === 'saved' || status === 'saving') return null
  const vi = locale === 'vi'
  const text =
    status === 'conflict'
      ? vi
        ? 'Hồ sơ đã thay đổi ở phiên khác. Tải lại để lấy bản mới.'
        : 'Changed in another session. Reload for the latest version.'
      : vi
        ? 'Chưa đồng bộ được. Thông tin trên trang vẫn được giữ.'
        : 'Could not sync. Your form is preserved.'
  return (
    <ToastNotice variant="warning">
      <OverviewIcon name="document" size={16} />
      <span>{text}</span>
      {status === 'error' && (
        <button type="button" onClick={retry}>
          {vi ? 'Thử lưu lại' : 'Retry save'}
        </button>
      )}
      {status === 'conflict' && (
        <button type="button" onClick={reload}>
          {vi ? 'Dùng bản trên hệ thống' : 'Use server version'}
        </button>
      )}
    </ToastNotice>
  )
}
