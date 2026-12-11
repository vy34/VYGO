type Props = {
  page: number
  pageSize: number
  totalCount: number
  disabled: boolean
  vi: boolean
  onPage: (delta: number) => void
}

/** Page switcher for L3 applications in the combined verification list. */
export default function L3IntegratedPagination({ page, pageSize, totalCount, disabled, vi, onPage }: Props) {
  return (
    <nav className="l3-workspace l3-integrated-pages" aria-label={vi ? 'Trang hồ sơ L3' : 'L3 application pages'}>
      <span>
        {vi ? 'Hồ sơ L3' : 'L3 applications'} · {page} / {Math.ceil(totalCount / pageSize)}
      </span>
      <button
        type="button"
        disabled={page === 1 || disabled}
        onClick={() => {
          onPage(-1)
        }}
      >
        {vi ? 'Trước' : 'Previous'}
      </button>
      <button
        type="button"
        disabled={page * pageSize >= totalCount || disabled}
        onClick={() => {
          onPage(1)
        }}
      >
        {vi ? 'Sau' : 'Next'}
      </button>
    </nav>
  )
}
