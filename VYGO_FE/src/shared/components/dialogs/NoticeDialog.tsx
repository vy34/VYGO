import ToastNotice from '../notifications/ToastNotice'

export default function NoticeDialog({ message, onAcknowledge }: { message: string; onAcknowledge: () => void }) {
  return <ToastNotice key={message} onDismiss={onAcknowledge}>{message}</ToastNotice>
}
