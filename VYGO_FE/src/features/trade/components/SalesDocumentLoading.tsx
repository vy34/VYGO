import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import SalesDocumentFrame from './SalesDocumentFrame'

type Props = {
  title: string
  loading: boolean
  error: string
  vi: boolean
  onClose: () => void
  onDismissError: () => void
  onRetry: () => void
}

/** Modal placeholder shown while a document is loading, or with a retryable error when loading failed. */
export default function SalesDocumentLoading({ title, loading, error, vi, onClose, onDismissError, onRetry }: Props) {
  return (
    <SalesDocumentFrame modal title={title} onClose={onClose}>
      <section className="sales-document-loading" aria-busy={loading}>
        {!loading && error ? (
          <ToastNotice variant="error" onDismiss={onDismissError}>
            {error}
            <button type="button" onClick={onRetry}>
              {vi ? 'Thử lại' : 'Retry'}
            </button>
          </ToastNotice>
        ) : (
          <p role="status">{vi ? 'Đang tải thông tin chứng từ…' : 'Loading document details…'}</p>
        )}
      </section>
    </SalesDocumentFrame>
  )
}
