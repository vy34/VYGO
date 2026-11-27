import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ApiError, getJson } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ListCount from '../../../shared/components/tables/ListCount'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import BusinessModerationDialog from '../components/BusinessModerationDialog'
import BusinessModerationHistory from '../components/BusinessModerationHistory'
import { useAuth } from '../../auth/providers/AuthProvider'
import '../../trade/styles/sales.css'
import '../../../shared/styles/list-pages.css'
import '../../../shared/styles/page-titles.css'
import '../../../shared/components/tables/table-column-filters.css'
import '../styles/admin-businesses.css'

type Profile = {
  companyName: string
  taxId: string
  registrationNumber: string
  businessType: string
  country: string
  province: string
  address: string
  website: string
  contactName: string
  contactEmail: string
  phone: string
  completed: boolean
}
type Business = {
  id: string
  companyName: string
  taxId: string
  contactName: string
  email: string
  emailConfirmed: boolean
  createdAt: string
  isBuyer: boolean
  isSeller: boolean
  completed: boolean
  sellerProfileId: string | null
  sellerStatus: string | null
  trustLevel: number
  buyer: Profile | null
  seller: Profile | null
  suspended: boolean
  version: string
  canModerate: boolean
}
type Page = { items: Business[]; page: number; totalCount: number; totalPages: number }

