import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import FilterableTable from '../../../shared/components/tables/FilterableTable'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { suppliersApi } from '../../suppliers/api/suppliersApi'
import type { Supplier } from '../../suppliers/api/suppliersApi'
import { catalogApi, productName } from '../../catalog/api/catalogApi'
import type { Product } from '../../catalog/api/catalogApi'
import CodeLookup from '../../../shared/components/forms/CodeLookup'
import { tradeApi, tradeError, rfqStatus, quotationProgress } from '../api/tradeApi'
import { printRfq } from '../printing/printRfq'
import { useSupplierChat } from '../providers/SupplierChatProvider'
import { validateRfq, rfqErrorTab } from '../model/rfqValidation'
import type { Rfq, RfqDraft, RfqItem, RfqPage, RfqTerms } from '../api/tradeApi'
import { readBuyerOnboarding } from '../../onboarding/model/buyerOnboarding'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ListCount from '../../../shared/components/tables/ListCount'
import RfqFormDialog from '../components/RfqFormDialog'
import RfqResponseDeadline from '../components/RfqResponseDeadline'
import ConfirmDialog from '../../../shared/components/dialogs/ConfirmDialog'
import NoticeDialog from '../../../shared/components/dialogs/NoticeDialog'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import LocalizedDateTimeInput from '../../../shared/components/forms/LocalizedDateTimeInput'
import IncotermInput from '../components/inputs/IncotermInput'
import DapPlaceChoice from '../components/inputs/DapPlaceChoice'
import { changeIncotermLocation, hasSeparateDapPlace, initializeIncotermLocation } from '../model/incotermLocation'
import PaymentTermsInput from '../components/inputs/PaymentTermsInput'
import DeliveryMethodInput from '../components/inputs/DeliveryMethodInput'
import { parseCalendarDate } from '../../../shared/i18n/calendarDate'
import '../styles/sales.css'
import '../styles/rfq-document.css'
import '../styles/rfq-form.css'

