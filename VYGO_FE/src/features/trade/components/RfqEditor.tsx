import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { suppliersApi } from '../../suppliers/api/suppliersApi'
import type { Supplier } from '../../suppliers/api/suppliersApi'
import { catalogApi, productName } from '../../catalog/api/catalogApi'
import type { Product } from '../../catalog/api/catalogApi'
import RfqLinesTab from './RfqLinesTab'
import { tradeApi, tradeError, rfqStatus } from '../api/tradeApi'
import { validateRfq, rfqErrorTab } from '../model/rfqValidation'
import type { Rfq, RfqTerms } from '../api/tradeApi'
import { readBuyerOnboarding } from '../../onboarding/model/buyerOnboarding'
import ConfirmDialog from '../../../shared/components/dialogs/ConfirmDialog'
import NoticeDialog from '../../../shared/components/dialogs/NoticeDialog'
import RfqHeaderFields from './RfqHeaderFields'
import { RfqDeliveryTab, RfqTermsTab } from './RfqTermsTabs'
import RfqAttachmentsTab from './RfqAttachmentsTab'
import { changeIncotermLocation, hasSeparateDapPlace, initializeIncotermLocation } from '../model/incotermLocation'
import { rfqRow } from '../model/rfqForm'
import type { RfqFormState, RfqRow } from '../model/rfqForm'
import { MAX_ATTACHMENTS, isInvalidAttachment } from '../model/attachmentRules'
import { useCommandKey } from '../hooks/useCommandKey'
import { useRfqLeaveGuard } from '../hooks/useRfqLeaveGuard'
export default function RfqEditor({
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
  const navigate = useNavigate()
  const [saved, setSaved] = useState<Rfq | undefined>(copy ? undefined : initial)
  const [draftCreatedAt] = useState(() => new Date().toISOString())
  const [form, setForm] = useState<RfqFormState>(() => {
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
      items: initial && (readOnly || initial.items.length) ? initial.items.map(rfqRow) : [rfqRow()],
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
  const { leaveRequest, setLeaveRequest } = useRfqLeaveGuard(root, readOnly, busy, navigate, onCancel)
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
              rfqRow({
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
  const change = <K extends keyof RfqFormState>(key: K, value: RfqFormState[K]) => {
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
  const item = (index: number, values: Partial<RfqRow>) =>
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
    if ((saved?.files?.length || 0) + pendingFiles.length + files.length > MAX_ATTACHMENTS) {
      setError(vi ? 'Tối đa 10 tệp đính kèm.' : 'A maximum of 10 attachments is allowed.')
      return
    }
    if (files.some(isInvalidAttachment)) {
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
          <RfqHeaderFields
            vi={vi}
            readOnly={readOnly}
            supplierLocked={readOnly || !!saved}
            buyerName={
              (!readOnly && user ? readBuyerOnboarding(user).profile.companyName.trim() : '') ||
              initial?.buyerName ||
              user?.companyName ||
              user?.displayName ||
              ''
            }
            documentDate={new Date(saved?.createdAt || draftCreatedAt).toLocaleDateString(locale)}
            statusLabel={amend ? (vi ? 'Đang lập điều chỉnh' : 'Amendment') : rfqStatus(saved?.status || 'Draft', vi)}
            sellerId={form.sellerId}
            supplierName={supplierName}
            suppliers={suppliers}
            subject={form.subject}
            terms={form.terms}
            errors={errors}
            deadlineInvalid={deadlineInvalid}
            onDeadlineInvalidChange={setDeadlineInvalid}
            onSupplierSearch={setSupplierQuery}
            onSupplierChange={(value) => {
              const supplier = suppliers.find((s) => s.id === value)
              if (value === form.sellerId) return
              change('sellerId', supplier?.id || '')
              setSupplierName(supplier?.displayName || value)
              if (supplier || form.sellerId) {
                change('items', [rfqRow()])
                setProducts([])
                setSelected(0)
                setLoading(false)
                setLoadError('')
              }
            }}
            onSubjectChange={(value) => change('subject', value)}
            onTerm={term}
          />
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
              <RfqLinesTab
                items={form.items}
                sample={form.kind === 'Sample'}
                readOnly={readOnly}
                loading={loading}
                selected={selected}
                onSelect={setSelected}
                errors={errors}
                products={currentProducts}
                vi={vi}
                locale={locale}
                onAdd={() => {
                  change('items', [...form.items, rfqRow()])
                  setSelected(form.items.length)
                }}
                onMove={move}
                onDuplicate={() => change('items', [...form.items, { ...form.items[selected], lineKey: randomUuid() }])}
                onRemove={() => {
                  change(
                    'items',
                    form.items.filter((_, i) => i !== selected),
                  )
                  setSelected(0)
                }}
                onChooseProduct={choose}
                onItemChange={item}
              />
            )}
            {tab === 'delivery' && (
              <RfqDeliveryTab
                terms={form.terms}
                readOnly={readOnly}
                errors={errors}
                separateDapPlace={separateDapPlace}
                vi={vi}
                onTerm={term}
                onChooseDapPlace={chooseDapPlace}
              />
            )}
            {tab === 'terms' && (
              <RfqTermsTab
                terms={form.terms}
                message={form.message}
                readOnly={readOnly}
                errors={errors}
                vi={vi}
                onTerm={term}
                onMessageChange={(value) => change('message', value)}
              />
            )}
          </fieldset>
          {tab === 'files' && (
            <RfqAttachmentsTab
              saved={saved}
              pendingFiles={pendingFiles}
              busy={busy}
              readOnly={readOnly}
              amend={amend}
              vi={vi}
              onSelect={selectFiles}
              onDownload={(file) => {
                void download(file)
              }}
              onRemovePending={(key) => {
                setPendingFiles((files) => files.filter((file) => file.key !== key))
                setConfirmed(false)
              }}
            />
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