export default function AdminBusinessesPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { locale } = useLocale()
  const { user } = useAuth()
  const vi = locale === 'vi'
  const [params, setParams] = useSearchParams()
  const search = params.get('search') ?? ''
  const role = ['Buyer', 'Seller'].includes(params.get('role') ?? '') ? params.get('role')! : ''
  const status = ['Active', 'Suspended'].includes(params.get('status') ?? '') ? params.get('status')! : ''
  const page = Math.min(100000, Math.max(1, Number(params.get('page')) || 1))
  const [data, setData] = useState<Page | null>(null)
  const [detail, setDetail] = useState<Business | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [selected, setSelected] = useState('')
  const [moderating, setModerating] = useState<Business | null>(null)
  const [success, setSuccess] = useState('')
  const listUrl = `/admin/businesses${params.size ? `?${params}` : ''}`
  const detailUrl = (businessId: string) => `/admin/businesses/${businessId}${params.size ? `?${params}` : ''}`
  const chosen = !loading && data?.items.find((b) => b.id === selected)
  const canModerate = (b: Business | null | undefined | false) => !!b && b.canModerate && b.id !== user?.id
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    setData(null)
    setDetail(null)
    const query = new URLSearchParams({ search, role, status, page: String(Math.floor(page)) })
    const task = id
      ? getJson<Business>(`/api/v1/admin/businesses/${id}`, controller.signal).then((value) => {
          if (!controller.signal.aborted) setDetail(value)
        })
      : getJson<Page>(`/api/v1/admin/businesses?${query}`, controller.signal).then((value) => {
          if (!controller.signal.aborted) setData(value)
        })
    void task
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(
            e instanceof ApiError && e.status === 404
              ? vi
                ? 'Không tìm thấy doanh nghiệp.'
                : 'Business not found.'
              : vi
                ? 'Không tải được dữ liệu doanh nghiệp. Vui lòng thử lại.'
                : 'Unable to load businesses. Please retry.',
          )
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [id, search, role, status, page, retry, vi])
  function filter(key: string, value: string) {
    setSelected('')
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        if (key !== 'page') next.delete('page')
        return next
      },
      { replace: true },
    )
  }
  const roles = (b: Business) =>
    [b.isBuyer && (vi ? 'Người mua' : 'Buyer'), b.isSeller && (vi ? 'Người bán' : 'Seller')].filter(Boolean).join(' / ')
  const completion = (completed: boolean) =>
    completed ? (vi ? 'Đã hoàn tất' : 'Completed') : vi ? 'Chưa hoàn tất' : 'Incomplete'
  const activity = (suspended: boolean) => (suspended ? (vi ? 'Tạm ngưng' : 'Suspended') : vi ? 'Hoạt động' : 'Active')
  const actionLabel = (suspended: boolean) =>
    suspended ? (vi ? 'Khôi phục' : 'Restore') : vi ? 'Tạm ngưng' : 'Suspend'
  const sellerStatus = (status: string | null) =>
    status === 'Published'
      ? vi
        ? 'Đã công khai'
        : 'Published'
      : status === 'Suspended'
        ? vi
          ? 'Tạm ngưng'
          : 'Suspended'
        : status === 'Draft'
          ? vi
            ? 'Bản nháp'
            : 'Draft'
          : ''
  const date = (value: string) =>
    new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
  return (
    <section
      className={`sales-page list-page admin-businesses-page ${id ? 'admin-business-detail' : 'sales-register-page'}`}
    >
      <header className="sales-heading">
        <h1 className="workspace-page-title">
          <OverviewIcon name="briefcase" size={22} />
          {vi ? 'Quản lý doanh nghiệp' : 'Business management'}
        </h1>
      </header>
      {error && (
        <ToastNotice variant="error">
          {error}{' '}
          <button type="button" onClick={() => setRetry((x) => x + 1)}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </ToastNotice>
      )}
      {success && (
        <ToastNotice variant="success" onDismiss={() => setSuccess('')}>
          {success}
        </ToastNotice>
      )}
      {moderating && (
        <BusinessModerationDialog
          business={moderating}
          onClose={() => setModerating(null)}
          onSaved={(changed) => {
            if (changed)
              setSuccess(
                moderating.suspended
                  ? vi
                    ? 'Đã khôi phục doanh nghiệp.'
                    : 'Business restored.'
                  : vi
                    ? 'Đã tạm ngưng doanh nghiệp.'
                    : 'Business suspended.',
              )
            setModerating(null)
            setSelected('')
            setRetry((x) => x + 1)
          }}
        />
      )}
      {id ? (
        <>
          <div className="sales-toolbar">
            <Link to={listUrl}>
              <OverviewIcon name="arrow" size={16} />
              {vi ? 'Danh sách doanh nghiệp' : 'Business register'}
            </Link>
            <button
              type="button"
              disabled={loading || !canModerate(detail)}
              onClick={() => {
                if (detail) setModerating(detail)
              }}
            >
              <OverviewIcon name="shield" size={16} />
              {actionLabel(detail?.suspended ?? false)}
            </button>
            <button type="button" disabled={loading} onClick={() => setRetry((x) => x + 1)}>
              <OverviewIcon name="refresh" size={16} />
              {vi ? 'Tải lại' : 'Reload'}
            </button>
          </div>
          {loading && <p role="status">{vi ? 'Đang tải…' : 'Loading…'}</p>}
          {detail && (
            <>
              <article className="ab-detail">
                <h2>{detail.companyName}</h2>
                <dl>
                  {[
                    [vi ? 'Vai trò' : 'Roles', roles(detail)],
                    [vi ? 'Người đăng ký' : 'Registered by', detail.contactName],
                    [vi ? 'Email đăng nhập' : 'Login email', detail.email],
                    [
                      vi ? 'Xác minh email' : 'Email verification',
                      detail.emailConfirmed ? (vi ? 'Đã xác minh' : 'Verified') : vi ? 'Chưa xác minh' : 'Unverified',
                    ],
                    [vi ? 'Ngày đăng ký' : 'Registered', date(detail.createdAt)],
                    [vi ? 'Hồ sơ đăng ký' : 'Onboarding', completion(detail.completed)],
                    [vi ? 'Trạng thái hoạt động' : 'Activity status', activity(detail.suspended)],
                    ...(detail.isSeller
                      ? [
                          [vi ? 'Trạng thái gian hàng' : 'Storefront status', sellerStatus(detail.sellerStatus)],
                          [vi ? 'Cấp xác minh hiện tại' : 'Current verification level', `L${detail.trustLevel}`],
                        ]
                      : []),
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value || ''}</dd>
                    </div>
                  ))}
                </dl>
                {detail.isSeller && (
                  <Link to="/admin/verification">{vi ? 'Mở thẩm định hồ sơ' : 'Open verification reviews'}</Link>
                )}
              </article>
              {[
                { title: vi ? 'Thông tin bên mua' : 'Buyer information', profile: detail.buyer },
                { title: vi ? 'Thông tin bên bán' : 'Seller information', profile: detail.seller },
              ].map(
                ({ title, profile }) =>
                  profile && (
                    <article className="ab-detail" key={title}>
                      <h2>{title}</h2>
                      <dl>
                        {[
                          [vi ? 'Tên doanh nghiệp' : 'Company name', profile.companyName],
                          [vi ? 'Mã số thuế' : 'Tax ID', profile.taxId],
                          [vi ? 'Số đăng ký kinh doanh' : 'Registration number', profile.registrationNumber],
                          [vi ? 'Quốc gia' : 'Country', profile.country],
                          [vi ? 'Tỉnh / thành phố' : 'Province / city', profile.province],
                          [vi ? 'Địa chỉ' : 'Address', profile.address],
                          ['Website', profile.website],
                          [vi ? 'Người liên hệ' : 'Contact name', profile.contactName],
                          [vi ? 'Email liên hệ' : 'Contact email', profile.contactEmail],
                          [vi ? 'Điện thoại' : 'Phone', profile.phone],
                          [vi ? 'Hồ sơ đăng ký' : 'Onboarding', completion(profile.completed)],
                        ].map(([label, value]) => (
                          <div key={label}>
                            <dt>{label}</dt>
                            <dd>{value || ''}</dd>
                          </div>
                        ))}
                      </dl>
                    </article>
                  ),
              )}
              <BusinessModerationHistory key={`${detail.id}-${retry}`} businessId={detail.id} />
            </>
          )}
        </>
      ) : (
        <section className="sales-register">
          <div className="sales-toolbar" role="group" aria-label={vi ? 'Thao tác doanh nghiệp' : 'Business actions'}>
            <button
              type="button"
              disabled={!chosen}
              onClick={() => {
                if (chosen) void navigate(detailUrl(chosen.id))
              }}
            >
              <OverviewIcon name="eye" size={16} />
              {vi ? 'Xem' : 'View'}
            </button>
            <button
              type="button"
              disabled={!canModerate(chosen)}
              onClick={() => {
                if (chosen) setModerating(chosen)
              }}
            >
              <OverviewIcon name="shield" size={16} />
              {actionLabel(chosen ? chosen.suspended : false)}
            </button>
            <ListCount total={data?.totalCount} shown={loading ? undefined : data?.items.length} />
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setSelected('')
                setRetry((x) => x + 1)
              }}
            >
              <OverviewIcon name="refresh" size={16} />
              {vi ? 'Tải lại' : 'Reload'}
            </button>
          </div>
          <div className="sales-grid ab-grid" aria-busy={loading}>
            <table>
              <colgroup>
                <col style={{ width: 44 }} />
                <col style={{ width: '25%' }} />
                <col style={{ width: 130 }} />
                <col style={{ width: 140 }} />
                <col style={{ width: '23%' }} />
                <col style={{ width: 140 }} />
                <col style={{ width: 115 }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">{vi ? 'Chọn doanh nghiệp' : 'Select business'}</span>
                  </th>
                  {(vi
                    ? ['Doanh nghiệp', 'Mã số thuế', 'Vai trò', 'Email đăng nhập', 'Trạng thái', 'Ngày đăng ký']
                    : ['Business', 'Tax ID', 'Roles', 'Login email', 'Status', 'Registered']
                  ).map((label) => (
                    <th scope="col" key={label}>
                      {label}
                    </th>
                  ))}
                </tr>
                <tr className="list-column-filters">
                  <td>
                    <button
                      type="button"
                      className="list-clear-filters"
                      aria-label={vi ? 'Xóa bộ lọc' : 'Clear filters'}
                      disabled={!search && !role && !status}
                      onClick={() => {
                        setSelected('')
                        setParams({}, { replace: true })
                      }}
                    >
                      <OverviewIcon name="close" size={15} />
                    </button>
                  </td>
                  <td>
                    <input
                      type="search"
                      maxLength={200}
                      value={search}
                      aria-label={
                        vi
                          ? 'Tìm doanh nghiệp theo tên, mã số thuế hoặc email'
                          : 'Search businesses by name, tax ID or email'
                      }
                      placeholder={vi ? 'Tên, MST, email…' : 'Name, tax ID, email…'}
                      onChange={(e) => filter('search', e.target.value)}
                    />
                  </td>
                  <td />
                  <td>
                    <select
                      aria-label={vi ? 'Lọc vai trò' : 'Filter role'}
                      value={role}
                      onChange={(e) => filter('role', e.target.value)}
                    >
                      <option value="">{vi ? 'Tất cả' : 'All roles'}</option>
                      <option value="Buyer">{vi ? 'Người mua' : 'Buyer'}</option>
                      <option value="Seller">{vi ? 'Người bán' : 'Seller'}</option>
                    </select>
                  </td>
                  <td />
                  <td>
                    <select
                      aria-label={vi ? 'Lọc trạng thái hoạt động' : 'Filter activity status'}
                      value={status}
                      onChange={(e) => filter('status', e.target.value)}
                    >
                      <option value="">{vi ? 'Tất cả' : 'All statuses'}</option>
                      <option value="Active">{vi ? 'Hoạt động' : 'Active'}</option>
                      <option value="Suspended">{vi ? 'Tạm ngưng' : 'Suspended'}</option>
                    </select>
                  </td>
                  <td />
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} role="status">
                      {vi ? 'Đang tải…' : 'Loading…'}
                    </td>
                  </tr>
                ) : (
                  data?.items.map((b) => (
                    <tr
                      key={b.id}
                      className={b.id === selected ? 'is-selected' : undefined}
                      onDoubleClick={() => {
                        void navigate(detailUrl(b.id))
                      }}
                    >
                      <td>
                        <input
                          type="radio"
                          name="admin-business"
                          checked={b.id === selected}
                          onChange={() => setSelected(b.id)}
                          aria-label={`${vi ? 'Chọn doanh nghiệp' : 'Select business'} ${b.companyName}`}
                        />
                      </td>
                      <td>
                        <Link to={detailUrl(b.id)}>{b.companyName}</Link>
                        {b.contactName !== b.companyName && <small className="ab-contact">{b.contactName}</small>}
                      </td>
                      <td>{b.taxId || ''}</td>
                      <td>{roles(b)}</td>
                      <td>{b.email}</td>
                      <td>
                        <span className="ab-status" data-suspended={b.suspended}>
                          {activity(b.suspended)}
                        </span>
                      </td>
                      <td>
                        <time dateTime={b.createdAt}>{date(b.createdAt)}</time>
                      </td>
                    </tr>
                  ))
                )}
                {!loading && data?.totalCount === 0 && (
                  <tr>
                    <td colSpan={7} role="status">
                      {vi ? 'Không có doanh nghiệp phù hợp.' : 'No matching businesses.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="sales-pagination">
            <span>
              {data?.totalCount ?? 0} {vi ? 'doanh nghiệp' : 'businesses'} · {data?.page ?? page} /{' '}
              {data?.totalPages ?? 1}
            </span>
            <button
              type="button"
              disabled={loading || !data || data.page <= 1}
              onClick={() => filter('page', String((data?.page ?? page) - 1))}
            >
              {vi ? 'Trước' : 'Previous'}
            </button>
            <button
              type="button"
              disabled={loading || !data || data.page >= data.totalPages}
              onClick={() => filter('page', String((data?.page ?? page) + 1))}
            >
              {vi ? 'Sau' : 'Next'}
            </button>
          </div>
        </section>
      )}
    </section>
  )
}
