import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import '../../../shared/styles/page-titles.css'
import { useEffect, useRef, useState } from 'react'
import { ApiError, request } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ListCount from '../../../shared/components/tables/ListCount'
import { normalizeTableSearch } from '../../../shared/components/tables/tableSearch'
import '../../trade/styles/sales.css'
import '../../../shared/styles/list-pages.css'
import '../styles/verification-sources.css'

type Source = { host: string; name: string; enabled: boolean; version: string | null }
const endpoint = '/api/v1/admin/verification-sources'
export default function VerificationSourcesPage() {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [sources, setSources] = useState<Source[]>([])
  const [loading, setLoading] = useState(true)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<Source | null>(null)
  const [name, setName] = useState('')
  const [host, setHost] = useState('')
  const [enabled, setEnabled] = useState(true)
  const [selectedHost, setSelectedHost] = useState('')
  const [nameFilter, setNameFilter] = useState('')
  const [hostFilter, setHostFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [page, setPage] = useState(1)
  const editorDialog = useRef<HTMLDialogElement>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    void request<Source[]>(endpoint, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setSources(data)
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(vi ? 'Chưa tải được danh sách nguồn. Hãy thử lại.' : 'Could not load sources. Please retry.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [retry, vi])
  function reset() {
    setEditing(null)
    setName('')
    setHost('')
    setEnabled(true)
  }
  async function save() {
    if (busy || loading) return
    setError('')
    setNotice('')
    const domain = host.trim().toLowerCase()
    if (!domain || !name.trim() || /[/:?#@\s]/.test(domain)) {
      setError(
        vi
          ? 'Nhập tên đơn vị và tên miền, ví dụ kiemnghiemkiemchung.vn.'
          : 'Enter the issuer name and a domain, such as example.org.',
      )
      return
    }
    if (!editing && sources.some((source) => source.host === domain)) {
      setError(
        vi
          ? 'Tên miền đã có trong danh sách. Chọn dòng tương ứng rồi bấm Sửa trên thanh công cụ.'
          : 'This domain already exists. Select its row and click Edit in the toolbar.',
      )
      return
    }
    setBusy(true)
    try {
      const saved = await request<Source>(`${endpoint}/${encodeURIComponent(domain)}`, {
        method: 'PUT',
        body: { name: name.trim(), enabled, expectedVersion: editing?.version ?? null },
      })
      setSources((values) =>
        [...values.filter((source) => source.host !== saved.host), saved].sort((a, b) => a.name.localeCompare(b.name)),
      )
      reset()
      editorDialog.current?.close()
      setNotice(
        vi ? 'Đã lưu nguồn xác minh. Thay đổi có hiệu lực ngay.' : 'Source saved. Changes take effect immediately.',
      )
    } catch (error) {
      setError(
        error instanceof ApiError && error.status === 409
          ? vi
            ? 'Nguồn đã thay đổi. Tải lại danh sách trước khi sửa tiếp.'
            : 'This source changed. Reload before editing again.'
          : vi
            ? 'Chưa lưu được. Kiểm tra tên miền và thử lại.'
            : 'Could not save. Check the domain and retry.',
      )
    } finally {
      setBusy(false)
    }
  }
  const visible = sources.filter(
    (source) =>
      normalizeTableSearch(source.name).includes(normalizeTableSearch(nameFilter)) &&
      normalizeTableSearch(source.host).includes(normalizeTableSearch(hostFilter)) &&
      (statusFilter === 'all' || source.enabled === (statusFilter === 'enabled')),
  )
  const totalPages = Math.max(1, Math.ceil(visible.length / 20))
  const currentPage = Math.min(page, totalPages)
  const rows = visible.slice((currentPage - 1) * 20, currentPage * 20)
  const chosen = rows.find((source) => source.host === selectedHost)
  function focusEditor() {
    setError('')
    setNotice('')
    setEditorOpen(true)
    editorDialog.current?.showModal()
    document.getElementById('source-name')?.focus({ preventScroll: true })
  }
  function editSelected() {
    if (!chosen) return
    setEditing(chosen)
    setName(chosen.name)
    setHost(chosen.host)
    setEnabled(chosen.enabled)
    setError('')
    setNotice('')
    focusEditor()
  }
  return (
    <div className="verification-sources-page">
      <header className="ss-page-heading">
        <div>
          <h1 className="workspace-page-title">
            <OverviewIcon name="globe" size={22} />
            {vi ? 'Nguồn xác minh' : 'Verification sources'}
          </h1>
        </div>
      </header>
      <dialog
        ref={editorDialog}
        className="source-editor-dialog"
        aria-labelledby="source-editor-title"
        onCancel={(event) => {
          if (busy) event.preventDefault()
        }}
        onClose={() => {
          setEditorOpen(false)
          reset()
          setError('')
        }}
      >
        <form
          className="verification-source-editor"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <h2 id="source-editor-title">
            {editing
              ? vi
                ? 'Sửa nguồn xác minh'
                : 'Edit verification source'
              : vi
                ? 'Thêm nguồn xác minh'
                : 'Add verification source'}
          </h2>
          <fieldset disabled={busy || loading}>
            <div className="source-editor-field" data-field-size="text">
              <label htmlFor="source-name">{vi ? 'Tên đơn vị cấp' : 'Issuer name'} *</label>
              <input
                id="source-name"
                value={name}
                maxLength={200}
                minLength={2}
                required
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="source-editor-field" data-field-size="standard">
              <label htmlFor="source-host">{vi ? 'Tên miền' : 'Domain'} *</label>
              <input
                id="source-host"
                value={host}
                maxLength={253}
                required
                readOnly={!!editing}
                aria-describedby="source-host-hint"
                placeholder="kiemnghiemkiemchung.vn"
                onChange={(event) => setHost(event.target.value)}
              />
              <small id="source-host-hint">
                {vi
                  ? 'Chỉ nhập tên miền, không có https:// hay đường dẫn. Mỗi tên miền phụ được quản lý riêng.'
                  : 'Enter only the domain, without https:// or a path. Each subdomain is managed separately.'}
              </small>
            </div>
            <label className="source-enabled">
              <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
              {vi ? 'Cho phép sử dụng nguồn này' : 'Allow this source'}
            </label>
            {error && <ToastNotice variant="error">{error}</ToastNotice>}
            <div className="source-editor-actions">
              <button type="button" onClick={() => editorDialog.current?.close()}>
                {vi ? 'Hủy' : 'Cancel'}
              </button>
              <button type="submit" className="source-save">
                {busy ? (vi ? 'Đang lưu…' : 'Saving…') : vi ? 'Lưu nguồn' : 'Save source'}
              </button>
            </div>
          </fieldset>
        </form>
      </dialog>
      {error && !editorOpen && <ToastNotice variant="error">{error}</ToastNotice>}
      {notice && <ToastNotice variant="success">{notice}</ToastNotice>}
      <div className="sales-page list-page sales-register-page source-register-page">
        <section className="sales-register">
          <div className="sales-toolbar">
            <button
              type="button"
              disabled={busy || loading}
              onClick={() => {
                reset()
                focusEditor()
              }}
            >
              <OverviewIcon name="plus" size={16} />
              {vi ? 'Mới' : 'New'}
            </button>
            <button type="button" disabled={busy || loading || !chosen} onClick={editSelected}>
              <OverviewIcon name="edit" size={16} />
              {vi ? 'Sửa' : 'Edit'}
            </button>
            <ListCount total={sources.length} shown={visible.length} />
            <button
              type="button"
              disabled={busy || loading}
              onClick={() => {
                reset()
                setNotice('')
                setRetry((value) => value + 1)
              }}
            >
              <OverviewIcon name="refresh" size={16} />
              {vi ? 'Tải lại' : 'Reload'}
            </button>
          </div>
          <div className="sales-grid source-register-grid" aria-busy={loading}>
            <table>
              <colgroup>
                <col style={{ width: 48 }} />
                <col style={{ width: '35%' }} />
                <col style={{ width: '40%' }} />
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">{vi ? 'Chọn dòng' : 'Select row'}</span>
                  </th>
                  <th>{vi ? 'Đơn vị cấp' : 'Issuer'}</th>
                  <th>{vi ? 'Tên miền' : 'Domain'}</th>
                  <th>{vi ? 'Trạng thái' : 'Status'}</th>
                </tr>
                <tr className="list-column-filters">
                  <td>
                    <button
                      className="list-clear-filters"
                      type="button"
                      aria-label={vi ? 'Xóa bộ lọc' : 'Clear filters'}
                      onClick={() => {
                        setNameFilter('')
                        setHostFilter('')
                        setStatusFilter('all')
                        setPage(1)
                        setSelectedHost('')
                      }}
                    >
                      ×
                    </button>
                  </td>
                  <td>
                    <input
                      type="search"
                      aria-label={vi ? 'Lọc đơn vị cấp' : 'Filter issuer'}
                      value={nameFilter}
                      onChange={(e) => {
                        setNameFilter(e.target.value)
                        setPage(1)
                      }}
                    />
                  </td>
                  <td>
                    <input
                      type="search"
                      aria-label={vi ? 'Lọc tên miền' : 'Filter domain'}
                      value={hostFilter}
                      onChange={(e) => {
                        setHostFilter(e.target.value)
                        setPage(1)
                      }}
                    />
                  </td>
                  <td>
                    <select
                      aria-label={vi ? 'Lọc trạng thái' : 'Filter status'}
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value)
                        setPage(1)
                      }}
                    >
                      <option value="all">{vi ? 'Tất cả' : 'All'}</option>
                      <option value="enabled">{vi ? 'Đang bật' : 'Enabled'}</option>
                      <option value="disabled">{vi ? 'Đã tắt' : 'Disabled'}</option>
                    </select>
                  </td>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={4} role="status">
                      {vi ? 'Đang tải nguồn…' : 'Loading sources…'}
                    </td>
                  </tr>
                ) : (
                  rows.map((source) => (
                    <tr
                      key={source.host}
                      className={source.host === selectedHost ? 'is-selected' : undefined}
                      onDoubleClick={() => {
                        if (!busy) {
                          setEditing(source)
                          setName(source.name)
                          setHost(source.host)
                          setEnabled(source.enabled)
                          focusEditor()
                        }
                      }}
                    >
                      <td>
                        <input
                          type="radio"
                          name="verification-source-row"
                          checked={source.host === selectedHost}
                          onChange={() => setSelectedHost(source.host)}
                          aria-label={`${vi ? 'Chọn' : 'Select'} ${source.name} · ${source.host}`}
                        />
                      </td>
                      <td>{source.name}</td>
                      <td>{source.host}</td>
                      <td>{source.enabled ? (vi ? 'Đang bật' : 'Enabled') : vi ? 'Đã tắt' : 'Disabled'}</td>
                    </tr>
                  ))
                )}
                {!loading && !rows.length && (
                  <tr>
                    <td colSpan={4}>{vi ? 'Không có nguồn phù hợp.' : 'No matching sources.'}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="sales-pagination">
            <span>
              {visible.length} {vi ? 'nguồn' : 'sources'} · {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={loading || currentPage <= 1}
              onClick={() => {
                setPage(currentPage - 1)
                setSelectedHost('')
              }}
            >
              {vi ? 'Trước' : 'Previous'}
            </button>
            <button
              type="button"
              disabled={loading || currentPage >= totalPages}
              onClick={() => {
                setPage(currentPage + 1)
                setSelectedHost('')
              }}
            >
              {vi ? 'Sau' : 'Next'}
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
