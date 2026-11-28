import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'

// Kept for compatibility with old imports; creation of standalone samples is retired.
export default function SupplierSamplePicker({ sellerId }: { sellerId: string }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  return (
    <section className="sales-page">
      <p>
        {vi
          ? 'VYGO đã ngừng yêu cầu mẫu riêng. Nêu yêu cầu chất lượng và kiểm nghiệm trong RFQ.'
          : 'Standalone sample requests are retired. Include quality and testing requirements in your RFQ.'}
      </p>
      <Link to={`/buyer/rfqs/new?seller=${encodeURIComponent(sellerId)}`}>
        {vi ? 'Lập yêu cầu báo giá' : 'Create RFQ'}
      </Link>
    </section>
  )
}
