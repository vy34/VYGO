import { useLocale } from '../../../shared/i18n/LocaleProvider'

export default function SourcingPagination({
  page,
  total,
  onPage,
}: {
  page: number
  total: number
  onPage: (page: number) => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  return (
    <nav className="sales-pagination" aria-label={vi ? 'Phân trang' : 'Pagination'}>
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {vi ? 'Trước' : 'Previous'}
      </button>
      <span>
        {page} / {Math.max(1, total)}
      </span>
      <button type="button" disabled={page >= total} onClick={() => onPage(page + 1)}>
        {vi ? 'Sau' : 'Next'}
      </button>
    </nav>
  )
}
