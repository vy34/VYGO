import { useEffect, useState } from 'react'
import { getJson } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'

type History = {
  items: { id: string; actorName: string; action: string; reason: string; createdAt: string }[]
  page: number
  totalPages: number
}

export default function BusinessModerationHistory({ businessId }: { businessId: string }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [page, setPage] = useState(1)
  const [data, setData] = useState<History | null>(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    setError(false)
    void getJson<History>(`/api/v1/admin/businesses/${businessId}/history?page=${page}`, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setData(value)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [businessId, page, retry])
  return (
    <section className="sales-register ab-history">
      <h2>{vi ? 'Lịch sử quản trị' : 'Moderation history'}</h2>
      {error ? (
        <p role="alert">
          {vi ? 'Không tải được lịch sử.' : 'Unable to load history.'}{' '}
          <button type="button" onClick={() => setRetry((x) => x + 1)}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </p>
      ) : (
        <div className="sales-grid">
          <table>
            <thead>
              <tr>
                {(vi
                  ? ['Thời gian', 'Người thực hiện', 'Thao tác', 'Lý do']
                  : ['Time', 'Administrator', 'Action', 'Reason']
                ).map((label) => (
                  <th scope="col" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!data ? (
                <tr>
                  <td colSpan={4} role="status">
                    {vi ? 'Đang tải…' : 'Loading…'}
                  </td>
                </tr>
              ) : (
                data.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <time dateTime={item.createdAt}>
                        {new Date(item.createdAt).toLocaleString(vi ? 'vi-VN' : 'en-GB')}
                      </time>
                    </td>
                    <td>{item.actorName}</td>
                    <td>{item.action === 'Suspend' ? (vi ? 'Tạm ngưng' : 'Suspend') : vi ? 'Khôi phục' : 'Restore'}</td>
                    <td className="ab-history-reason">{item.reason}</td>
                  </tr>
                ))
              )}
              {data?.items.length === 0 && (
                <tr>
                  <td colSpan={4}>{vi ? 'Chưa có thao tác quản trị.' : 'No moderation actions yet.'}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {data && data.totalPages > 1 && (
        <div className="sales-pagination">
          <span>
            {data.page} / {data.totalPages}
          </span>
          <button type="button" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>
            {vi ? 'Trước' : 'Previous'}
          </button>
          <button type="button" disabled={data.page >= data.totalPages} onClick={() => setPage(data.page + 1)}>
            {vi ? 'Sau' : 'Next'}
          </button>
        </div>
      )}
    </section>
  )
}
