import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { tradeApi, tradeError } from '../api/tradeApi'
import type { Rfq } from '../api/tradeApi'
import RfqEditor from './RfqEditor'

export default function RfqCreateForm({ onSaved, onCancel }: { onSaved: (value: Rfq) => void; onCancel: () => void }) {
  const [p] = useSearchParams()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [source, setSource] = useState<Rfq>()
  const [error, setError] = useState('')
  const copyId = p.get('copy')
  useEffect(() => {
    if (!copyId) return
    const c = new AbortController()
    void tradeApi
      .detail(copyId, c.signal)
      .then(setSource)
      .catch((e) => {
        if (!c.signal.aborted) setError(tradeError(e, vi))
      })
    return () => c.abort()
  }, [copyId, vi])
  if (p.get('kind') === 'Sample' || source?.kind === 'Sample')
    return (
      <section className="sales-page">
        <h1>{vi ? 'Ngừng tạo yêu cầu mẫu' : 'Sample requests retired'}</h1>
        <p>
          {vi
            ? 'VYGO tập trung vào báo giá và đơn hàng. Bạn có thể nêu yêu cầu kiểm nghiệm/chất lượng trong RFQ.'
            : 'VYGO focuses on quotes and orders. Include testing and quality requirements in an RFQ.'}
        </p>
        <Link to="/buyer/rfqs/new">{vi ? 'Lập RFQ' : 'Create RFQ'}</Link>
        <Link to="/buyer/samples">{vi ? 'Xem lịch sử mẫu cũ' : 'Historical sample requests'}</Link>
      </section>
    )
  return (
    <>
      {error ? (
        <ToastNotice variant="error">{error}</ToastNotice>
      ) : copyId && !source ? (
        <p role="status">{vi ? 'Đang lấy dữ liệu nguồn…' : 'Loading source…'}</p>
      ) : (
        <RfqEditor
          key={`${p.get('seller')}-${p.get('product')}-${copyId}-${p.get('kind')}`}
          initial={source}
          copy={!!copyId}
          sellerId={p.get('seller') || ''}
          productId={p.get('product')}
          sample={p.get('kind') === 'Sample'}
          onSaved={onSaved}
          onCancel={onCancel}
        />
      )}
    </>
  )
}
