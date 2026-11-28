import { useLocale } from '../../i18n/LocaleProvider'

export default function ListCount({ total, shown }: { total?: number; shown?: number }) {
  const { locale } = useLocale()
  return (
    <span className="list-record-count" role="status">
      {total === undefined
        ? locale === 'vi'
          ? 'Đang tải…'
          : 'Loading…'
        : locale === 'vi'
          ? `Hiển thị ${shown ?? 0} / ${total} bản ghi`
          : `Showing ${shown ?? 0} / ${total} records`}
    </span>
  )
}