type Row = RfqItem & { lineKey: string }
type FormState = Omit<RfqDraft, 'requestKey' | 'expectedVersion' | 'items'> & { items: Row[] }
const row = (item?: RfqItem): Row => ({
  name: '',
  quantity: 1,
  unit: 'kg',
  specifications: '',
  ...item,
  lineKey: randomUuid(),
})
const number = (d: Rfq) => d.number || `RFQ-${d.id}`
const localInput = (value?: string | null) => {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const paths = (seller: boolean, samples = false) =>
  `/${seller ? 'seller' : 'buyer'}/${samples && !seller ? 'samples' : 'requests'}`

function Field({
  title,
  size = 'standard',
  required = false,
  errorKey,
  children,
}: {
  title: string
  size?: string
  required?: boolean
  errorKey?: string
  children: ReactNode
}) {
  return (
    <label data-field-size={size} data-error-field={errorKey} data-required={required || undefined}>
      <span>{title}</span>
      {required && (
        <span className="rfq-required" aria-hidden="true">
          *
        </span>
      )}
      {children}
    </label>
  )
}

function useCommandKey() {
  const ref = useRef({ value: '', key: '' })
  return (value: unknown) => {
    const text = JSON.stringify(value)
    if (ref.current.value !== text || !ref.current.key) ref.current = { value: text, key: randomUuid() }
    return ref.current.key
  }
}

function RfqEditor({
  initial,
  copy = false,
  amend = false,
  sellerId = '',
  productId,
  sample = false,
  readOnly = false,
  viewActions,
  onSaved,
  onCancel,
}: {
  initial?: Rfq
  copy?: boolean
  amend?: boolean
  sellerId?: string
  productId?: string | null
  sample?: boolean
  readOnly?: boolean
  viewActions?: ReactNode
  onSaved: (value: Rfq) => void
  onCancel: () => void
}) {
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const initialVi = useRef(vi)
  const root = useRef<HTMLElement>(null)
  const attachmentInput = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const allowUnload = useRef(false)
  const [leaveRequest, setLeaveRequest] = useState<{ proceed: () => void } | null>(null)
  const [saved, setSaved] = useState<Rfq | undefined>(copy ? undefined : initial)
  const [draftCreatedAt] = useState(() => new Date().toISOString())
  const [form, setForm] = useState<FormState>(() => {
    const p = !readOnly && user ? readBuyerOnboarding(user).profile : null
    const terms: RfqTerms = {
      market: readOnly ? '' : p?.country && p.country !== 'VN' ? 'International' : 'Domestic',
      currency: p?.currency || '',
      destination: p?.deliveryAddress || p?.destination || '',
      neededOn: null,
      responseDeadline: null,
      deliveryMethod: '',
      paymentTerms: p?.paymentTerms || '',
      packaging: p?.packaging || '',
      sampleRequirements: p?.sampleRequirements || '',
      incoterm: '',
      incotermPlace: '',
      contactName: p?.contactName || (!readOnly ? user?.displayName : '') || '',
      contactEmail: p?.contactEmail || (!readOnly ? user?.email : '') || '',
      ...initial?.terms,
    }
    if (copy) terms.responseDeadline = null
    return {
      sellerId: initial?.sellerId || sellerId,
      kind: initial?.kind || (sample ? 'Sample' : 'Quotation'),
      subject: initial?.subject || '',
      message: initial?.message || '',
      terms: initializeIncotermLocation(terms),
      items: initial && (readOnly || initial.items.length) ? initial.items.map(row) : [row()],
      publishRevision: amend,
    }
  })
  const [separateDapPlace, setSeparateDapPlace] = useState(() => hasSeparateDapPlace(form.terms))
  const [supplierName, setSupplierName] = useState(initial?.sellerName || '')
  const [products, setProducts] = useState<Product[]>([])
  const [supplierQuery, setSupplierQuery] = useState('')
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pendingFiles, setPendingFiles] = useState<{ key: string; file: File }[]>([])
  const [deadlineInvalid, setDeadlineInvalid] = useState(false)
  const [tab, setTab] = useState('lines')
  const [selected, setSelected] = useState(0)
  const [confirmed, setConfirmed] = useState(false)
  const [focusTarget, setFocusTarget] = useState<{ key: string } | null>(null)
  const [validationNotice, setValidationNotice] = useState<{ key: string; message: string } | null>(null)
  const keyFor = useCommandKey()
  const pendingSubmit = useRef<{ form: string; document: Rfq; key: string; message: string } | null>(null)
  function focusError(key: string) {
    const targetTab = rfqErrorTab(key)
    if (targetTab) setTab(targetTab)
    setFocusTarget({ key })
  }
  useEffect(() => {
    if (!focusTarget) return
    const field = root.current?.querySelector(`[data-error-field="${focusTarget.key}"]`)
    const control = field?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      'input:not([aria-hidden="true"]), select, textarea',
    )
    if (control && !control.disabled) {
      control.focus({ preventScroll: true })
      control.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      setFocusTarget(null)
    }
  }, [focusTarget, tab])
  useEffect(() => {
    if (readOnly) return
    const guard = (e: BeforeUnloadEvent) => {
      if (!allowUnload.current) e.preventDefault()
    }
    window.addEventListener('beforeunload', guard)
    const linkGuard = (e: MouseEvent) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !(e.target instanceof Element)) return
      const link = e.target.closest<HTMLAnchorElement>('a[href]')
      if (!link || link.download || (link.target && link.target !== '_self')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (busy) return
      const destination = new URL(link.href)
      setLeaveRequest({
        proceed: () => {
          if (destination.origin === window.location.origin)
            navigate(destination.pathname + destination.search + destination.hash)
          else {
            allowUnload.current = true
            window.location.assign(destination.href)
          }
        },
      })
    }
    const dialog = root.current?.closest('dialog')
    const closeGuard = (event: Event) => {
      event.preventDefault()
      if (!busy) setLeaveRequest({ proceed: onCancel })
    }
    dialog?.addEventListener('rfq-request-close', closeGuard)
    document.addEventListener('click', linkGuard, true)
    return () => {
      window.removeEventListener('beforeunload', guard)
      document.removeEventListener('click', linkGuard, true)
      dialog?.removeEventListener('rfq-request-close', closeGuard)
    }
  }, [readOnly, busy, navigate, onCancel])
  useEffect(() => {
    if (readOnly || saved) return
    const c = new AbortController()
    const timer = setTimeout(() => {
      void suppliersApi
        .list(new URLSearchParams({ q: supplierQuery, pageSize: '24' }).toString(), c.signal)
        .then((r) => {
          if (!c.signal.aborted) setSuppliers(r.items)
        })
        .catch((e) => {
          if (!c.signal.aborted) setLoadError(tradeError(e, initialVi.current))
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      c.abort()
    }
  }, [readOnly, saved, supplierQuery, loadAttempt])
  useEffect(() => {
    if (readOnly || !form.sellerId) return
    const c = new AbortController()
    async function load() {
      setLoading(true)
      setLoadError('')
      setProducts([])
      try {
        const [seller, product] = await Promise.all([
          suppliersApi.detail(form.sellerId, c.signal),
          productId && !initial && form.sellerId === sellerId
            ? catalogApi.detail(productId, c.signal)
            : Promise.resolve(null),
        ])
        if (product && product.seller.id !== seller.id)
          throw new Error('Product does not belong to the selected supplier')
        if (c.signal.aborted) return
        setSupplierName(seller.displayName)
        if (product)
          setForm((current) => ({
            ...current,
            subject:
              current.subject ||
              `${current.kind === 'Sample' ? (initialVi.current ? 'Yêu cầu mẫu' : 'Sample request') : initialVi.current ? 'Yêu cầu báo giá' : 'Request for quotation'}: ${productName(product, initialVi.current ? 'vi' : 'en')}`.slice(
                0,
                200,
              ),
            items: [
              row({
                productId: product.id,
                name: productName(product, initialVi.current ? 'vi' : 'en'),
                quantity: current.kind === 'Sample' ? 1 : product.minQuantity,
                unit: product.unit,
                specifications: '',
              }),
            ],
          }))
        const all: Product[] = []
        let page = 1
        do {
          const r = await catalogApi.list(`sellerId=${form.sellerId}&pageSize=24&page=${page}`, c.signal)
          all.push(...r.items)
          if (page >= r.totalPages) break
          page++
        } while (page <= 40 && !c.signal.aborted)
        if (!c.signal.aborted) setProducts(all)
      } catch (e) {
        if (!c.signal.aborted) setLoadError(tradeError(e, initialVi.current))
      } finally {
        if (!c.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => c.abort()
  }, [form.sellerId, sellerId, productId, initial, loadAttempt, readOnly])
  const change = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setConfirmed(false)
  }
  const term = <K extends keyof RfqTerms>(key: K, value: RfqTerms[K]) => {
    if (key === 'incoterm' && value !== form.terms.incoterm) setSeparateDapPlace(false)
    setForm((f) => ({ ...f, terms: changeIncotermLocation(f.terms, { [key]: value }, separateDapPlace) }))
    setConfirmed(false)
  }
  const chooseDapPlace = (separate: boolean) => {
    setSeparateDapPlace(separate)
    if (!separate) setForm((f) => ({ ...f, terms: { ...f.terms, incotermPlace: f.terms.destination } }))
    setConfirmed(false)
  }
  const item = (index: number, values: Partial<Row>) =>
    change(
      'items',
      form.items.map((l, i) => (i === index ? { ...l, ...values } : l)),
    )
  function choose(index: number, value: string) {
    const p = products.find((p) => p.id === value)
    item(
      index,
      p
        ? {
            productId: p.id,
            name: productName(p, locale),
            quantity: form.kind === 'Sample' ? 1 : p.minQuantity,
            unit: p.unit,
          }
        : { productId: null, name: value },
    )
  }
  function move(delta: number) {
    const next = selected + delta
    if (next < 0 || next >= form.items.length) return
    const items = [...form.items]
    ;[items[selected], items[next]] = [items[next], items[selected]]
    change('items', items)
    setSelected(next)
  }
  function validate(send: boolean) {
    const nextErrors = validateRfq(form, {
      send,
      vi,
      confirmed,
      deadlineInvalid,
      sampleProductIds: products.filter((product) => product.content?.samplesAvailable).map((product) => product.id),
    })
    setErrors(nextErrors)
    const first = Object.keys(nextErrors)[0]
    if (first) setValidationNotice({ key: first, message: nextErrors[first] })
    return !first
  }

  async function save() {
    const send = true
    if (readOnly || busy || !validate(send)) return
    setBusy(true)
    setError('')
    try {
      if (send && !pendingFiles.length && pendingSubmit.current?.form === JSON.stringify(form)) {
        const p = pendingSubmit.current
        const result = await tradeApi.act(p.document.id, p.document.version, 'Submit', p.message, p.key)
        pendingSubmit.current = null
        onSaved(result)
        return
      }
      const body = {
        ...form,
        items: form.items.map(({ lineKey: _key, ...l }) => l),
        expectedVersion: saved?.version || '',
        requestKey: '',
      }
      body.requestKey = keyFor({ id: saved?.id, body })
      let result = await tradeApi.saveDraft(saved?.id || null, body)
      setSaved(result)
      if (pendingFiles.length) {
        try {
          for (const attachment of pendingFiles) {
            await tradeApi.upload(result.id, attachment.file)
            setPendingFiles((files) => files.filter((file) => file.key !== attachment.key))
          }
        } finally {
          // Uploads update the document version, including when only some succeed.
          result = await tradeApi.detail(result.id)
          setSaved(result)
        }
      }
      if (send && !amend) {
        const message = vi ? 'Đã kiểm tra và gửi yêu cầu báo giá.' : 'Reviewed and submitted the quotation request.'
        const key = keyFor({ id: result.id, version: result.version, action: 'Submit' })
        pendingSubmit.current = { form: JSON.stringify(form), document: result, key, message }
        result = await tradeApi.act(result.id, result.version, 'Submit', message, key)
        pendingSubmit.current = null
      }
      onSaved(result)
    } catch (e) {
      setError(tradeError(e, vi))
    } finally {
      setBusy(false)
    }
  }
  async function download(file: { id: string; name: string }) {
    if (!saved) return
    try {
      const blob = await tradeApi.download(saved.id, file.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.name
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setError(tradeError(e, vi))
    }
  }
  function selectFiles(files: File[]) {
    if (busy || readOnly || amend) return
    if ((saved?.files?.length || 0) + pendingFiles.length + files.length > 10) {
      setError(vi ? 'Tối đa 10 tệp đính kèm.' : 'A maximum of 10 attachments is allowed.')
      return
    }
    if (
      files.some(
        (file) =>
          !['application/pdf', 'image/png', 'image/jpeg'].includes(file.type) ||
          file.size <= 4 ||
          file.size > 5_000_000 ||
          file.name.length > 200,
      )
    ) {
      setError(
        vi
          ? 'Chọn tệp PDF, PNG hoặc JPEG hợp lệ, tối đa 5 MB/tệp và tên không quá 200 ký tự.'
          : 'Choose valid PDF, PNG or JPEG files up to 5 MB each, with names up to 200 characters.',
      )
      return
    }
    setPendingFiles((current) => [...current, ...files.map((file) => ({ key: randomUuid(), file }))])
    pendingSubmit.current = null
    setConfirmed(false)
    setError('')
  }
  const currentProducts = products.filter((p) => form.kind !== 'Sample' || p.content?.samplesAvailable)
  const tabs = [
    ['lines', vi ? 'Chi tiết' : 'Lines'],
    ['delivery', vi ? 'Thông tin giao hàng' : 'Delivery'],
    ['terms', vi ? 'Điều kiện & ghi chú' : 'Terms & notes'],
    ['files', vi ? 'Tệp đính kèm' : 'Attachments'],
  ]
  return (
    <article ref={root} className={`sales-document rfq-document-editor${readOnly ? ' is-readonly' : ''}`}>
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {loadError && (
        <ToastNotice variant="error">
          {loadError}
          <button type="button" onClick={() => setLoadAttempt((a) => a + 1)}>
            {vi ? 'Thử lại dữ liệu nguồn' : 'Retry source data'}
          </button>
        </ToastNotice>
      )}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!readOnly) void save()
        }}
      >
        <fieldset disabled={busy || readOnly} className="sales-fieldset">
          <div className="sales-header-fields">
            <Field title={vi ? 'Bên mua' : 'Buyer'} size="text">
              <input
                value={
                  (!readOnly && user ? readBuyerOnboarding(user).profile.companyName.trim() : '') ||
                  initial?.buyerName ||
                  user?.companyName ||
                  user?.displayName ||
                  ''
                }
                readOnly
              />
            </Field>
            <Field title={vi ? 'Ngày lập' : 'Document date'} size="short">
              <input value={new Date(saved?.createdAt || draftCreatedAt).toLocaleDateString(locale)} readOnly />
            </Field>
            <Field
              title={vi ? 'Nhà cung cấp' : 'Supplier'}
              size="text"
              required={!readOnly && !saved}
              errorKey="seller"
            >
              {readOnly || saved ? (
                <input value={supplierName} readOnly />
              ) : (
                <CodeLookup
                  id="rfq-supplier"
                  name="supplier"
                  value={form.sellerId || supplierName}
                  labelOnly
                  floatingPopup
                  required
                  invalid={!!errors.seller}
                  label={vi ? 'Nhà cung cấp' : 'Supplier'}
                  placeholder={vi ? 'Chọn nhà cung cấp' : 'Select a supplier'}
                  emptyLabel={vi ? 'Chưa chọn nhà cung cấp' : 'No supplier selected'}
                  lookupLabel={vi ? 'Tra cứu nhà cung cấp' : 'Look up supplier'}
                  noResults={vi ? 'Không tìm thấy nhà cung cấp.' : 'No suppliers found.'}
                  maxLength={200}
                  onSearchChange={setSupplierQuery}
                  choices={[
                    ...(form.sellerId ? [{ value: form.sellerId, code: form.sellerId, label: supplierName }] : []),
                    ...suppliers
                      .filter((s) => s.id !== form.sellerId)
                      .map((s) => ({ value: s.id, code: s.id, label: s.displayName })),
                  ]}
                  onChange={(value) => {
                    const supplier = suppliers.find((s) => s.id === value)
                    if (value === form.sellerId) return
                    change('sellerId', supplier?.id || '')
                    setSupplierName(supplier?.displayName || value)
                    if (supplier || form.sellerId) {
                      change('items', [row()])
                      setProducts([])
                      setSelected(0)
                      setLoading(false)
                      setLoadError('')
                    }
                  }}
                />
              )}
            </Field>
            <Field title={vi ? 'Trạng thái' : 'Status'}>
              <input
                value={amend ? (vi ? 'Đang lập điều chỉnh' : 'Amendment') : rfqStatus(saved?.status || 'Draft', vi)}
                readOnly
              />
            </Field>
            <Field title={vi ? 'Người liên hệ' : 'Contact'} size="text">
              <input
                value={form.terms.contactName || ''}
                maxLength={200}
                onChange={(e) => term('contactName', e.target.value)}
              />
            </Field>
            <Field title={vi ? 'Loại giao dịch' : 'Market'}>
              <select value={form.terms.market} onChange={(e) => term('market', e.target.value)}>
                {!form.terms.market && <option value="" />}
                <option value="Domestic">{vi ? 'Nội địa' : 'Domestic'}</option>
                <option value="International">{vi ? 'Quốc tế' : 'International'}</option>
              </select>
            </Field>
            <Field title="Email" errorKey="email">
              <input
                type="email"
                aria-invalid={!!errors.email}
                value={form.terms.contactEmail || ''}
                maxLength={200}
                onChange={(e) => term('contactEmail', e.target.value)}
              />
            </Field>
            <Field title={vi ? 'Tiền tệ đề nghị' : 'Requested currency'} size="short">
              <select value={form.terms.currency} onChange={(e) => term('currency', e.target.value)}>
                <option value="">{vi ? 'Theo đề xuất NCC' : 'Supplier proposal'}</option>
                {['VND', 'USD', 'EUR'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field title={vi ? 'Tiêu đề / Diễn giải' : 'Subject'} size="text" required={!readOnly} errorKey="subject">
              <input
                required={!readOnly}
                aria-invalid={!!errors.subject}
                value={form.subject}
                minLength={3}
                maxLength={200}
                onChange={(e) => change('subject', e.target.value)}
              />
            </Field>
            <Field title={vi ? 'Hạn nhận báo giá' : 'Response deadline'} errorKey="deadline">
              <LocalizedDateTimeInput
                invalid={deadlineInvalid || !!errors.deadline}
                value={localInput(form.terms.responseDeadline)}
                onInvalidChange={setDeadlineInvalid}
                onChange={(value) => term('responseDeadline', value ? new Date(value).toISOString() : null)}
              />
            </Field>
          </div>
        </fieldset>
        <div className="sales-tabs" role="tablist">
          {tabs.map(([key, title]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
              {title}
            </button>
          ))}
        </div>
        <div key={tab} className="rfq-tab-panel" role="tabpanel" aria-label={tabs.find(([key]) => key === tab)?.[1]}>
          <fieldset disabled={busy || readOnly} className="sales-fieldset">
            {tab === 'lines' && (
              <>
                {!readOnly && (
                  <div className="sales-line-tools">
                    <button
                      type="button"
                      disabled={form.items.length >= 20 || form.kind === 'Sample'}
                      onClick={() => {
                        change('items', [...form.items, row()])
                        setSelected(form.items.length)
                      }}
                    >
                      <OverviewIcon name="plus" size={15} />
                      {vi ? 'Thêm' : 'Add'}
                    </button>
                    <button type="button" disabled={selected <= 0} onClick={() => move(-1)}>
                      <OverviewIcon name="up" size={15} />
                      {vi ? 'Chuyển lên' : 'Move up'}
                    </button>
                    <button type="button" disabled={selected >= form.items.length - 1} onClick={() => move(1)}>
                      <OverviewIcon name="down" size={15} />
                      {vi ? 'Chuyển xuống' : 'Move down'}
                    </button>
                    <button
                      type="button"
                      disabled={form.items.length >= 20 || form.kind === 'Sample'}
                      onClick={() =>
                        change('items', [...form.items, { ...form.items[selected], lineKey: randomUuid() }])
                      }
                    >
                      <OverviewIcon name="copy" size={15} />
                      {vi ? 'Nhân dòng' : 'Duplicate line'}
                    </button>
                    <button
                      type="button"
                      disabled={form.items.length <= 1}
                      onClick={() => {
                        change(
                          'items',
                          form.items.filter((_, i) => i !== selected),
                        )
                        setSelected(0)
                      }}
                    >
                      <OverviewIcon name="trash" size={15} />
                      {vi ? 'Xóa dòng' : 'Remove line'}
                    </button>
                    {loading && <span role="status">{vi ? 'Đang tải danh mục…' : 'Loading catalog…'}</span>}
                  </div>
                )}
                <div className="rfq-item-fields">
                  <div className="rfq-item-columns" aria-hidden="true">
                    <span>STT</span>
                    <span>{vi ? 'Tên mặt hàng' : 'Item name'}</span>
                    <span>{vi ? 'Số lượng' : 'Quantity'}</span>
                    <span>{vi ? 'ĐVT' : 'Unit'}</span>
                    <span>{vi ? 'Quy cách / Chất lượng' : 'Specifications / Quality'}</span>
                  </div>
                  {form.items.map((l, i) => (
                    <section
                      key={l.lineKey}
                      className={`rfq-item-card${selected === i ? ' is-selected' : ''}`}
                      aria-label={`${vi ? 'Mặt hàng' : 'Item'} ${i + 1}`}
                    >
                      <h3>
                        {!readOnly && (
                          <input
                            type="radio"
                            name="rfq-line"
                            checked={selected === i}
                            onChange={() => setSelected(i)}
                            aria-label={`${vi ? 'Chọn dòng' : 'Select line'} ${i + 1}`}
                          />
                        )}
                        <span>{i + 1}</span>
                      </h3>
                      <Field
                        title={vi ? 'Tên mặt hàng' : 'Item name'}
                        size="text"
                        required={!readOnly}
                        errorKey={`item-name-${i}`}
                      >
                        {readOnly ? (
                          <input value={l.name} readOnly />
                        ) : (
                          <CodeLookup
                            id={`rfq-product-${i}`}
                            name={`product-${i}`}
                            value={l.productId || l.name}
                            onChange={(v) => choose(i, v)}
                            labelOnly
                            floatingPopup
                            required
                            invalid={!!errors[`item-name-${i}`]}
                            minLength={2}
                            maxLength={200}
                            label={vi ? 'Hàng hóa' : 'Item'}
                            placeholder={vi ? 'Chọn hoặc nhập tên hàng' : 'Select or enter an item'}
                            emptyLabel={vi ? 'Chưa chọn mặt hàng' : 'No item selected'}
                            lookupLabel={vi ? 'Tra cứu mặt hàng' : 'Look up item'}
                            noResults={
                              vi
                                ? 'Không có gợi ý. Có thể nhập tên hàng riêng.'
                                : 'No suggestions. Enter a custom item name.'
                            }
                            choices={currentProducts.map((p) => ({
                              value: p.id,
                              code: p.id,
                              label: productName(p, locale),
                            }))}
                          />
                        )}
                      </Field>
                      <Field
                        title={vi ? 'Số lượng' : 'Quantity'}
                        size="short"
                        required={!readOnly}
                        errorKey={`item-quantity-${i}`}
                      >
                        <input
                          required={!readOnly}
                          aria-invalid={!!errors[`item-quantity-${i}`]}
                          aria-label={`${vi ? 'Số lượng' : 'Quantity'} ${i + 1}`}
                          type="number"
                          min="0"
                          step="0.001"
                          value={l.quantity}
                          onChange={(e) => item(i, { quantity: Number(e.target.value) })}
                        />
                      </Field>
                      <Field title={vi ? 'Đơn vị tính' : 'Unit'}>
                        <select value={l.unit} onChange={(e) => item(i, { unit: e.target.value })}>
                          {!l.unit && <option value="" />}
                          {['kg', 'tons', 'containers', 'pieces', 'boxes'].map((u) => (
                            <option key={u} value={u}>
                              {vi ? { tons: 'Tấn', containers: 'Container', pieces: 'Cái', boxes: 'Thùng' }[u] || u : u}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field title={vi ? 'Quy cách / Chất lượng' : 'Specifications / Quality'} size="text">
                        <textarea
                          value={l.specifications}
                          maxLength={1000}
                          onChange={(e) => item(i, { specifications: e.target.value })}
                        />
                      </Field>
                    </section>
                  ))}
                </div>
              </>
            )}
            {tab === 'delivery' && (
              <div className="sales-tab-content rfq-terms-fields">
                <Field
                  title={
                    form.terms.incoterm === 'DAP' && !separateDapPlace
                      ? vi
                        ? 'Nơi nhận hàng / Địa điểm DAP'
                        : 'Destination / DAP place'
                      : vi
                        ? 'Nơi nhận hàng / Cảng'
                        : 'Delivery destination'
                  }
                  size="text"
                  required={!readOnly}
                  errorKey="destination"
                >
                  <input
                    required={!readOnly}
                    aria-invalid={!!errors.destination}
                    value={form.terms.destination}
                    maxLength={500}
                    onChange={(e) => term('destination', e.target.value)}
                  />
                </Field>
                <Field title={vi ? 'Hình thức giao hàng đề nghị' : 'Requested delivery method'}>
                  <DeliveryMethodInput
                    value={form.terms.deliveryMethod || ''}
                    onChange={(value) => term('deliveryMethod', value)}
                    readOnly={readOnly}
                  />
                </Field>
                <Field title={vi ? 'Ngày cần hàng' : 'Required delivery date'} size="short">
                  <LocalizedDateInput
                    id="rfq-needed-on"
                    dayFirst
                    value={form.terms.neededOn || ''}
                    onChange={(value) => term('neededOn', value || null)}
                  />
                </Field>
                <Field title={vi ? 'Đóng gói' : 'Packaging'} size="text">
                  <textarea
                    value={form.terms.packaging}
                    maxLength={1000}
                    onChange={(e) => term('packaging', e.target.value)}
                  />
                </Field>
                {form.terms.market === 'International' && (
                  <>
                    <Field title="Incoterms® 2020">
                      <IncotermInput
                        value={form.terms.incoterm || ''}
                        onChange={(value) => term('incoterm', value)}
                        readOnly={readOnly}
                        supplierProposal
                      />
                    </Field>
                    {form.terms.incoterm === 'DAP' && !readOnly && (
                      <DapPlaceChoice separate={separateDapPlace} onChange={chooseDapPlace} />
                    )}
                    {(form.terms.incoterm !== 'DAP' || separateDapPlace) && (
                      <Field
                        title={vi ? 'Địa điểm Incoterm' : 'Incoterm named place'}
                        size="text"
                        required={!readOnly && !!form.terms.incoterm}
                        errorKey="incotermPlace"
                      >
                        <input
                          required={!readOnly && !!form.terms.incoterm}
                          aria-invalid={!!errors.incotermPlace}
                          value={form.terms.incotermPlace || ''}
                          maxLength={300}
                          onChange={(e) => term('incotermPlace', e.target.value)}
                        />
                      </Field>
                    )}
                  </>
                )}
              </div>
            )}
            {tab === 'terms' && (
              <div className="sales-tab-content rfq-terms-fields">
                <Field title={vi ? 'Điều kiện thanh toán đề nghị' : 'Requested payment terms'} size="text">
                  <PaymentTermsInput
                    value={form.terms.paymentTerms}
                    onChange={(value) => term('paymentTerms', value)}
                    readOnly={readOnly}
                  />
                </Field>
                <Field
                  title={vi ? 'Nội dung nhu cầu / Ghi chú' : 'Request / Notes'}
                  size="text"
                  required={!readOnly}
                  errorKey="message"
                >
                  <textarea
                    required={!readOnly}
                    aria-invalid={!!errors.message}
                    value={form.message}
                    minLength={10}
                    maxLength={3000}
                    onChange={(e) => change('message', e.target.value)}
                  />
                </Field>
                <Field title={vi ? 'Yêu cầu chất lượng / Kiểm nghiệm' : 'Quality / Testing requirements'} size="text">
                  <textarea
                    value={form.terms.sampleRequirements}
                    maxLength={1000}
                    onChange={(e) => term('sampleRequirements', e.target.value)}
                  />
                </Field>
              </div>
            )}
          </fieldset>
          {tab === 'files' && (
            <div className="sales-tab-content rfq-attachments">
              <div className="rfq-attachment-toolbar">
                <span>
                  {vi ? 'PDF, PNG, JPEG · Tối đa 5 MB/tệp · 10 tệp' : 'PDF, PNG, JPEG · Up to 5 MB/file · 10 files'}
                </span>
                {!readOnly && !amend && (!saved || saved.status === 'Draft') && (
                  <>
                    <input
                      ref={attachmentInput}
                      hidden
                      aria-label={vi ? 'Chọn tệp đính kèm' : 'Choose attachments'}
                      type="file"
                      multiple
                      accept="application/pdf,image/png,image/jpeg"
                      disabled={busy || (saved?.files?.length || 0) + pendingFiles.length >= 10}
                      onChange={(event) => {
                        selectFiles(Array.from(event.target.files || []))
                        event.target.value = ''
                      }}
                    />
                    <button
                      type="button"
                      disabled={busy || (saved?.files?.length || 0) + pendingFiles.length >= 10}
                      onClick={() => attachmentInput.current?.click()}
                    >
                      <OverviewIcon name="plus" size={15} />
                      {vi ? 'Thêm tệp' : 'Add files'}
                    </button>
                  </>
                )}
              </div>
              <div className="rfq-attachment-list">
                <FilterableTable vi={vi} searchableColumns={[0]}>
                  <caption className="rfq-visually-hidden">{vi ? 'Tệp đính kèm' : 'Attachments'}</caption>
                  <colgroup>
                    <col />
                    <col className="rfq-attachment-size-column" />
                    <col className="rfq-attachment-action-column" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">{vi ? 'Tên tệp' : 'File name'}</th>
                      <th scope="col">{vi ? 'Dung lượng' : 'Size'}</th>
                      <th scope="col">
                        <span className="rfq-visually-hidden">{vi ? 'Thao tác' : 'Actions'}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {saved?.files?.map((file) => (
                      <tr key={file.id}>
                        <td>
                          <div className="rfq-attachment-name">
                            <OverviewIcon name="document" size={16} />
                            <button
                              type="button"
                              title={file.name}
                              onClick={() => {
                                void download(file)
                              }}
                            >
                              {file.name}
                            </button>
                          </div>
                        </td>
                        <td>—</td>
                        <td />
                      </tr>
                    ))}
                    {pendingFiles.map((attachment) => (
                      <tr key={attachment.key}>
                        <td>
                          <div className="rfq-attachment-name">
                            <OverviewIcon name="document" size={16} />
                            <span title={attachment.file.name}>{attachment.file.name}</span>
                          </div>
                        </td>
                        <td>{(attachment.file.size / 1_000_000).toFixed(2)} MB</td>
                        <td>
                          <button
                            className="rfq-attachment-remove"
                            type="button"
                            disabled={busy}
                            aria-label={`${vi ? 'Bỏ tệp' : 'Remove file'} ${attachment.file.name}`}
                            onClick={() => {
                              setPendingFiles((files) => files.filter((file) => file.key !== attachment.key))
                              setConfirmed(false)
                            }}
                          >
                            <OverviewIcon name="trash" size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!saved?.files?.length && !pendingFiles.length && (
                      <tr>
                        <td className="rfq-attachment-empty" colSpan={3}>
                          {vi ? 'Chưa có tệp đính kèm' : 'No attachments yet'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </FilterableTable>
              </div>
              {pendingFiles.length > 0 && (
                <p className="rfq-attachment-note" role="status">
                  {busy
                    ? vi
                      ? 'Đang tải tệp…'
                      : 'Uploading files…'
                    : vi
                      ? 'Tệp sẽ được tải lên và gửi cùng yêu cầu.'
                      : 'Files will upload and be shared with the supplier when you send the request.'}
                </p>
              )}
              {!readOnly && amend && (
                <p>
                  {vi
                    ? 'Tệp đã gửi được giữ nguyên trong bản điều chỉnh.'
                    : 'Published attachments are retained in the amendment.'}
                </p>
              )}
            </div>
          )}
        </div>
        {!readOnly && (
          <fieldset disabled={busy} className="sales-fieldset">
            <div className="rfq-review-confirm">
              <label className="sales-check" data-error-field="confirm">
                <input
                  type="checkbox"
                  required
                  aria-invalid={!!errors.confirm}
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                <span className="rfq-confirm-required" aria-hidden="true">
                  *
                </span>
                {amend
                  ? vi
                    ? 'Tôi đã kiểm tra bản điều chỉnh; nhà cung cấp phải xác nhận lại báo giá theo nội dung mới.'
                    : 'I reviewed the amendment; supplier quotations must be reconfirmed.'
                  : vi
                    ? 'Tôi đã kiểm tra hàng hóa, số lượng, nơi nhận và điều kiện đề nghị trước khi gửi.'
                    : 'I reviewed items, quantities, destination and requested terms before submission.'}
              </label>
            </div>
            <footer className="sales-totals">
              <span>
                {form.items.length} {vi ? 'dòng hàng' : 'lines'} ·{' '}
                {vi ? 'Yêu cầu chưa có giá bán' : 'Request without sales prices'}
              </span>
              <div className="sales-footer-actions">
                <button type="submit" data-tone="primary" disabled={loading || busy}>
                  {busy
                    ? '…'
                    : amend
                      ? vi
                        ? 'Phát hành điều chỉnh'
                        : 'Publish amendment'
                      : vi
                        ? 'Gửi yêu cầu'
                        : 'Send request'}
                </button>
                <button type="button" onClick={() => setLeaveRequest({ proceed: onCancel })}>
                  {vi ? 'Hủy' : 'Cancel'}
                </button>
              </div>
            </footer>
          </fieldset>
        )}
        {readOnly && viewActions && <footer className="sales-totals rfq-view-actions">{viewActions}</footer>}
      </form>
      {validationNotice && (
        <NoticeDialog
          message={validationNotice.message}
          onAcknowledge={() => {
            const key = validationNotice.key
            setValidationNotice(null)
            focusError(key)
          }}
        />
      )}
      {leaveRequest && (
        <ConfirmDialog
          title={vi ? 'Bỏ thay đổi?' : 'Discard changes?'}
          message={vi ? 'Bạn có thay đổi chưa lưu.' : 'You have unsaved changes.'}
          confirmLabel={vi ? 'Bỏ thay đổi và đóng' : 'Discard and close'}
          onCancel={() => setLeaveRequest(null)}
          onConfirm={() => {
            const proceed = leaveRequest.proceed
            setLeaveRequest(null)
            proceed()
          }}
        />
      )}
    </article>
  )
}

export function NewRfqPage() {
  return <RfqsPage workspace="buyer" creating />
}

function RfqCreateForm({ onSaved, onCancel }: { onSaved: (value: Rfq) => void; onCancel: () => void }) {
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

function RfqDocument({ value, onChanged, base }: { value: Rfq; onChanged: (r: Rfq) => void; base: string }) {
  const { openChat } = useSupplierChat()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const actions = value.allowedActions || []
  const canEdit = value.kind !== 'Sample' && actions.includes('Edit')
  const canAmend = value.kind !== 'Sample' && actions.includes('Amend')
  const [editor, setEditor] = useState<'edit' | 'amend' | null>(params.get('edit') === '1' && canEdit ? 'edit' : null)
  const [openedAt] = useState(() => Date.now())
  const [confirmClose, setConfirmClose] = useState(false)
  const [closing, setClosing] = useState(false)
  const [closeError, setCloseError] = useState('')
  const closeKey = useRef(randomUuid())
  async function stopReceiving() {
    if (closing) return
    setConfirmClose(false)
    setClosing(true)
    setCloseError('')
    try {
      onChanged(
        await tradeApi.act(
          value.id,
          value.version,
          'Close',
          vi ? 'Bên mua ngừng nhận báo giá.' : 'Buyer stopped receiving quotations.',
          closeKey.current,
        ),
      )
    } catch (error) {
      setCloseError(tradeError(error, vi))
    } finally {
      setClosing(false)
    }
  }
  if (editor)
    return (
      <RfqEditor
        initial={value}
        amend={editor === 'amend'}
        onSaved={(r) => {
          setEditor(null)
          void navigate(`${base}/${r.id}`, { replace: true })
          onChanged(r)
        }}
        onCancel={() => {
          setEditor(null)
          void navigate(`${base}/${value.id}`, { replace: true })
        }}
      />
    )
  return (
    <>
      {closeError && <ToastNotice variant="error">{closeError}</ToastNotice>}
      {value.kind !== 'Sample' && (
        <p className="sales-notice">
          {quotationProgress(value, vi)}
          {value.quotationId && (
            <>
              {' '}
              ·{' '}
              <Link to={`/${value.isBuyer ? 'buyer' : 'seller'}/sales/${value.quotationId}`}>
                {vi ? 'Xem báo giá' : 'View quotation'}
              </Link>
            </>
          )}
        </p>
      )}
      {confirmClose && (
        <ConfirmDialog
          title={vi ? 'Ngừng nhận báo giá?' : 'Stop receiving quotations?'}
          message={
            vi
              ? 'Nhà cung cấp sẽ không thể gửi báo giá mới hoặc bản điều chỉnh. Báo giá đã gửi còn hiệu lực vẫn có thể được lựa chọn.'
              : 'The supplier will no longer be able to send quotations or revisions. Existing valid quotations can still be selected.'
          }
          confirmLabel={vi ? 'Ngừng nhận báo giá' : 'Stop receiving quotations'}
          cancelLabel={vi ? 'Quay lại' : 'Go back'}
          onCancel={() => setConfirmClose(false)}
          onConfirm={() => {
            void stopReceiving()
          }}
        />
      )}
      {value.terms?.responseDeadline && Date.parse(value.terms.responseDeadline) <= openedAt && (
        <p className="sales-notice">
          {vi
            ? 'Đã hết hạn nhận báo giá mới. Báo giá đã gửi vẫn giữ hiệu lực riêng; Buyer có thể điều chỉnh/gia hạn RFQ nếu chưa có cam kết.'
            : 'The response window has closed. Existing quotations retain their own validity; the buyer may amend/extend an uncommitted RFQ.'}
        </p>
      )}
      {!value.terms && (
        <p className="sales-notice">
          {vi
            ? 'Phiếu lịch sử: điều kiện nằm trong nội dung gốc. Hệ thống không tự suy diễn thành điều khoản đã chốt.'
            : 'Legacy record: requested terms remain in the original text and are not inferred as agreed terms.'}
        </p>
      )}
      <RfqEditor
        key={`${value.id}-${value.version}`}
        initial={value}
        readOnly
        onSaved={onChanged}
        onCancel={() => {
          void navigate(base)
        }}
        viewActions={
          <>
            <button
              type="button"
              onClick={() =>
                openChat(
                  value.isBuyer
                    ? { sellerId: value.sellerId, label: value.sellerName }
                    : { rfqId: value.id, label: value.buyerName },
                )
              }
            >
              <OverviewIcon name="chat" size={16} />
              {vi ? 'Trao đổi' : 'Chat'}
            </button>
            {!value.isBuyer && value.kind !== 'Sample' && actions.includes('CreateQuotation') && (
              <button
                type="button"
                onClick={() => {
                  void navigate(`/seller/sales?rfq=${encodeURIComponent(value.id)}`)
                }}
              >
                <OverviewIcon name="document" size={16} />
                {vi ? 'Lập báo giá' : 'Create quotation'}
              </button>
            )}
            <button
              type="button"
              disabled={!value.isBuyer || value.kind === 'Sample'}
              onClick={() => {
                void navigate('/buyer/rfqs/new')
              }}
            >
              {vi ? 'Mới' : 'New'}
            </button>
            <button
              type="button"
              disabled={!canEdit && !canAmend}
              onClick={() => setEditor(canEdit ? 'edit' : 'amend')}
            >
              {vi ? 'Sửa' : 'Edit'}
            </button>
            {value.isBuyer && value.kind !== 'Sample' && actions.includes('Close') && (
              <button type="button" disabled={closing} onClick={() => setConfirmClose(true)}>
                {closing ? '…' : vi ? 'Ngừng nhận báo giá' : 'Stop receiving quotations'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void navigate(base)
              }}
            >
              {vi ? 'Đóng cửa sổ' : 'Close window'}
            </button>
          </>
        }
      />
    </>
  )
}

export default function RfqsPage({
  workspace = false,
  samples = false,
  creating = false,
}: {
  workspace?: boolean | 'buyer'
  samples?: boolean
  creating?: boolean
}) {
  const { id } = useParams()
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const navigate = useNavigate()
  const seller = workspace === true || (!workspace && !!user?.roles.includes('Seller'))
  const base = paths(seller, samples)
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [columns, setColumns] = useState({ number: '', partner: '', subject: '', item: '', currency: '' })
  const [dates, setDates] = useState(() => {
    const today = new Date()
    const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
    return { from: `${month}-01`, to: `${month}-${String(today.getDate()).padStart(2, '0')}` }
  })
  const [status, setStatus] = useState('')
  const [searchDraft, setSearchDraft] = useState(() => ({ ...dates, status: '' }))
  const [searchFormKey, setSearchFormKey] = useState(0)
  const searchDialog = useRef<HTMLDialogElement>(null)
  const [detailError, setDetailError] = useState('')
  const [printError, setPrintError] = useState('')
  const [loading, setLoading] = useState(false)
  const [list, setList] = useState<RfqPage | null>(null)
  const [detail, setDetail] = useState<Rfq | null>(null)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState('')
  useEffect(() => {
    const c = new AbortController()
    setError('')
    setSelected('')
    setLoading(true)
    const timer = window.setTimeout(() => {
      const from = dates.from ? new Date(`${dates.from}T00:00:00`) : null
      const before = dates.to ? new Date(`${dates.to}T00:00:00`) : null
      if (before) before.setDate(before.getDate() + 1)
      const task = tradeApi
        .list(page, c.signal, {
          kind: samples ? 'Sample' : 'Quotation',
          ...columns,
          status,
          createdFrom: from?.toISOString(),
          createdBefore: before?.toISOString(),
        })
        .then((r) => {
          if (!c.signal.aborted) setList(r)
        })
      void task
        .catch((e) => {
          if (!c.signal.aborted) setError(tradeError(e, vi))
        })
        .finally(() => {
          if (!c.signal.aborted) setLoading(false)
        })
    }, 300)
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [page, columns, dates, status, samples, attempt, vi, user?.id])
  useEffect(() => {
    setDetail(null)
    setDetailError('')
    if (!id) return
    const controller = new AbortController()
    void tradeApi
      .detail(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setDetail(value)
      })
      .catch((error) => {
        if (!controller.signal.aborted) setDetailError(tradeError(error, vi))
      })
    return () => controller.abort()
  }, [id, vi, user?.id, attempt])
  const chosen = !loading && !error ? list?.items.find((r) => r.id === selected) : undefined
  const canCreateQuotation =
    !!chosen && !chosen.isBuyer && chosen.kind !== 'Sample' && !!chosen.allowedActions?.includes('CreateQuotation')
  function printSelected() {
    if (!chosen) return
    setPrintError(
      printRfq(chosen, vi) ? '' : vi ? 'Cho phép mở cửa sổ để in phiếu.' : 'Allow the print window to open.',
    )
  }
  const hasFilters = !!status || !!dates.from || !!dates.to || Object.values(columns).some((value) => value.trim())
  function columnInput(key: keyof typeof columns, label: string) {
    return (
      <input
        type="search"
        aria-label={label}
        maxLength={200}
        value={columns[key]}
        onChange={(event) => {
          setColumns((previous) => ({ ...previous, [key]: event.target.value }))
          setPage(1)
          setSelected('')
        }}
      />
    )
  }
  return (
    <div className="sales-page rfq-document-page list-page">
      <header className="sales-heading">
        <h1>
          <OverviewIcon name="request" size={22} />
          {vi ? (seller ? 'Bán hàng (RFQ)' : 'Mua hàng (RFQ)') : seller ? 'Sales (RFQ)' : 'Purchasing / Requests'}
        </h1>
      </header>
      <dialog ref={searchDialog} className="list-search-dialog" aria-labelledby="rfq-search-title">
        <form
          noValidate
          onInput={(event) => {
            if (event.target instanceof HTMLInputElement) event.target.setCustomValidity('')
          }}
          onSubmit={(event) => {
            event.preventDefault()
            event.currentTarget.querySelectorAll('input').forEach((input) => input.setCustomValidity(''))
            for (const field of ['from', 'to']) {
              const input = event.currentTarget.querySelector<HTMLInputElement>(`#rfq-search-${field}`)!
              if (input.value.trim() && !parseCalendarDate(input.value, 'vi')) {
                input.setCustomValidity(
                  vi ? 'Nhập ngày hợp lệ theo định dạng dd/mm/yyyy.' : 'Enter a valid date as dd/mm/yyyy.',
                )
                input.reportValidity()
                return
              }
            }
            if (searchDraft.from && searchDraft.to && searchDraft.from > searchDraft.to) {
              const input = event.currentTarget.querySelector<HTMLInputElement>('#rfq-search-to')!
              input.setCustomValidity(
                vi ? 'Đến ngày phải bằng hoặc sau từ ngày.' : 'To date must be on or after from date.',
              )
              input.reportValidity()
              return
            }
            setStatus(searchDraft.status)
            setDates({ from: searchDraft.from, to: searchDraft.to })
            setPage(1)
            setSelected('')
            searchDialog.current?.close()
          }}
        >
          <header>
            <OverviewIcon name="document" size={22} />
            <h2 id="rfq-search-title">{vi ? 'Điều kiện tìm yêu cầu báo giá' : 'Search quotation requests'}</h2>
          </header>
          <div className="list-search-fields" key={searchFormKey}>
            <label htmlFor="rfq-search-from">
              <span>{vi ? 'Từ ngày' : 'From date'}</span>
              <LocalizedDateInput
                id="rfq-search-from"
                dayFirst
                value={searchDraft.from}
                max={searchDraft.to || undefined}
                onChange={(from) => setSearchDraft((previous) => ({ ...previous, from }))}
              />
            </label>
            <label htmlFor="rfq-search-to">
              <span>{vi ? 'Đến ngày' : 'To date'}</span>
              <LocalizedDateInput
                id="rfq-search-to"
                dayFirst
                value={searchDraft.to}
                min={searchDraft.from || undefined}
                onChange={(to) => setSearchDraft((previous) => ({ ...previous, to }))}
              />
            </label>
            <label>
              <span>{vi ? 'Trạng thái' : 'Status'}</span>
              <select
                value={searchDraft.status}
                onChange={(event) => setSearchDraft((previous) => ({ ...previous, status: event.target.value }))}
              >
                <option value="">{vi ? 'Tất cả trạng thái' : 'All statuses'}</option>
                {['Draft', 'Open', 'Submitted', 'Responded', 'Closed', 'Declined', 'Cancelled', 'Completed'].map(
                  (value) => (
                    <option key={value} value={value}>
                      {rfqStatus(value, vi)}
                    </option>
                  ),
                )}
              </select>
            </label>
          </div>
          <footer>
            <button
              type="button"
              onClick={() => {
                setSearchDraft({ from: '', to: '', status: '' })
                setSearchFormKey((value) => value + 1)
                searchDialog.current?.querySelectorAll('input').forEach((input) => input.setCustomValidity(''))
              }}
            >
              {vi ? 'Xóa điều kiện' : 'Clear conditions'}
            </button>
            <button type="submit" data-tone="primary">
              <OverviewIcon name="search" size={16} />
              {vi ? 'Tìm' : 'Search'}
            </button>
            <button type="button" onClick={() => searchDialog.current?.close()}>
              {vi ? 'Hủy' : 'Cancel'}
            </button>
          </footer>
        </form>
      </dialog>
      {error && (
        <ToastNotice variant="error">
          {error}
          <button type="button" onClick={() => setAttempt((a) => a + 1)}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </ToastNotice>
      )}
      {printError && <ToastNotice variant="error">{printError}</ToastNotice>}
      <section className="sales-register">
        <div className="sales-toolbar">
          {!seller && !samples && (
            <Link to="/buyer/rfqs/new" data-tone="primary">
              <OverviewIcon name="plus" size={16} />
              {vi ? 'Mới' : 'New'}
            </Link>
          )}
          <button
            type="button"
            disabled={!chosen}
            onClick={() => {
              if (chosen) void navigate(`${base}/${chosen.id}`)
            }}
          >
            <OverviewIcon name="eye" size={16} />
            {vi ? 'Xem' : 'View'}
          </button>
          {seller && !samples && (
            <button
              type="button"
              disabled={!canCreateQuotation}
              onClick={() => {
                if (chosen && canCreateQuotation) void navigate(`/seller/sales?rfq=${encodeURIComponent(chosen.id)}`)
              }}
            >
              <OverviewIcon name="document" size={16} />
              {vi ? 'Lập báo giá' : 'Create quotation'}
            </button>
          )}
          {!seller && !samples && (
            <>
              <button
                type="button"
                disabled={!chosen || chosen.status !== 'Draft'}
                onClick={() => {
                  if (chosen) void navigate(`${base}/${chosen.id}?edit=1`)
                }}
              >
                <OverviewIcon name="edit" size={16} />
                {vi ? 'Sửa' : 'Edit'}
              </button>
              <button
                type="button"
                disabled={!chosen}
                onClick={() => {
                  if (chosen) void navigate(`/buyer/rfqs/new?copy=${chosen.id}`)
                }}
              >
                <OverviewIcon name="document" size={16} />
                {vi ? 'Chép dữ liệu' : 'Copy'}
              </button>
            </>
          )}
          <button type="button" disabled={!chosen} onClick={printSelected}>
            <OverviewIcon name="print" size={16} />
            {vi ? 'In' : 'Print'}
          </button>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => {
              setSearchDraft({ ...dates, status })
              setSearchFormKey((value) => value + 1)
              searchDialog.current?.showModal()
            }}
          >
            <OverviewIcon name="search" size={16} />
            {vi ? 'Tìm' : 'Search'}
          </button>
          <ListCount total={list?.totalCount} shown={list?.items.length} />
          <button type="button" onClick={() => setAttempt((a) => a + 1)}>
            <OverviewIcon name="refresh" size={16} />
            {vi ? 'Tải lại' : 'Reload'}
          </button>
        </div>
        {list && (
          <>
            <div className="sales-grid" aria-busy={loading}>
              <table>
                <thead>
                  <tr>
                    <th scope="col" aria-label={vi ? 'Chọn phiếu' : 'Select request'} />
                    <th scope="col">{vi ? 'Ngày' : 'Date'}</th>
                    <th scope="col" className="rfq-number-column">
                      {vi ? 'Số phiếu' : 'Number'}
                    </th>
                    <th scope="col">{vi ? 'Đối tác' : 'Counterparty'}</th>
                    <th scope="col">{vi ? 'Tiêu đề / Diễn giải' : 'Subject / Description'}</th>
                    <th scope="col">{vi ? 'Ngoại tệ' : 'Currency'}</th>
                    <th scope="col">{vi ? 'Trạng thái' : 'Status'}</th>
                    {!samples && <th scope="col">{vi ? 'Báo giá' : 'Quotation'}</th>}
                    <th scope="col">{vi ? 'Hạn phản hồi' : 'Response deadline'}</th>
                  </tr>
                  <tr className="list-column-filters">
                    <td>
                      {hasFilters ? (
                        <button
                          type="button"
                          className="list-clear-filters"
                          aria-label={vi ? 'Xóa bộ lọc' : 'Clear filters'}
                          onClick={() => {
                            setColumns({ number: '', partner: '', subject: '', item: '', currency: '' })
                            setDates({ from: '', to: '' })
                            setStatus('')
                            setPage(1)
                            setSelected('')
                          }}
                        >
                          <OverviewIcon name="close" size={15} />
                        </button>
                      ) : (
                        <span aria-hidden="true">*</span>
                      )}
                    </td>
                    <td />
                    <td className="rfq-number-filter">
                      {columnInput('number', vi ? 'Tìm số phiếu' : 'Search number')}
                    </td>
                    <td>{columnInput('partner', vi ? 'Tìm đối tác' : 'Search counterparty')}</td>
                    <td>{columnInput('subject', vi ? 'Tìm tiêu đề / diễn giải' : 'Search subject / description')}</td>
                    <td>
                      <select
                        aria-label={vi ? 'Lọc ngoại tệ' : 'Filter currency'}
                        value={columns.currency}
                        onChange={(event) => {
                          setColumns((current) => ({ ...current, currency: event.target.value }))
                          setPage(1)
                          setSelected('')
                        }}
                      >
                        <option value="">{vi ? 'Tất cả' : 'All'}</option>
                        {['VND', 'USD', 'EUR'].map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        aria-label={vi ? 'Lọc trạng thái' : 'Filter status'}
                        value={status}
                        onChange={(event) => {
                          setStatus(event.target.value)
                          setPage(1)
                          setSelected('')
                        }}
                      >
                        <option value="">{vi ? 'Tất cả' : 'All'}</option>
                        {[
                          'Draft',
                          'Open',
                          'Submitted',
                          'Responded',
                          'Closed',
                          'Declined',
                          'Cancelled',
                          'Completed',
                        ].map((value) => (
                          <option key={value} value={value}>
                            {rfqStatus(value, vi)}
                          </option>
                        ))}
                      </select>
                    </td>
                    {!samples && <td />}
                    <td />
                  </tr>
                </thead>
                <tbody>
                  {list.items.map((r) => (
                    <tr
                      key={r.id}
                      className={selected === r.id ? 'is-selected' : undefined}
                      onDoubleClick={() => {
                        void navigate(`${base}/${r.id}`)
                      }}
                    >
                      <td>
                        <input
                          type="radio"
                          name="rfq-document"
                          checked={selected === r.id}
                          onChange={() => setSelected(r.id)}
                          aria-label={`${vi ? 'Chọn' : 'Select'} ${number(r)}`}
                        />
                      </td>
                      <td>{r.createdAt ? new Date(r.createdAt).toLocaleDateString(locale) : ''}</td>
                      <td>
                        <Link to={`${base}/${r.id}`}>{r.number || ''}</Link>
                      </td>
                      <td>{r.isBuyer ? r.sellerName : r.buyerName}</td>
                      <td>{r.subject}</td>
                      <td>{r.terms?.currency || ''}</td>
                      <td>{rfqStatus(r.status, vi)}</td>
                      {!samples && (
                        <td>
                          {r.quotationId ? (
                            <Link to={`/${r.isBuyer ? 'buyer' : 'seller'}/sales/${r.quotationId}`}>
                              {quotationProgress(r, vi)}
                            </Link>
                          ) : (
                            quotationProgress(r, vi)
                          )}
                        </td>
                      )}
                      <td>
                        <RfqResponseDeadline value={r.terms?.responseDeadline} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {list.items.length === 0 && (
              <p>{vi ? 'Không có chứng từ phù hợp với điều kiện lọc.' : 'No documents match the filters.'}</p>
            )}
            <div className="sales-pagination">
              <span>
                {list.totalCount} {vi ? 'chứng từ' : 'documents'} · {page} / {Math.max(1, list.totalPages)}
              </span>
              <button disabled={loading || page <= 1} onClick={() => setPage((p) => p - 1)}>
                {vi ? 'Trước' : 'Previous'}
              </button>
              <button disabled={loading || page >= list.totalPages} onClick={() => setPage((p) => p + 1)}>
                {vi ? 'Sau' : 'Next'}
              </button>
            </div>
          </>
        )}
      </section>
      {(creating || id) && (
        <RfqFormDialog
          title={
            creating
              ? vi
                ? 'Thêm yêu cầu báo giá'
                : 'New quotation request'
              : vi
                ? 'Yêu cầu báo giá'
                : 'Quotation request'
          }
          onClose={() => {
            void navigate(base)
          }}
        >
          {creating ? (
            <RfqCreateForm
              onSaved={(value) => {
                setDetail(value)
                setAttempt((current) => current + 1)
                void navigate(`${base}/${value.id}`, { replace: true })
              }}
              onCancel={() => {
                void navigate(base)
              }}
            />
          ) : detail && detail.id === id ? (
            <RfqDocument
              key={`${detail.id}-${detail.version}`}
              value={detail}
              onChanged={(value) => {
                setDetail(value)
                setAttempt((current) => current + 1)
              }}
              base={paths(seller, detail.kind === 'Sample')}
            />
          ) : detailError ? (
            <ToastNotice variant="error">
              {detailError}
              <button type="button" onClick={() => setAttempt((current) => current + 1)}>
                {vi ? 'Thử lại' : 'Retry'}
              </button>
            </ToastNotice>
          ) : (
            <p className="rfq-loading" role="status">
              {vi ? 'Đang tải phiếu…' : 'Loading request…'}
            </p>
          )}
        </RfqFormDialog>
      )}
      {!error && !list && (
        <p className="rfq-loading" role="status">
          {vi ? 'Đang tải chứng từ…' : 'Loading documents…'}
        </p>
      )}
    </div>
  )
}
