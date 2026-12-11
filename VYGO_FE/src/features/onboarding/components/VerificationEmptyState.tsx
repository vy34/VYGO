import OverviewIcon from '../../../shared/components/icons/OverviewIcon'

type Props = { admin: boolean; adminTab: 'pending' | 'history'; filter: string; vi: boolean }

/** Message shown when no submission matches the current tab and status filter. */
export default function VerificationEmptyState({ admin, adminTab, filter, vi }: Props) {
  return (
    <div className="verification-empty">
      <OverviewIcon name="document" size={30} />
      <h3>
        {admin && adminTab === 'pending'
          ? vi
            ? 'Không có hồ sơ chờ thẩm định'
            : 'No submissions awaiting review'
          : admin && filter === 'all'
            ? vi
              ? 'Chưa có lịch sử thẩm định'
              : 'No review history yet'
            : vi
              ? 'Chưa có hồ sơ ở trạng thái này'
              : 'No submissions with this status'}
      </h3>
      <p>
        {admin
          ? adminTab === 'pending'
            ? vi
              ? 'Mở tab Lịch sử để xem lại hồ sơ đã xử lý.'
              : 'Open History to revisit processed submissions.'
            : filter === 'all'
              ? vi
                ? 'Hồ sơ sau khi xử lý sẽ xuất hiện tại đây để tra cứu lại tài liệu và kết quả.'
                : 'Processed submissions will appear here with their documents and decisions.'
              : vi
                ? 'Chọn trạng thái khác để xem lại hồ sơ đã xử lý.'
                : 'Choose another status to revisit processed submissions.'
          : vi
            ? 'Chọn trạng thái khác hoặc cập nhật giấy tờ để gửi hồ sơ xác minh.'
            : 'Choose another status or update your documents to submit for verification.'}
      </p>
    </div>
  )
}
