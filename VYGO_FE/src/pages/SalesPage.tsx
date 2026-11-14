import { useSupplierChat } from '../features/trade/SupplierChatProvider'
import SalesActionDialog from '../features/trade/SalesActionDialog'
import SalesHistory from '../features/trade/SalesHistory'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import { useLocale } from '../shared/i18n/LocaleProvider'
import { tradeApi } from '../features/trade/tradeApi'
import { salesApi, salesKinds, kindLabel, stateLabel, actionLabel, salesError, isCash } from '../features/trade/salesApi'
import type { SalesDoc, SalesInput, SalesKind, SalesLine, SalesTeam, SalesAllocation } from '../features/trade/salesApi'
import { printSales } from '../features/trade/printSales'
import { SalesAllocationEditor } from '../features/trade/SalesAllocationEditor'
import { SalesQuoteSources } from '../features/trade/SalesQuoteSources'
import { SalesFlowPanel } from '../features/trade/SalesFlowPanel'
import CommissionPanel from '../features/trade/CommissionPanel'
import SalesAttachments from '../features/trade/SalesAttachments'
import type { PendingSalesFile } from '../features/trade/SalesAttachments'
import { actionTone } from '../features/trade/actionTone'
import { quotationPreview } from '../features/trade/quotationPreview'
import QuotationRfqInput from '../features/trade/QuotationRfqInput'
import { quotationErrorTab, validateQuotation } from '../features/trade/quotationValidation'
import OverviewIcon from '../shared/components/OverviewIcon'
import ListCount from '../shared/components/ListCount'
import RfqFormDialog from '../shared/components/RfqFormDialog'
import LocalizedDateTimeInput from '../shared/components/LocalizedDateTimeInput'
import LocalizedDateInput from '../shared/components/LocalizedDateInput'
import IncotermInput from '../shared/components/IncotermInput'
import DapPlaceChoice from '../shared/components/DapPlaceChoice'
import { changeIncotermLocation, hasSeparateDapPlace, initializeIncotermLocation } from '../features/trade/incotermLocation'
import PaymentTermsInput from '../shared/components/PaymentTermsInput'
import TaxTreatmentInput from '../shared/components/TaxTreatmentInput'
import { selectedTax } from '../features/trade/taxCatalogue'
import NoticeDialog from '../shared/components/NoticeDialog'
import ConfirmDialog from '../shared/components/ConfirmDialog'
import DeliveryMethodInput from '../shared/components/DeliveryMethodInput'
import './sales.css'
import './rfq-form.css'
import './quotation-form.css'

function SalesDocumentFrame({ modal, title, onClose, children }: { modal: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return modal ? <RfqFormDialog className="quotation-form-dialog" title={title} onClose={onClose}>{children}</RfqFormDialog> : <>{children}</>
}

const emptyLine = (): Partial<SalesLine> => ({ name: '', unit: 'kg', quantity: 1, unitPrice: 0, discountRate: 0, taxCode: '', taxTreatment: 'Unspecified', taxRate: 0, specifications: '', lot: '', warehouse: '', acceptedQuantity: 0, rejectedQuantity: 0 })
const unitLabel = (unit: string, vi: boolean) => vi ? ({ kg: 'kg', tons: 'Tấn', containers: 'Container', pieces: 'Cái', boxes: 'Thùng' } as Record<string, string>)[unit] ?? unit : unit
function draft(d?: SalesDoc, kind?: SalesKind): SalesInput {
  const cash = isCash(kind ?? d?.kind ?? 'Quotation')
  return { exchangeRate: d?.exchangeRate ?? null, exchangeRateDate: d?.exchangeRateDate ?? null, exchangeRateSource: d?.exchangeRateSource ?? '', additionalSourceIds: kind ? [] : d?.sources?.filter(s => s.id !== d.sourceId).map(s => s.id) ?? [], relatedReturnId: kind ? null : d?.relatedReturnId, allocations: kind === 'Payment' && d?.kind === 'Invoice' ? [{ invoiceId: d.id, number: d.number, amount: d.outstanding ?? Math.max(0, d.total - d.paid) }] : kind ? [] : d?.allocations ?? [], requestKey: crypto.randomUUID(), expectedVersion: kind ? '' : d?.version ?? '', kind: kind ?? d?.kind ?? 'Quotation', rfqId: d?.rfqId ?? '', sourceId: kind ? d?.id ?? null : d?.sourceId ?? null,
    market: d?.market ?? 'Domestic', currency: d?.currency ?? 'VND', validUntil: d?.validUntil ?? new Date(Date.now() + 7 * 86400000).toISOString(), neededOn: d?.neededOn ?? null,
    destination: d?.destination ?? '', deliveryMethod: d?.deliveryMethod ?? '', incoterm: d?.incoterm ?? '', incotermPlace: d?.incotermPlace ?? '', paymentTerms: d?.paymentTerms ?? '', packaging: d?.packaging ?? '', notes: d?.notes ?? '', internalNotes: kind ? '' : d?.internalNotes ?? '',
    actionMessage: kind ? '' : [...d?.events ?? []].reverse().find(event => ['Create', 'Save', 'Revise'].includes(event.action))?.message ?? '',
    externalReference: kind ? '' : d?.externalReference ?? '', issuer: kind ? '' : d?.issuer ?? '', documentDiscount: cash ? 0 : d?.documentDiscount ?? 0, fee: cash ? 0 : d?.fee ?? 0, feeTaxRate: d?.feeTaxRate ?? 0,
    paidAmount: kind === 'Payment' && d ? d.money?.outstanding ?? d.outstanding ?? Math.max(0, d.total - d.paid) : kind === 'Advance' && d ? d.total : kind === 'Refund' && d ? d.paidAmount - (d.refunded ?? 0) : d?.paidAmount ?? 0, approvalMode: d?.approvalMode ?? 'Sequential',
    approverIds: kind ? [] : [...new Set(d?.approvals.filter(x => x.round === 0).map(x => x.userId) ?? [])],
    lines: cash ? [] : d?.lines.map(l => ({ ...l, id: undefined, sourceLineId: kind ? l.id : l.sourceLineId, acceptedQuantity: ['Receipt', 'Inspection'].includes(kind ?? '') ? l.quantity : l.acceptedQuantity, rejectedQuantity: kind ? 0 : l.rejectedQuantity })) ?? [emptyLine()] }
}
const dayTime = (iso: string | null) => { if (!iso) return ''; const date = new Date(iso); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }

export default function SalesPage() {
  const { openChat } = useSupplierChat()
  const { id } = useParams(); const [params] = useSearchParams(); const { user } = useAuth(); const { locale } = useLocale(); const vi = locale === 'vi'
  const base = user?.roles.includes('Seller') ? '/seller/sales' : '/buyer/sales'; const navigate = useNavigate()
  const [kind, setKind] = useState('Order'); const [advanced, setAdvanced] = useState(false); const [state, setState] = useState(''); const [query, setQuery] = useState(''); const [page, setPage] = useState(1)
  const [data, setData] = useState<Awaited<ReturnType<typeof salesApi.list>> | null>(null); const [doc, setDoc] = useState<SalesDoc | null>(null)
  const [editInput, setInput] = useState<SalesInput | null>(null); const [editing, setEditing] = useState(false)
  const directNewQuotation = !id && params.get('new') === 'quotation' && !!user?.roles.includes('Seller')
  const readOnlyQuotation = !editing && !directNewQuotation && !params.get('rfq') && !params.get('source') && doc?.kind === 'Quotation'
  const input = readOnlyQuotation && doc ? draft(doc) : editInput
  const [tab, setTab] = useState('lines')
  const [separateDapPlace, setSeparateDapPlace] = useState(false)
  const beginInput = (value: SalesInput) => {
    setSendConsent(false); setSeparateDapPlace(hasSeparateDapPlace(value)); setInput(initializeIncotermLocation(value))
  }
  const [team, setTeam] = useState<SalesTeam[]>([]); const [teamView, setTeamView] = useState(false); const [email, setEmail] = useState(''); const [teamRole, setTeamRole] = useState('Operator')
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [attempt, setAttempt] = useState(0)
  const [action, setAction] = useState(''); const [message, setMessage] = useState(''); const [consent, setConsent] = useState(false); const [holdId, setHoldId] = useState('')
  const [sendConsent, setSendConsent] = useState(false)
  const [allocationDraft, setAllocationDraft] = useState<SalesAllocation[]>([])
  const [shared, setShared] = useState(true)
  const [pendingFiles, setPendingFiles] = useState<PendingSalesFile[]>([])
  const [uploadingFile, setUploadingFile] = useState('')
  const pendingSaved = useRef<{ id: string; fingerprint: string } | null>(null)
  const [selected, setSelected] = useState('')
  const [selectedLine, setSelectedLine] = useState(0)
  const [deadlineInvalid, setDeadlineInvalid] = useState(false)
  const [quotationErrors, setQuotationErrors] = useState<Record<string, string>>({})
  const [validationNotice, setValidationNotice] = useState<{ key: string; message: string } | null>(null)
  const [leaveRequest, setLeaveRequest] = useState<{ proceed: () => void } | null>(null)
  const allowUnload = useRef(false)
  const documentForm = useRef<HTMLFormElement>(null)
  const [draftDate] = useState(() => new Date())
  const [reservedNumber, setReservedNumber] = useState('')
  const [rfqChangeId, setRfqChangeId] = useState('')
  const numberKeys = useRef(new Map<string, string>())
  const [validityDates, setValidityDates] = useState({ from: '', to: '' })
  const [searchDates, setSearchDates] = useState({ from: '', to: '' })
  const [searchError, setSearchError] = useState('')
  const [searchFormKey, setSearchFormKey] = useState(0)
  const searchDialog = useRef<HTMLDialogElement>(null)
  const [parties, setParties] = useState({ buyer: '', seller: '' })
  const command = useRef({ body: '', key: crypto.randomUUID() })
  const viRef = useRef(vi)
  useEffect(() => { viRef.current = vi }, [vi])
  const rfqId = params.get('rfq'); const sourceId = params.get('source'); const newKind = params.get('kind') as SalesKind | null
  const isNew = !!rfqId || !!sourceId || directNewQuotation
  const editRequested = params.get('edit') === '1'
  const keyFor = (body: unknown) => { const value = JSON.stringify(body); if (command.current.body !== value) command.current = { body: value, key: crypto.randomUUID() }; return command.current.key }
  const money = (value: number, currency = doc?.currency ?? input?.currency ?? 'VND') => new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value)
  useEffect(() => {
    pendingSaved.current = null; setPendingFiles([]); setUploadingFile('')
    const c = new AbortController(); setError(''); setDoc(null); setData(null); setInput(null); setEditing(false); setTab('lines'); setAction(''); setSelected(''); setSelectedLine(0)
    const load = async () => {
      if (id) { const value = await salesApi.get(id, c.signal); if (c.signal.aborted) return; setDoc(value); if (editRequested && value.allowedActions.includes('Edit')) { beginInput(draft(value)); setEditing(true) } else if (value.kind === 'Order') setTab('flow') }
      else if (sourceId && newKind && salesKinds.includes(newKind)) {
        const source = await salesApi.get(sourceId, c.signal); const value = draft(source, newKind)
        if (!isCash(newKind)) {
          const available = await salesApi.sourceLines(sourceId, newKind, c.signal)
          value.lines = value.lines.map(l => { const quantity = available.find(a => a.lineId === l.sourceLineId)?.available ?? 0; return { ...l, quantity, acceptedQuantity: ['Receipt', 'Inspection'].includes(newKind) ? quantity : 0 } }).filter(l => l.quantity > 0)
        }
        if (!c.signal.aborted) { setDoc(source); beginInput(value); setEditing(true) }
      }
      else if (directNewQuotation) {
        setReservedNumber(''); setParties({ buyer: '', seller: user?.displayName ?? '' })
        beginInput(draft()); setEditing(true)
      }
      else if (rfqId) {
        const rfq = await tradeApi.detail(rfqId, c.signal)
        if (rfq.quotationId) {
          if (!c.signal.aborted) void navigate(`${base}/${rfq.quotationId}`, { replace: true })
          return
        }
        const value = draft(); value.rfqId = rfq.id
        const reservationKey = numberKeys.current.get(rfq.id) ?? crypto.randomUUID()
        numberKeys.current.set(rfq.id, reservationKey)
        const reservation = await salesApi.reserveQuotationNumber(rfq.id, reservationKey, c.signal)
        value.numberReservationKey = reservation.requestKey
        if (!c.signal.aborted) setReservedNumber(reservation.number)
        if (!c.signal.aborted) setParties({ buyer: rfq.buyerName, seller: rfq.sellerName })
        value.market = rfq.terms?.market ?? 'Domestic'; value.currency = rfq.terms?.currency || 'VND'; value.destination = rfq.terms?.destination ?? ''; value.paymentTerms = rfq.terms?.paymentTerms ?? ''; value.packaging = rfq.terms?.packaging ?? ''; value.neededOn = rfq.terms?.neededOn ?? null
        value.incoterm = rfq.terms?.incoterm ?? ''; value.incotermPlace = rfq.terms?.incotermPlace ?? ''
        value.deliveryMethod = rfq.terms?.deliveryMethod ?? ''
        value.lines = rfq.items.map(l => ({ ...emptyLine(), ...l })); if (!c.signal.aborted) { beginInput(value); setEditing(true) }
      } else {
        const from = validityDates.from ? new Date(`${validityDates.from}T00:00:00`) : null
        const before = validityDates.to ? new Date(`${validityDates.to}T00:00:00`) : null
        if (before) before.setDate(before.getDate() + 1)
        const list = await salesApi.list(kind, state, query, page, c.signal, undefined, { from: from?.toISOString(), before: before?.toISOString() })
        if (!c.signal.aborted) setData(list)
      }
    }
    void load().catch(e => { if (!c.signal.aborted) setError(salesError(e, viRef.current)) })
    return () => c.abort()
  }, [id, rfqId, sourceId, newKind, kind, state, query, page, attempt, editRequested, directNewQuotation, validityDates])
  useEffect(() => { const c = new AbortController(); void salesApi.team(c.signal).then(setTeam).catch(e => { if (!c.signal.aborted) setError(salesError(e, vi)) }); return () => c.abort() }, [attempt, vi])
  useEffect(() => {
    if (!editing) return
    const prevent = (e: BeforeUnloadEvent) => { if (!allowUnload.current) e.preventDefault() }; window.addEventListener('beforeunload', prevent)
    const leave = (e: MouseEvent) => {
      const anchor = e.target instanceof Element ? e.target.closest('a[href]') : null
      if (!(anchor instanceof HTMLAnchorElement) || anchor.download || anchor.target === '_blank' || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || anchor.href === location.href) return
      e.preventDefault(); e.stopPropagation()
      if (busy) return
      const destination = new URL(anchor.href)
      setLeaveRequest({ proceed: () => {
        if (destination.origin === window.location.origin) void navigate(destination.pathname + destination.search + destination.hash)
        else { allowUnload.current = true; window.location.assign(destination.href) }
      } })
    }
    document.addEventListener('click', leave, true)
    return () => { window.removeEventListener('beforeunload', prevent); document.removeEventListener('click', leave, true) }
  }, [editing, busy, navigate])
  function requestLeave(proceed: () => void) {
    if (busy) return
    if (editing) setLeaveRequest({ proceed })
    else proceed()
  }
  function discardChanges() {
    setEditing(false); setInput(null); setPendingFiles([]); pendingSaved.current = null
    setQuotationErrors({}); setValidationNotice(null); setDeadlineInvalid(false)
  }
  const update = <K extends keyof SalesInput>(key: K, value: SalesInput[K]) => {
    if (readOnlyQuotation) return
    if (key === 'incoterm' && value !== input?.incoterm) setSeparateDapPlace(false)
    setInput(current => current ? changeIncotermLocation(current, { [key]: value }, separateDapPlace) : current)
    setQuotationErrors(current => { const next = { ...current }; delete next[key]; return next })
  }
  const chooseDapPlace = (separate: boolean) => {
    setSeparateDapPlace(separate)
    if (!separate) setInput(current => current ? { ...current, incotermPlace: current.destination } : current)
    setQuotationErrors(current => { const next = { ...current }; delete next.incotermPlace; return next })
  }
  const line = (index: number, key: keyof SalesLine, value: unknown) => { if (readOnlyQuotation) return; setInput(current => current ? { ...current, lines: current.lines.map((l, i) => i === index ? { ...l, [key]: value } : l) } : current); setQuotationErrors(current => { const next = { ...current }; delete next[`lines.${index}.${key}`]; return next }) }
  useEffect(() => {
    documentForm.current?.querySelectorAll<HTMLElement>('[data-quotation-field]').forEach(wrapper => {
      const control = wrapper.querySelector('input:not([aria-hidden="true"]), select, textarea')
      control?.setAttribute('aria-invalid', String(!!quotationErrors[wrapper.dataset.quotationField ?? '']))
      control?.setAttribute('aria-required', String(!!wrapper.querySelector(':scope > .quotation-required')))
    })
  }, [quotationErrors, tab, editing])
  async function save(e: FormEvent) {
    e.preventDefault(); if (!editing || !input || busy) return
    const submitter = (e.nativeEvent as SubmitEvent).submitter
    const sendQuotation = input.kind === 'Quotation' && submitter instanceof HTMLButtonElement && submitter.value === 'send'
    if (sendQuotation && !sendConsent) return
    if (directNewQuotation && !input.rfqId) { setError(vi ? 'Chọn RFQ nguồn để lập báo giá.' : 'Choose a source RFQ to create the quotation.'); return }
    if (input.kind === 'Quotation' && !checkQuotation(input)) return
    if (input.kind === 'Quotation' && deadlineInvalid) { setError(vi ? 'Nhập hạn xác nhận hợp lệ theo định dạng dd/mm/yyyy HH:mm.' : 'Enter a valid confirmation deadline as dd/mm/yyyy HH:mm.'); return }
    setBusy(true); setError('')
    let sending = false
    try {
      const fingerprint = JSON.stringify(input)
      const previous = pendingSaved.current ? await salesApi.get(pendingSaved.current.id) : null
      const body = { ...input, expectedVersion: previous?.version ?? input.expectedVersion }
      let value = previous && pendingSaved.current?.fingerprint === fingerprint ? previous
        : await salesApi.save(previous?.id ?? (isNew ? null : doc?.id ?? null), { ...body, requestKey: keyFor(body) })
      pendingSaved.current = { id: value.id, fingerprint }; setDoc(value)
      const persistedIds = new Set(value.files.map(file => file.id))
      setPendingFiles(current => current.filter(entry => !persistedIds.has(entry.id)))
      for (const entry of pendingFiles.filter(entry => !persistedIds.has(entry.id))) {
        setUploadingFile(entry.id)
        const file = await salesApi.upload(value.id, entry.file, entry.shared, entry.id)
        setPendingFiles(current => current.filter(pending => pending.id !== entry.id))
        setDoc(current => current?.id === value.id ? { ...current, files: [...current.files.filter(existing => existing.id !== file.id), file] } : current)
      }
      if (pendingFiles.length) value = await salesApi.get(value.id)
      if (sendQuotation && value.state !== 'Published') {
        sending = true
        const actionMessage = input.actionMessage ?? ''
        value = await salesApi.act(value, 'SendQuote', actionMessage, keyFor({ id: value.id, version: value.version, action: 'SendQuote', message: actionMessage }))
      }
      pendingSaved.current = null; setEditing(false); setInput(null); setDoc(value)
      if (value.kind === 'Order') setTab('flow')
      if (value.id !== id) void navigate(`${base}/${value.id}`)
    }
    catch (e) {
      if (pendingSaved.current) {
        try {
          const saved = await salesApi.get(pendingSaved.current.id); setDoc(saved)
          const uploadedIds = new Set(saved.files.map(file => file.id))
          setPendingFiles(current => current.filter(entry => !uploadedIds.has(entry.id)))
        } catch { /* Retain the saved ID and upload keys so the next attempt can safely resume. */ }
        if (!sending) setTab('files')
        setError((sending
          ? (vi ? 'Đã lưu nháp nhưng chưa gửi được báo giá. Bạn có thể bấm Gửi báo giá để thử lại. ' : 'The draft is saved, but sending failed. Select Send quotation to retry. ')
          : (vi ? 'Phiếu đã được lưu. Chưa tải xong tệp đính kèm; bấm Lưu để thử lại các tệp còn lại. ' : 'The document is saved. Attachment uploads are incomplete; save again to retry the remaining files. ')) + salesError(e, vi))
      } else setError(salesError(e, vi))
    } finally { setUploadingFile(''); setBusy(false) }
  }
  function selectAttachments(files: File[]) {
    if (busy || !files.length) return
    if ((!isNew || pendingSaved.current ? doc?.files.length ?? 0 : 0) + pendingFiles.length + files.length > 10) {
      setError(vi ? 'Tối đa 10 tệp đính kèm.' : 'A maximum of 10 attachments is allowed.'); return
    }
    if (files.some(file => !['application/pdf', 'image/png', 'image/jpeg'].includes(file.type) || file.size <= 4 || file.size > 5_000_000 || file.name.length > 200)) {
      setError(vi ? 'Chọn tệp PDF, PNG hoặc JPEG hợp lệ, tối đa 5 MB/tệp, tên tối đa 200 ký tự.' : 'Choose valid PDF, PNG or JPEG files up to 5 MB each, with names up to 200 characters.'); return
    }
    if (!editing && doc) { beginInput(draft(doc)); setEditing(true) }
    setPendingFiles(current => [...current, ...files.map(file => ({ id: crypto.randomUUID(), file, shared: !!doc?.isBuyer || shared }))])
    setError('')
  }
  async function removeAttachment(file: { id: string }) {
    if (!doc || busy) return
    setBusy(true); setError('')
    try {
      const updated = await salesApi.deleteFile(doc.id, file.id); setDoc(updated)
      setInput(current => current ? { ...current, expectedVersion: updated.version } : current)
    } catch (e) { setError(salesError(e, vi)) } finally { setBusy(false) }
  }
  function chooseAction(name: string) {
    if (!doc) return
    if (name === 'Revise' && doc.kind === 'Quotation' && !doc.isBuyer) {
      if (busy) return
      setBusy(true); setError('')
      void salesApi.act(doc, 'Revise', '', keyFor({ id: doc.id, version: doc.version, action: 'Revise', message: '' }))
        .then(value => { void navigate(`${base}/${value.id}?edit=1`) })
        .catch(error => setError(salesError(error, vi))).finally(() => setBusy(false))
      return
    }
    if (doc.kind === 'Quotation' && ['Submit', 'SendQuote', 'Publish'].includes(name)) {
      const value = draft(doc)
      if (!checkQuotation(value)) { beginInput(value); setEditing(true); return }
    }
    if (name === 'AttachEvidence') { setTab('files'); return }
    if (name === 'Edit') { beginInput(draft(doc)); setEditing(true); return }
    if (name.startsWith('Create:')) { void navigate(`${base}?source=${doc.id}&kind=${name.slice(7)}`); return }
    setAction(name); setAllocationDraft([]); setMessage(name === 'SendQuote' ? draft(doc).actionMessage ?? '' : ''); setConsent(false); setError(''); setHoldId(doc.holds.find(h => h.active)?.id ?? '')
  }
  async function act(e: FormEvent) {
    e.preventDefault(); if (!doc || busy || !consent) return; setBusy(true); setError('')
    try { const result = action === 'Allocate' ? await salesApi.allocate(doc, allocationDraft, keyFor({ id: doc.id, version: doc.version, allocationDraft })) : await salesApi.act(doc, action, message, keyFor({ id: doc.id, version: doc.version, action, message, holdId }), holdId || undefined); setAction(''); setDoc(result); if (result.id !== doc.id) void navigate(`${base}/${result.id}`) }
    catch (e) { setError(salesError(e, vi)) } finally { setBusy(false) }
  }
  async function download(file: { id: string; name: string }) {
    if (!doc) return
    try { const blob = await salesApi.download(doc.id, file.id); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000) } catch (e) { setError(salesError(e, vi)) }
  }
  const field = (label: string, key: keyof SalesInput, type = 'text', size = 'standard') => <label data-field-size={size}><span>{label}</span>{quoteControl(String(key), <input type={type} readOnly={!!lockedPrice && ['paymentTerms', 'deliveryMethod', 'packaging', 'incoterm', 'incotermPlace', 'documentDiscount', 'fee', 'feeTaxRate'].includes(key)} value={String(input?.[key] ?? '')} onChange={e => update(key, type === 'number' ? Number(e.target.value) as never : e.target.value as never)} step={type === 'number' ? '0.000001' : undefined} min={type === 'number' ? 0 : undefined} />, ['destination'].includes(key) || key === 'incotermPlace' && !!input?.incoterm)}</label>
  const lockedPrice = editing && input?.kind === 'Order' && doc?.isBuyer && !doc.sellerEditingProposal
  const lineValues = editing ? input?.lines ?? [] : doc?.lines ?? []
  const currentKind = editing ? input?.kind ?? kind : doc?.kind ?? kind
  const quotationDialog = currentKind === 'Quotation' && (!!id || isNew)
  const documentDialog = quotationDialog || currentKind === 'Order' && (!!id || isNew)
  const buyerOrder = currentKind === 'Order' && (doc?.isBuyer ?? !user?.roles.includes('Seller'))
  const showFormControls = editing || readOnlyQuotation
  const showSeparateDapPlace = readOnlyQuotation && input ? hasSeparateDapPlace(input) : separateDapPlace
  useLayoutEffect(() => {
    if (!documentDialog) return
    const form = documentForm.current
    const header = form?.querySelector<HTMLElement>('.sales-header-fields')
    const tabs = form?.querySelector<HTMLElement>('.sales-tabs')
    const actions = form?.parentElement?.querySelector<HTMLElement>(':scope > .sales-toolbar')
    if (!form || !header || !tabs) return
    const measure = () => {
      form.style.setProperty('--quotation-header-height', `${header.getBoundingClientRect().height}px`)
      form.style.setProperty('--quotation-tabs-height', `${tabs.getBoundingClientRect().height}px`)
      form.style.setProperty('--quotation-actions-height', `${actions?.getBoundingClientRect().height ?? 0}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(header); observer.observe(tabs)
    if (actions) observer.observe(actions)
    return () => observer.disconnect()
  }, [documentDialog, editing, doc?.id])
  function checkQuotation(value: SalesInput, invalidDeadline = editing && deadlineInvalid) {
    const errors = validateQuotation(value, vi, invalidDeadline)
    setQuotationErrors(errors)
    const key = Object.keys(errors)[0]
    if (key) setValidationNotice({ key, message: errors[key] })
    return !key
  }
  function acknowledgeValidation() {
    const key = validationNotice?.key
    setValidationNotice(null)
    if (!key) return
    const targetTab = quotationErrorTab(key)
    if (targetTab) setTab(targetTab)
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const wrapper = documentForm.current?.querySelector<HTMLElement>(`[data-quotation-field="${key}"]`)
      const control = wrapper?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input:not([type="hidden"]):not([aria-hidden="true"]), select, textarea')
      control?.focus({ preventScroll: true }); control?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      if (control instanceof HTMLInputElement && control.type === 'text') control.select()
    }))
  }
  function quoteControl(key: string, children: ReactNode, required = true) {
    return quotationDialog ? <span className="quotation-control" data-quotation-field={key} data-invalid={!!quotationErrors[key]}>
      {required && !readOnlyQuotation && <span className="quotation-required" aria-hidden="true">*</span>}{children}
    </span> : children
  }
  const preview = documentDialog && editing && input ? quotationPreview(input) : null
  const quotationAmounts = editing ? preview : doc ? {
    gross: doc.lines.reduce((sum, l) => sum + l.net + l.discount, 0),
    discount: doc.lines.reduce((sum, l) => sum + l.discount, 0), fee: doc.fee,
    tax: doc.total - doc.lines.reduce((sum, l) => sum + l.net, 0) - doc.fee, total: doc.total,
  } : null
  function moveQuotationLine(direction: -1 | 1) {
    if (!input) return
    const next = selectedLine + direction
    if (next < 0 || next >= input.lines.length) return
    const lines = [...input.lines]
    ;[lines[selectedLine], lines[next]] = [lines[next], lines[selectedLine]]
    update('lines', lines); setSelectedLine(next)
  }
  function closeQuotation() {
    requestLeave(() => {
      setKind(currentKind)
      void navigate(quotationDialog && rfqId ? `${base.replace('/sales', '/requests')}/${encodeURIComponent(rfqId)}` : base)
    })
  }
  async function selectQuotationRfq(selectedId: string) {
    if (busy || !editing || pendingSaved.current || selectedId === input?.rfqId) return
    setBusy(true); setError('')
    try {
      const rfq = await tradeApi.detail(selectedId)
      if (rfq.isBuyer || !rfq.allowedActions?.includes('CreateQuotation')) {
        setError(vi ? 'RFQ này không còn cho phép lập báo giá.' : 'This RFQ is no longer available for a quotation.'); return
      }
      const reservationKey = numberKeys.current.get(rfq.id) ?? crypto.randomUUID()
      numberKeys.current.set(rfq.id, reservationKey)
      const reservation = await salesApi.reserveQuotationNumber(rfq.id, reservationKey)
      const value = draft()
      Object.assign(value, {
        rfqId: rfq.id, numberReservationKey: reservation.requestKey,
        market: rfq.terms?.market ?? 'Domestic', currency: rfq.terms?.currency || 'VND',
        destination: rfq.terms?.destination ?? '', paymentTerms: rfq.terms?.paymentTerms ?? '',
        packaging: rfq.terms?.packaging ?? '', neededOn: rfq.terms?.neededOn ?? null,
        incoterm: rfq.terms?.incoterm ?? '', incotermPlace: rfq.terms?.incotermPlace ?? '',
        deliveryMethod: rfq.terms?.deliveryMethod ?? '',
        lines: rfq.items.map(item => ({ ...emptyLine(), ...item })),
      })
      beginInput(value); setReservedNumber(reservation.number)
      setParties({ buyer: rfq.buyerName, seller: rfq.sellerName })
      setSelectedLine(0); setQuotationErrors({}); setDeadlineInvalid(false)
    } catch (reason) { setError(salesError(reason, vi)) }
    finally { setBusy(false) }
  }
  const defaultTabs = [['lines', vi ? 'Chi tiết' : 'Lines'], ['costs', vi ? 'Chi phí' : 'Costs'], ['delivery', vi ? 'Thông tin giao hàng' : 'Delivery'], ['files', vi ? 'Tệp đính kèm' : 'Attachments'], ['notes', vi ? 'Ghi chú' : 'Notes'], ['history', quotationDialog || buyerOrder ? (vi ? 'Lịch sử' : 'History') : (vi ? 'Quy trình duyệt / Lịch sử' : 'Approvals / History')], ...(!['Quotation', 'Contract'].includes(currentKind) && !editing ? [['flow', vi ? 'Tiến độ & đối soát' : 'Progress & reconciliation']] : [])]
  function openQuotationChat() {
    if (!doc || doc.state === 'Cancelled') return
    if (!doc.isBuyer) { openChat({ rfqId: doc.rfqId, label: doc.buyerName }); return }
    void tradeApi.detail(doc.rfqId).then(rfq => openChat({ sellerId: rfq.sellerId, label: doc.sellerName })).catch(reason => setError(salesError(reason, vi)))
  }
  const tabs = !editing && doc?.kind === 'Order' ? [...defaultTabs.filter(t => t[0] === 'flow'), ...defaultTabs.filter(t => t[0] !== 'flow'), ...(doc.organizationId === user?.id ? [['commission', vi ? 'Hoa hồng VYGO' : 'VYGO commission']] : [])] : defaultTabs
  const chosen = data?.items.find(value => value.id === selected)
  const states = ['Draft', 'AwaitingSeller', 'PendingApproval', 'Approved', 'Published', 'Accepted', 'Confirmed', 'Closed', 'Cancelled', 'Superseded', 'Declined']
  return <div className={`sales-page trade-heading-page${!id && !isNew && !teamView ? ' list-page sales-register-page' : ''}`}>
    <header className="sales-heading"><h1><OverviewIcon name="document" size={22} />{vi ? 'Đơn hàng & Báo giá' : 'Orders & Quotations'}</h1></header>
    <nav className="sales-menu" aria-label={vi ? 'Chứng từ giao dịch' : 'Trading documents'}>{(advanced ? salesKinds : ['Order', 'Quotation', 'Payment', 'Refund'] as SalesKind[]).map(k => <button type="button" key={k} aria-pressed={!teamView && (id || isNew ? currentKind === k : kind === k)} onClick={() => requestLeave(() => { setKind(k); setPage(1); setTeamView(false); void navigate(base) })}>{kindLabel(k, vi)}</button>)}<button type="button" onClick={() => setAdvanced(v => !v)}>{advanced ? (vi ? 'Thu gọn' : 'Less') : (vi ? 'Nâng cao / Chứng từ cũ' : 'Advanced / Legacy records')}</button><button type="button" onClick={() => requestLeave(() => setTeamView(v => !v))}>{vi ? 'Nhân sự & quyền duyệt' : 'Team & approvals'}</button></nav>
    {error && !documentDialog && <div className="sales-error" role="alert">{error}<button type="button" onClick={() => setAttempt(x => x + 1)}>{vi ? 'Tải lại' : 'Reload'}</button></div>}
    {teamView ? <section className="sales-team"><h2>{vi ? 'Nhân sự doanh nghiệp' : 'Organization team'}</h2><p>{vi ? 'Chủ tài khoản doanh nghiệp có quyền tự duyệt. Nhân sự cần tài khoản đã đăng ký và phải nhận lời mời trước khi được giao duyệt.' : 'The account owner may self-approve. Staff need a registered account and must accept an invitation before receiving approval tasks.'}</p><form onSubmit={e => { e.preventDefault(); if (!user || busy) return; setBusy(true); void salesApi.invite(user.id, email, teamRole).then(setTeam).catch(e => setError(salesError(e, vi))).finally(() => setBusy(false)) }}><label>Email<input type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label><select aria-label={vi ? 'Quyền' : 'Role'} value={teamRole} onChange={e => setTeamRole(e.target.value)}><option value="Operator">{vi ? 'Lập và thực hiện chứng từ' : 'Operator'}</option><option value="Approver">{vi ? 'Người duyệt' : 'Approver'}</option></select><button disabled={busy}>{vi ? 'Mời nhân sự' : 'Invite staff'}</button></form><div className="sales-grid"><table><thead><tr><th>{vi ? 'Doanh nghiệp / Nhân sự' : 'Organization / Member'}</th><th>{vi ? 'Vai trò' : 'Role'}</th><th>{vi ? 'Trạng thái' : 'Status'}</th><th /></tr></thead><tbody>{team.map(m => <tr key={`${m.organizationId}-${m.userId}`}><td>{m.name}</td><td>{m.role}</td><td>{!m.active ? (vi ? 'Đã thu hồi' : 'Revoked') : m.accepted ? (vi ? 'Đang hoạt động' : 'Active') : (vi ? 'Chờ nhận lời' : 'Invitation pending')}</td><td>{m.organizationId === user?.id && m.userId !== user?.id && m.active && <button onClick={() => { void salesApi.revoke(m.userId).then(setTeam).catch(e => setError(salesError(e, vi))) }}>{vi ? 'Thu h\u1ed3i quy\u1ec1n' : 'Revoke access'}</button>}{!m.accepted && m.active && m.userId === user?.id && <button onClick={() => { void salesApi.join(m.organizationId).then(setTeam).catch(e => setError(salesError(e, vi))) }}>{vi ? 'Nhận lời' : 'Accept invitation'}</button>}</td></tr>)}</tbody></table></div></section>
    : doc || editing ? <SalesDocumentFrame modal={documentDialog} title={isNew ? `${vi ? 'Thêm' : 'New'} ${kindLabel(currentKind, vi).toLocaleLowerCase(locale)}` : `${kindLabel(currentKind, vi)} · ${doc?.number ?? ''}`} onClose={closeQuotation}><article className={`sales-document${documentDialog ? ' quotation-document' : ''}${documentDialog && currentKind === 'Order' ? ' order-document' : ''}${editing ? ' is-editing' : ''}`}>
      {documentDialog && error && <div className="sales-error" role="alert">{error}</div>}
      <div className="sales-toolbar">
        {!quotationDialog && <Link to={base}>{vi ? '← Danh sách' : '← Register'}</Link>}
        {!editing && <>
          {quotationDialog && doc?.kind === 'Quotation' && doc.state !== 'Cancelled' && <button type="button" aria-haspopup="dialog" disabled={busy} onClick={openQuotationChat}><OverviewIcon name="chat" size={16} />{vi ? 'Trao đổi' : 'Chat'}</button>}
          {!quotationDialog && <button onClick={() => { if (doc && !printSales(doc, vi)) setError(vi ? 'Cho phép mở cửa sổ để in chứng từ.' : 'Allow the print window to open.') }}>{vi ? 'In / Lưu PDF' : 'Print / Save PDF'}</button>}
          {doc?.allowedActions.filter(a => doc.state !== 'Cancelled' && (!quotationDialog || !['Submit', 'Approve', 'Return', 'Unapprove', 'Publish', 'Message'].includes(a)) && (advanced || !['Create:Issue', 'Create:Invoice', 'Create:Credit', 'Create:Contract', 'Allocate', 'Create:Advance'].includes(a) && !(doc?.isBuyer && doc.kind === 'Quotation' && a === 'Accept'))).map(a => <button key={a} data-tone={actionTone(a)} disabled={busy} onClick={() => chooseAction(a)}>{a === 'Create:Order' && doc?.isBuyer ? (vi ? 'Đặt hàng từ báo giá' : 'Place order from quote') : actionLabel(a, vi, doc?.kind)}</button>)}
        </>}
      </div>
      <h2>{kindLabel(currentKind, vi)} {doc && !isNew ? `${doc.number} / ${doc.revision}` : vi ? '— Thêm mới' : '— New'}</h2>
      {!editing && doc?.rfqChanged && <p className="sales-notice">{vi ? 'Yêu cầu báo giá đã được Buyer điều chỉnh. Báo giá này theo phiên bản cũ; cần tạo bản sửa đổi trước khi duyệt, phát hành hoặc chấp nhận.' : 'The buyer amended the RFQ. This quotation is based on an older revision; create a revised quotation before submitting, publishing or accepting it.'}</p>}
      {!editing && doc?.kind === 'Order' && doc.isBuyer && doc.completedAt && <div className="sales-toolbar">{doc.lines.filter(l => l.productId && l.accepted > 0).map(l => <Link key={l.id} to={`/products/${l.productId}#product-reviews`}>{vi ? 'Đánh giá sản phẩm' : 'Review product'}: {l.name}</Link>)}</div>}
      {['Issue', 'Invoice', 'Credit'].includes(currentKind) && <p className="sales-notice">{vi ? 'Chứng từ tham chiếu: VYGO không tự ghi kho, phát hành hóa đơn điện tử hoặc ghi sổ kế toán. Nhập nguồn và số chứng từ thực tế để đối soát.' : 'Reference document: VYGO does not post stock, issue tax e-invoices or post accounting entries. Record the actual issuer and reference for reconciliation.'}</p>}
      <form ref={documentForm} noValidate={quotationDialog} onSubmit={save}><fieldset disabled={busy} className="sales-fieldset">
        {directNewQuotation && <QuotationRfqInput vi={vi} value={input?.rfqId ?? ''} disabled={busy || !!pendingSaved.current} onSelect={selectedId => {
          if (input?.rfqId && input.rfqId !== selectedId) setRfqChangeId(selectedId)
          else void selectQuotationRfq(selectedId)
        }} />}
        <fieldset disabled={readOnlyQuotation} className="sales-control-group"><div className={`sales-header-fields${documentDialog ? ' quotation-header' : ''}`}>{showFormControls && input ? quotationDialog ? <>
          <div><span>{vi ? 'Bên mua' : 'Buyer'}</span><strong>{doc?.buyerName || parties.buyer}</strong></div>
          <div><span>{vi ? 'Ngày lập' : 'Document date'}</span><strong>{(doc && !isNew ? new Date(doc.createdAt) : draftDate).toLocaleDateString(vi ? 'vi-VN' : 'en-GB')}</strong></div>
          <div><span>{vi ? 'Bên bán' : 'Seller'}</span><strong>{doc?.sellerName || parties.seller}</strong></div>
          <label data-field-size="code"><span>{vi ? 'Số chứng từ' : 'Document number'}</span><input readOnly value={doc && !isNew ? doc.number : reservedNumber} /></label>
          <label data-field-size="standard"><span>{vi ? 'Hiệu lực đến' : 'Valid until'}</span>{quoteControl('validUntil', <LocalizedDateTimeInput value={dayTime(input.validUntil)} invalid={deadlineInvalid || !!quotationErrors.validUntil} onInvalidChange={setDeadlineInvalid} onChange={value => update('validUntil', value ? new Date(value).toISOString() : null)} />)}</label>
          <div data-field-size="standard" role="group" aria-label={vi ? 'Tỷ giá' : 'Exchange rate'}><span>{vi ? 'Tỷ giá' : 'Exchange rate'}</span><div className="quotation-currency-rate">
            {quoteControl('currency', <select aria-label={vi ? 'Tiền tệ' : 'Currency'} value={input.currency} onChange={e => setInput(current => current ? { ...current, currency: e.target.value, exchangeRate: e.target.value === 'VND' ? 1 : null, exchangeRateDate: null, exchangeRateSource: '' } : current)}>{['VND', 'USD', 'EUR'].map(c => <option key={c}>{c}</option>)}</select>)}
            {quoteControl('exchangeRate', <input aria-label={vi ? 'Tỷ giá VND' : 'VND exchange rate'} type="number" min="0.000001" step="0.000001" readOnly={input.currency === 'VND'} value={input.currency === 'VND' ? 1 : input.exchangeRate ?? ''} onChange={e => update('exchangeRate', e.target.value ? Number(e.target.value) : null)} />, input.currency !== 'VND')}
          </div></div>
          <label data-field-size="text"><span>{vi ? 'Điều kiện thanh toán' : 'Payment terms'}</span>{quoteControl('paymentTerms', <PaymentTermsInput value={input.paymentTerms} onChange={value => update('paymentTerms', value)} readOnly={!!lockedPrice} />)}</label>
          <label data-field-size="standard"><span>{vi ? 'Loại giao dịch' : 'Market'}</span><select value={input.market} onChange={e => update('market', e.target.value)}><option value="Domestic">{vi ? 'Nội địa' : 'Domestic'}</option><option value="International">{vi ? 'Quốc tế' : 'International'}</option></select></label>
          <div className="quotation-description quotation-description-inline">{field(vi ? 'Diễn giải' : 'Description', 'notes', 'text', 'text')}</div>
          <div><span>{vi ? 'Trạng thái' : 'Status'}</span><strong>{stateLabel(doc && !isNew ? doc.state : 'Draft', vi)}</strong></div>
        </> : <>
          <div><span>{vi ? 'Bên mua' : 'Buyer'}</span><strong>{doc?.buyerName || parties.buyer}</strong></div><div><span>{vi ? 'Bên bán' : 'Seller'}</span><strong>{doc?.sellerName || parties.seller}</strong></div>
          <label data-field-size="standard"><span>{vi ? 'Loại giao dịch' : 'Market'}</span><select value={input.market} onChange={e => update('market', e.target.value)}><option value="Domestic">{vi ? 'Nội địa' : 'Domestic'}</option><option value="International">{vi ? 'Quốc tế' : 'International'}</option></select></label>
          <label data-field-size="short"><span>{vi ? 'Tiền tệ' : 'Currency'}</span><select value={input.currency} disabled={!!input.sourceId} onChange={e => setInput(current => current ? { ...current, currency: e.target.value, exchangeRate: null, exchangeRateDate: null, exchangeRateSource: '' } : current)}>{['VND', 'USD', 'EUR'].map(c => <option key={c}>{c}</option>)}</select></label>
          <label data-field-size="standard"><span>{vi ? 'Hạn xác nhận điều kiện' : 'Terms confirmation deadline'}</span>{quotationDialog ? <LocalizedDateTimeInput value={dayTime(input.validUntil)} invalid={deadlineInvalid} onInvalidChange={setDeadlineInvalid} onChange={value => update('validUntil', value ? new Date(value).toISOString() : null)} /> : <input type="datetime-local" value={dayTime(input.validUntil)} onChange={e => update('validUntil', e.target.value ? new Date(e.target.value).toISOString() : null)} />}</label>
          {input.currency !== 'VND' && <>{field(vi ? 'Tỷ giá VND / 1 ngoại tệ' : 'VND per currency unit', 'exchangeRate', 'number', 'short')}{field(vi ? 'Ngày tỷ giá' : 'Rate date', 'exchangeRateDate', 'date', 'short')}{field(vi ? 'Nguồn tỷ giá tham chiếu' : 'Reference rate source', 'exchangeRateSource')}</>}
          <label data-field-size="text"><span>{vi ? 'Điều kiện thanh toán' : 'Payment terms'}</span>{quoteControl('paymentTerms', <PaymentTermsInput value={input.paymentTerms} onChange={value => update('paymentTerms', value)} readOnly={!!lockedPrice} />)}</label>
          {field(vi ? 'Số tham chiếu ERP / ngân hàng' : 'ERP / bank reference', 'externalReference')}{field(vi ? 'Đơn vị phát hành / nguồn xác nhận' : 'Issuer / confirmation source', 'issuer')}
          {isCash(currentKind) && field(vi ? 'Số tiền khai báo' : 'Declared payment', 'paidAmount', 'number', 'short')}
        </> : doc && <>
          <div><span>{vi ? 'Bên mua' : 'Buyer'}</span><strong>{doc.buyerName}</strong></div><div><span>{vi ? 'Bên bán' : 'Seller'}</span><strong>{doc.sellerName}</strong></div>
          <div><span>{vi ? 'Ngày lập' : 'Created'}</span><strong>{new Date(doc.createdAt).toLocaleString(locale)}</strong></div><div><span>{vi ? 'Trạng thái' : 'Status'}</span><strong>{doc.completedAt ? (vi ? 'Đã hoàn tất giao dịch' : 'Transaction completed') : stateLabel(doc.state, vi)}{doc.holds.some(h => h.active) ? (vi ? ' · Đang treo' : ' · On hold') : ''}</strong></div>
          <div><span>{vi ? 'Hiệu lực đến' : 'Valid until'}</span><strong>{doc.validUntil ? new Date(doc.validUntil).toLocaleString(locale) : '—'}</strong></div><div><span>{vi ? 'Thanh toán' : 'Payment terms'}</span><strong>{doc.paymentTerms || '—'}</strong></div>
          {doc.currency !== 'VND' && <div><span>{vi ? 'Tỷ giá tham chiếu' : 'Reference FX rate'}</span><strong>{doc.exchangeRate ?? '—'} VND / {doc.currency} · {doc.exchangeRateDate ?? '—'} · {doc.exchangeRateSource}</strong></div>}
          <div><span>{vi ? 'Giao dịch / Tiền tệ' : 'Market / Currency'}</span><strong>{doc.market === 'Domestic' ? (vi ? 'Nội địa' : 'Domestic') : (vi ? 'Quốc tế' : 'International')} · {doc.currency}</strong></div><div><span>{vi ? 'Chứng từ nguồn' : 'Source'}</span>{doc.sourceId ? <Link to={`${base}/${doc.sourceId}`}>{vi ? 'Xem chứng từ nguồn' : 'View source'}</Link> : <Link to={`${base.replace('/sales', '/requests')}/${doc.rfqId}`}>RFQ</Link>}</div>
        </>}</div></fieldset>
        {!editing && doc && (doc.sources?.length ?? 0) > 1 && <div className="sales-toolbar"><span>{vi ? 'Các báo giá nguồn:' : 'Source quotations:'}</span>{doc.sources?.map(s => <Link key={s.id} to={`${base}/${s.id}`}>{s.number} / {s.revision}</Link>)}</div>}
      {!editing && doc?.kind === 'Order' && doc.money && <div className="sales-tab-content"><dl className="sales-reconciliation">{[
        [vi ? 'Giá trị phải thanh toán theo đơn' : 'Order amount payable', doc.money.expected], [vi ? 'Khai báo chờ xác nhận' : 'Pending declarations', doc.money.declaredPending], [vi ? 'Seller đã xác nhận nhận' : 'Confirmed received', doc.money.received], [vi ? 'Đã hoàn' : 'Refunded', doc.money.refunded], [vi ? 'Thực thu sau hoàn' : 'Net actual receipts', doc.money.netReceived], [vi ? 'Buyer còn phải trả' : 'Buyer outstanding', doc.money.outstanding], [vi ? 'Thu dư cần xử lý' : 'Overpayment', doc.money.overpaid]
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{money(Number(value))}</dd></div>)}</dl></div>}
        <div className="sales-tabs" role="tablist">{tabs.map(([key, title]) => <button role="tab" aria-selected={tab === key} type="button" key={key} onClick={() => setTab(key)}>{title}</button>)}</div>
        {tab === 'lines' && editing && !doc?.isBuyer && input?.kind === 'Order' && input.sourceId && (isNew ? doc?.kind === 'Quotation' : doc?.sources?.some(s => s.id === input.sourceId && s.kind === 'Quotation')) && <SalesQuoteSources primaryId={input.sourceId} selected={input.additionalSourceIds ?? []} vi={vi} onChange={(quote, include) => {
          const ids = new Set(quote.lines.map(l => l.id))
          setInput(current => current ? { ...current, additionalSourceIds: include ? [...(current.additionalSourceIds ?? []), quote.id] : current.additionalSourceIds?.filter(id => id !== quote.id),
            lines: include ? [...current.lines, ...quote.lines.map(l => ({ ...l, id: undefined, sourceLineId: l.id, acceptedQuantity: 0, rejectedQuantity: 0 }))] : current.lines.filter(l => !ids.has(l.sourceLineId ?? '')),
            documentDiscount: Math.max(0, current.documentDiscount + (include ? quote.documentDiscount : -quote.documentDiscount)), fee: Math.max(0, current.fee + (include ? quote.fee : -quote.fee)),
            validUntil: include && quote.validUntil && current.validUntil && quote.validUntil < current.validUntil ? quote.validUntil : current.validUntil } : current)
        }} />}
        {tab === 'lines' && !isCash(currentKind) && <>
          {editing && !input?.sourceId && (quotationDialog ? <div className="sales-line-tools">
            <button type="button" onClick={() => { update('lines', [...(input?.lines ?? []), emptyLine()]); setSelectedLine(input?.lines.length ?? 0) }}><OverviewIcon name="plus" size={15} />{vi ? 'Thêm' : 'Add line'}</button>
            <button type="button" disabled={selectedLine <= 0} onClick={() => moveQuotationLine(-1)}><OverviewIcon name="up" size={15} />{vi ? 'Chuyển lên' : 'Move up'}</button>
            <button type="button" disabled={selectedLine >= lineValues.length - 1} onClick={() => moveQuotationLine(1)}><OverviewIcon name="down" size={15} />{vi ? 'Chuyển xuống' : 'Move down'}</button>
            <button type="button" disabled={!input?.lines[selectedLine]} onClick={() => { if (!input) return; const lines = [...input.lines]; lines.splice(selectedLine + 1, 0, { ...lines[selectedLine], id: undefined }); update('lines', lines); setSelectedLine(selectedLine + 1) }}><OverviewIcon name="copy" size={15} />{vi ? 'Nhân dòng' : 'Duplicate line'}</button>
            <button type="button" disabled={lineValues.length <= 1} onClick={() => { if (!input) return; update('lines', input.lines.filter((_, i) => i !== selectedLine)); setSelectedLine(Math.max(0, selectedLine - 1)) }}><OverviewIcon name="trash" size={15} />{vi ? 'Xóa dòng' : 'Remove line'}</button>
          </div> : <div className="sales-line-tools"><button type="button" onClick={() => update('lines', [...(input?.lines ?? []), emptyLine()])}>{vi ? '+ Thêm dòng' : '+ Add line'}</button></div>)}
<fieldset disabled={readOnlyQuotation} className="sales-control-group">          <div className="sales-grid"><table><thead><tr><th>STT</th><th>{vi ? 'Tên hàng' : 'Item'}</th><th>{vi ? 'ĐVT' : 'Unit'}</th><th>{vi ? 'Số lượng' : 'Quantity'}</th><th>{vi ? 'Giá báo' : 'Unit price'}</th><th>CK %</th><th>{vi ? 'Xử lý thuế' : 'Tax treatment'}</th><th>{vi ? 'Thuế %' : 'Tax %'}</th><th>{vi ? 'Thành tiền' : 'Amount'}</th>{['Receipt', 'Inspection'].includes(currentKind) && <><th>{vi ? 'Đạt' : 'Accepted'}</th><th>{vi ? 'Không đạt' : 'Rejected'}</th></>}<th>{vi ? 'Quy cách' : 'Specifications'}</th>{editing && !quotationDialog && <th />}</tr></thead><tbody>{lineValues.map((l, i) => <tr key={showFormControls ? i : l.id}><td>{quotationDialog && editing && <input type="radio" name="quotation-line" aria-label={`${vi ? 'Chọn dòng' : 'Select line'} ${i + 1}`} checked={selectedLine === i} onChange={() => setSelectedLine(i)} />}{i + 1}</td><td>{showFormControls ? <>{quoteControl(`lines.${i}.name`, <input aria-label={`${vi ? 'Tên hàng' : 'Item'} ${i + 1}`} value={l.name ?? ''} required readOnly={!!input?.sourceId} onChange={e => line(i, 'name', e.target.value)} />)}</> : <>{l.name}</>}</td><td>{showFormControls ? quoteControl(`lines.${i}.unit`, <select aria-label={vi ? 'Đơn vị' : 'Unit'} disabled={!!input?.sourceId} value={l.unit} onChange={e => line(i, 'unit', e.target.value)}>{['kg', 'tons', 'containers', 'pieces', 'boxes'].map(u => <option key={u} value={u}>{unitLabel(u, vi)}</option>)}</select>) : unitLabel(l.unit ?? '', vi)}</td>
            {(['quantity', 'unitPrice', 'discountRate'] as const).map(key => <td key={key} className="sales-number">{showFormControls ? quoteControl(`lines.${i}.${key}`, <input aria-label={`${key} ${i + 1}`} type="number" min={key === 'quantity' ? '0.000001' : 0} step="0.000001" max={key === 'discountRate' ? 100 : undefined} readOnly={!!lockedPrice && key !== 'quantity'} value={l[key] ?? 0} onChange={e => line(i, key, Number(e.target.value))} required />, key !== 'discountRate') : key === 'unitPrice' ? money(l[key] ?? 0) : l[key]}</td>)}
            <td>{showFormControls ? quoteControl(`lines.${i}.taxTreatment`, <TaxTreatmentInput code={l.taxCode} treatment={l.taxTreatment} rate={l.taxRate} readOnly={!!lockedPrice} onChange={tax => {
              setInput(current => current ? { ...current, lines: current.lines.map((item, index) => index === i ? { ...item, taxCode: tax.code, taxTreatment: tax.treatment, taxRate: tax.rate } : item) } : current)
              setQuotationErrors(current => { const next = { ...current }; delete next[`lines.${i}.taxTreatment`]; delete next[`lines.${i}.taxRate`]; return next })
            }} />) : selectedTax(l.taxCode, l.taxTreatment, l.taxRate)?.code ?? (l.taxTreatment === 'Rate' ? (vi ? 'Thuế suất' : 'Tax rate') : l.taxTreatment === 'Exempt' ? (vi ? 'Không chịu thuế' : 'Exempt') : l.taxTreatment === 'NotDeclared' ? (vi ? 'Không kê khai' : 'Not declared') : (vi ? 'Ch\u01b0a ch\u1ecdn' : 'Unspecified'))}</td>
            <td>{showFormControls ? quoteControl(`lines.${i}.taxRate`, <input aria-label={vi ? 'Thuế suất' : 'Tax rate'} type="number" min="0" max="100" disabled={!!lockedPrice || l.taxTreatment !== 'Rate'} value={l.taxRate ?? 0} onChange={e => { line(i, 'taxRate', Number(e.target.value)); line(i, 'taxCode', '') }} />, l.taxTreatment === 'Rate') : l.taxRate}</td><td className="sales-number">{editing ? documentDialog && preview ? money(preview.lines[i]?.total ?? 0) : '—' : money(l.total ?? 0)}</td>
            {['Receipt', 'Inspection'].includes(currentKind) && (['acceptedQuantity', 'rejectedQuantity'] as const).map(key => <td key={key}>{showFormControls ? <input aria-label={key} type="number" min="0" step="0.000001" value={l[key] ?? 0} onChange={e => line(i, key, Number(e.target.value))} /> : l[key]}</td>)}
            <td className="sales-specifications">{showFormControls ? <input aria-label={vi ? 'Quy cách' : 'Specifications'} value={l.specifications ?? ''} onChange={e => line(i, 'specifications', e.target.value)} /> : l.specifications}</td>
            {editing && !quotationDialog && <td><button type="button" data-tone="danger" disabled={lineValues.length === 1} onClick={() => update('lines', input!.lines.filter((_, n) => n !== i))}>{vi ? 'Xóa dòng' : 'Remove'}</button></td>}</tr>)}</tbody></table></div>
</fieldset>
          {!editing && doc?.kind === 'Order' && <div className="sales-grid"><table><thead><tr><th>{vi ? 'Mặt hàng' : 'Item'}</th><th>{vi ? 'Đặt' : 'Ordered'}</th><th>{vi ? 'Đã giao' : 'Delivered'}</th><th>{vi ? 'Đã nhận' : 'Received'}</th><th>{vi ? 'Đạt chất lượng' : 'Accepted'}</th><th>{vi ? 'Đã xuất trực tiếp' : 'Direct issue'}</th><th>{vi ? 'Đã lập hóa đơn trực tiếp' : 'Direct invoiced'}</th></tr></thead><tbody>{doc.lines.map(l => <tr key={l.id}><td>{l.name}</td><td>{l.quantity}</td><td>{l.delivered}</td><td>{l.received}</td><td>{l.accepted}</td><td>{l.issued}</td><td>{l.invoiced}</td></tr>)}</tbody></table></div>}
        </>}
        {tab === 'costs' && <fieldset disabled={readOnlyQuotation} className="sales-tab-content sales-control-group">{showFormControls ? <><p>{input?.sourceId && !['Contract', 'Order'].includes(currentKind) ? (vi ? 'Tiền, thuế và phí được phân bổ từ chứng từ nguồn khi lưu; phần làm tròn còn lại vào đợt cuối.' : 'Amounts, taxes and fees are allocated from the source on save; the final batch receives the rounding remainder.') : ''}</p>{quotationDialog && input?.currency !== 'VND' && <>{field(vi ? 'Ngày tỷ giá' : 'Rate date', 'exchangeRateDate', 'date', 'short')}{field(vi ? 'Nguồn tỷ giá' : 'Rate source', 'exchangeRateSource')}</>}{field(vi ? 'Chiết khấu toàn phiếu' : 'Document discount', 'documentDiscount', 'number', 'short')}{field(vi ? 'Phí khách phải trả (chưa thuế)' : 'Buyer fee (before tax)', 'fee', 'number', 'short')}{field(vi ? 'Thuế suất phí (%)' : 'Fee tax rate (%)', 'feeTaxRate', 'number', 'short')}<p>{vi ? 'Tổng chính thức được máy chủ tính khi lưu. Không nhập phí nội bộ vào khoản khách phải trả.' : 'The server calculates final totals on save. Do not include internal costs in buyer fees.'}</p></> : <dl><dt>{vi ? 'Chiết khấu phiếu' : 'Document discount'}</dt><dd>{money(doc?.documentDiscount ?? 0)}</dd><dt>{vi ? 'Phí chưa thuế' : 'Fee before tax'}</dt><dd>{money(doc?.fee ?? 0)}</dd><dt>{vi ? 'Thuế suất phí' : 'Fee tax rate'}</dt><dd>{doc?.feeTaxRate}%</dd></dl>}</fieldset>}
        {tab === 'delivery' && <fieldset disabled={readOnlyQuotation} className={`sales-tab-content sales-control-group${quotationDialog ? ' quotation-delivery-fields' : ''}`}>{showFormControls ? <>{field(input?.incoterm === 'DAP' && !showSeparateDapPlace ? (vi ? 'Nơi nhận hàng / Địa điểm DAP' : 'Destination / DAP place') : (vi ? 'Nơi nhận hàng' : 'Destination'), 'destination', 'text', 'text')}<label data-field-size="standard"><span>{vi ? 'Hình thức giao hàng' : 'Delivery method'}</span><DeliveryMethodInput value={input?.deliveryMethod ?? ''} onChange={value => update('deliveryMethod', value)} readOnly={!!lockedPrice} /></label>{field(vi ? 'Ngày cần hàng' : 'Required date', 'neededOn', 'date', 'short')}{field(vi ? 'Đóng gói' : 'Packaging', 'packaging', 'text', 'text')}<label data-field-size="standard"><span>Incoterms® 2020</span><IncotermInput value={input?.incoterm ?? ''} onChange={value => update('incoterm', value)} readOnly={!!lockedPrice} /></label>{input?.incoterm === 'DAP' && <DapPlaceChoice separate={showSeparateDapPlace} onChange={chooseDapPlace} disabled={!!lockedPrice} />}{(input?.incoterm !== 'DAP' || showSeparateDapPlace) && field(vi ? 'Địa điểm / Cảng Incoterm' : 'Incoterm named place', 'incotermPlace', 'text', 'text')}</> : <dl><dt>{vi ? 'Nơi giao' : 'Destination'}</dt><dd>{doc?.destination}</dd><dt>{vi ? 'Hình thức giao hàng' : 'Delivery method'}</dt><dd>{doc?.deliveryMethod || '—'}</dd><dt>{vi ? 'Đóng gói' : 'Packaging'}</dt><dd>{doc?.packaging}</dd><dt>Incoterms® 2020</dt><dd>{doc?.incoterm} {doc?.incotermPlace}</dd><dt>{vi ? 'Ngày cần hàng' : 'Required date'}</dt><dd>{doc?.neededOn ?? '—'}</dd></dl>}</fieldset>}
        {tab === 'notes' && <fieldset disabled={readOnlyQuotation} className="sales-tab-content sales-control-group">{showFormControls ? <>{field(vi ? 'Ghi chú gửi đối tác' : 'Shared notes', 'notes', 'text', 'text')}{!doc?.isBuyer && field(vi ? 'Ghi chú nội bộ' : 'Internal notes', 'internalNotes', 'text', 'text')}{quotationDialog && <>{field(vi ? 'Số tham chiếu ERP' : 'ERP reference', 'externalReference')}{field(vi ? 'Đơn vị phát hành' : 'Issuer', 'issuer')}</>}{!quotationDialog && !buyerOrder && <><label><span>{vi ? 'Cách duyệt' : 'Approval routing'}</span><select value={input?.approvalMode} onChange={e => update('approvalMode', e.target.value)}><option value="Sequential">{vi ? 'Tuần tự' : 'Sequential'}</option><option value="All">{vi ? 'Song song — tất cả' : 'Parallel — all'}</option><option value="Any">{vi ? 'Song song — một người' : 'Parallel — any'}</option></select></label><p>{vi ? 'Không chọn người duyệt: chủ doanh nghiệp duyệt. Thứ tự chọn là thứ tự duyệt tuần tự.' : 'No reviewer selected: the organization owner approves. Selection order controls sequential routing.'}</p>{team.filter(t => t.active && t.accepted && t.role !== 'Operator' && (!doc || t.organizationId === doc.organizationId)).map(t => <label key={`${t.organizationId}-${t.userId}`} className="sales-check"><input type="checkbox" checked={input?.approverIds.includes(t.userId) ?? false} onChange={e => update('approverIds', e.target.checked ? [...input!.approverIds, t.userId] : input!.approverIds.filter(x => x !== t.userId))} />{t.name} ({t.role})</label>)}</>}</> : <><p>{doc?.notes || '—'}</p>{!doc?.isBuyer && <p>{vi ? 'Nội bộ: ' : 'Internal: '}{doc?.internalNotes || '—'}</p>}</>}</fieldset>}
        {tab === 'files' && (currentKind === 'Quotation' || currentKind === 'Order' && editing ? <SalesAttachments vi={vi} files={doc && !isNew || pendingSaved.current ? doc?.files ?? [] : []} pending={pendingFiles} busy={busy} uploading={uploadingFile}
          canAdd={editing} canDelete={editing && !!doc?.allowedActions.includes('Edit')}
          shared={!!doc?.isBuyer || shared} sharedDisabled={!!doc?.isBuyer || !!pendingSaved.current} onSharedChange={value => { setShared(value); setPendingFiles(current => current.map(entry => ({ ...entry, shared: value }))) }}
          onSelect={selectAttachments} onRemovePending={key => setPendingFiles(current => current.filter(entry => entry.id !== key))} onRemoveSaved={file => { void removeAttachment(file) }} onDownload={file => { void download(file) }} /> : <div className="sales-tab-content"><p>{vi ? 'PDF, PNG, JPEG · tối đa 5 MB / tệp, 10 tệp. Lưu nháp trước khi tải tệp.' : 'PDF, PNG, JPEG · 5 MB per file, 10 files. Save a draft before uploading.'}</p>{doc && !isNew && <>{doc.files.map(f => <p key={f.id}><button type="button" onClick={() => { void download(f) }}>{f.name}</button> · {f.shared ? (vi ? 'Chia sẻ đối tác' : 'Shared') : (vi ? 'Nội bộ' : 'Internal')}</p>)}{!editing && (doc.allowedActions.includes('Edit') || doc.allowedActions.includes('AttachEvidence')) && <><label className="sales-check"><input type="checkbox" checked={doc.isBuyer || shared} disabled={doc.isBuyer} onChange={e => setShared(e.target.checked)} />{vi ? 'Chia sẻ với đối tác khi chứng từ được công bố' : 'Share with the counterparty when visible'}</label><input aria-label={vi ? 'Tải tệp' : 'Upload file'} type="file" accept="application/pdf,image/png,image/jpeg" onChange={e => { const file = e.target.files?.[0]; if (!file) return; setBusy(true); void salesApi.upload(doc.id, file, doc.isBuyer || shared).then(() => salesApi.get(doc.id)).then(setDoc).catch(e => setError(salesError(e, vi))).finally(() => setBusy(false)); e.target.value = '' }} /></>}</>}</div>)}
        {tab === 'history' && <SalesHistory doc={doc} team={team} vi={vi} />}
        {tab === 'commission' && doc?.kind === 'Order' && doc.organizationId === user?.id && !editing && <CommissionPanel orderId={doc.id} sellerId={doc.organizationId} vi={vi} />}
        {tab === 'flow' && doc && !editing && <SalesFlowPanel doc={doc} base={base} vi={vi} onChange={setDoc} />}
        {tab === 'lines' && editing && input?.sourceId && (currentKind === 'Credit' || isCash(currentKind) && doc?.kind === 'Invoice' || advanced && currentKind === 'Refund') && <SalesAllocationEditor sourceId={input.sourceId} target={currentKind} currency={input.currency} vi={vi} allocations={input.allocations ?? []} onChange={value => update('allocations', value)} relatedReturnId={input.relatedReturnId} onReturnChange={value => update('relatedReturnId', value)} />}
        {tab === 'lines' && !editing && doc && isCash(doc.kind) && <div className="sales-tab-content"><p>{vi ? 'Chỉ khoản đã được bên nhận xác nhận mới cập nhật tiền đã đối chiếu.' : 'Only confirmation by the receiving party updates reconciled funds.'}</p><dl><dt>{vi ? 'Chưa phân bổ' : 'Unallocated'}</dt><dd>{money(doc.unallocated ?? 0)}</dd><dt>{vi ? 'Đã hoàn' : 'Refunded'}</dt><dd>{money(doc.refunded ?? 0)}</dd></dl>{doc.allocations?.map(a => <p key={a.invoiceId}><Link to={`${base}/${a.invoiceId}`}>{a.number}</Link>: {money(a.amount)}</p>)}</div>}
        <footer className={`sales-totals${documentDialog ? ' quotation-totals' : ''}`}>{documentDialog && <div className="quotation-summary"><span className="quotation-summary-caption">{editing ? (vi ? 'Tạm tính' : 'Estimate') : (vi ? 'Tổng hợp' : 'Summary')} · {input?.currency ?? doc?.currency}</span><dl>{[[vi ? 'Tiền hàng' : 'Goods amount', quotationAmounts?.gross], [vi ? 'Chi phí' : 'Charges', quotationAmounts?.fee], [vi ? 'Tiền chiết khấu' : 'Discount', quotationAmounts?.discount], [vi ? 'Tiền thuế' : 'Tax', quotationAmounts?.tax], [vi ? 'Tổng cộng' : 'Total', quotationAmounts?.total]].map(([label, value]) => <div key={String(label)}><dt>{label}</dt><dd>{typeof value === 'number' ? money(value) : '—'}</dd></div>)}</dl></div>}{editing ? !documentDialog && <p>{vi ? 'Lưu để tính lại tiền, thuế và kiểm tra nguồn. Giá thay đổi phải được đối tác xác nhận trước khi chốt.' : 'Save to recalculate amounts and validate source allocations. Changes require counterparty acceptance.'}</p> : doc && !documentDialog && <><span>{vi ? 'Tổng thanh toán' : 'Total'}</span><strong>{money(doc.total)}</strong>{doc.kind === 'Invoice' && <><span>{vi ? 'Đã xác nhận thu' : 'Confirmed paid'}</span><strong>{money(doc.paid)}</strong><span>{vi ? 'Điều chỉnh giảm' : 'Credited'}</span><strong>{money(doc.credited ?? 0)}</strong><span>{vi ? 'Còn phải thu' : 'Outstanding'}</span><strong>{money(doc.outstanding ?? Math.max(0, doc.total - doc.paid))}</strong></>}{isCash(doc.kind) && <><span>{vi ? 'Khoản khai báo' : 'Declared payment'}</span><strong>{money(doc.paidAmount)}</strong></>}</>}
          {editing && quotationDialog && <div className="quotation-send-fields">
            <label data-field-size="text"><span>{doc && doc.revision > 1 ? (vi ? 'Lý do điều chỉnh' : 'Reason for revision') : (vi ? 'Nội dung gửi báo giá' : 'Quotation message')}</span><textarea aria-label={vi ? 'Nội dung / Lý do' : 'Message / Reason'} rows={2} maxLength={3000} value={input?.actionMessage ?? ''} onChange={e => update('actionMessage', e.target.value)} /></label>
            <label className="sales-check"><input type="checkbox" checked={sendConsent} onChange={e => setSendConsent(e.target.checked)} /><span>{vi ? 'Tôi đã kiểm tra và xác nhận gửi báo giá cho' : 'I reviewed and confirm sending this quotation to'} <strong>{doc?.buyerName || parties.buyer}</strong>.</span></label>
          </div>}
          {editing && <div className="sales-footer-actions"><button type="submit" value="draft" data-tone={quotationDialog ? undefined : 'primary'}>{busy ? (vi ? 'Đang xử lý…' : 'Processing…') : (vi ? 'Lưu nháp' : 'Save draft')}</button>{quotationDialog && <button type="submit" value="send" data-tone="primary" disabled={!sendConsent}>{busy ? (vi ? 'Đang xử lý…' : 'Processing…') : (vi ? 'Gửi báo giá' : 'Send quotation')}</button>}<button type="button" onClick={() => requestLeave(() => { if (isNew) { setKind(currentKind); void navigate(base) } else if (editRequested && doc) void navigate(`${base}/${doc.id}`, { replace: true }) })}>{vi ? 'Hủy' : 'Cancel'}</button></div>}</footer>
      </fieldset></form>
      {action && <SalesActionDialog key={action} modal={documentDialog} label={`${actionLabel(action, vi, doc?.kind)} \u00b7 ${doc?.number ?? ''}`} busy={busy} onClose={() => setAction('')}><section className="sales-action-box" aria-label={actionLabel(action, vi, doc?.kind)}><form onSubmit={act}>{documentDialog && error && <div className="sales-error" role="alert">{error}</div>}{!quotationDialog && <h3>{actionLabel(action, vi, doc?.kind)} — {doc?.number}</h3>}{action === 'Accept' && <p>{vi ? 'Bạn xác nhận đúng phiên bản, số lượng, giá, thuế, phí, giao hàng và thanh toán đang hiển thị. Đây là xác nhận điều kiện giao dịch của doanh nghiệp bạn.' : 'You confirm this revision, quantities, prices, taxes, fees, delivery and payment terms on behalf of your organization.'}</p>}{action === 'Close' && <p>{doc?.kind === 'Quotation' ? (vi ? 'Báo giá sẽ được đóng ngay sau khi xác nhận, không cần bên còn lại xác nhận. Lịch sử báo giá vẫn được lưu.' : 'The quotation closes immediately upon confirmation without counterparty approval. Its history is preserved.') : vi ? 'Đóng ngừng cam kết/giao hàng mới; giữ nguyên nghĩa vụ hàng đã giao và công nợ. Đơn hàng/hợp đồng cần bên còn lại xác nhận phần còn lại được đóng.' : 'Closing stops new commitments/shipments and preserves existing goods and debt obligations. Orders/contracts require the counterparty to agree to close the remainder.'}</p>}{action === 'Finalize' && <p>{vi ? 'Chỉ hoàn tất khi giao nhận, chất lượng và tiền đã đối soát, không còn treo hoặc vụ việc. Bên còn lại xác nhận trên cùng tập chứng từ.' : 'Completion requires reconciled goods, inspection and funds, with no open holds or disputes. The counterparty confirms the same evidence.'}</p>}{action === 'Allocate' && doc && <SalesAllocationEditor sourceId={doc.id} target="Allocate" currency={doc.currency} allocations={allocationDraft} onChange={setAllocationDraft} vi={vi} />}<label data-field-size="text"><span>{vi ? 'Nội dung / Lý do' : 'Message / Reason'}</span><textarea maxLength={3000} value={message} onChange={e => setMessage(e.target.value)} /></label>{quotationDialog && action === 'SendQuote' && <p>{vi ? 'B\u00e1o gi\u00e1 s\u1ebd \u0111\u01b0\u1ee3c g\u1eedi tr\u1ef1c ti\u1ebfp cho' : 'This quotation will be sent directly to'} <strong>{doc?.buyerName}</strong>.</p>}{action === 'Release' && <select aria-label={vi ? 'Lý do treo cần xử lý' : 'Hold to release'} value={holdId} onChange={e => setHoldId(e.target.value)}>{doc?.holds.filter(h => h.active).map(h => <option value={h.id} key={h.id}>{h.reason}</option>)}</select>}<label className="sales-check"><input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} />{vi ? 'Tôi đã kiểm tra chứng từ và có quyền thực hiện thao tác này.' : 'I reviewed the document and am authorized to perform this action.'}</label><footer className="sales-action-footer"><button type="submit" data-tone={actionTone(action)} disabled={busy || !consent}>{busy ? '…' : actionLabel(action, vi, doc?.kind)}</button><button type="button" disabled={busy} onClick={() => setAction('')}>{vi ? 'Đóng hộp thao tác' : 'Dismiss'}</button></footer></form></section></SalesActionDialog>}
      {validationNotice && <NoticeDialog message={validationNotice.message} onAcknowledge={acknowledgeValidation} />}
    </article></SalesDocumentFrame>
    : <>
      <dialog ref={searchDialog} className="list-search-dialog" aria-labelledby="sales-search-title" onClick={event => { if (event.target === event.currentTarget) searchDialog.current?.close() }}>
        <form key={searchFormKey} noValidate onSubmit={event => {
          event.preventDefault()
          const fromText = event.currentTarget.querySelector<HTMLInputElement>('#sales-search-from')?.value.trim()
          const toText = event.currentTarget.querySelector<HTMLInputElement>('#sales-search-to')?.value.trim()
          if (fromText && !searchDates.from || toText && !searchDates.to) { setSearchError(vi ? 'Nhập ngày hợp lệ theo định dạng dd/mm/yyyy.' : 'Enter valid dates as dd/mm/yyyy.'); return }
          if (searchDates.from && searchDates.to && searchDates.from > searchDates.to) { setSearchError(vi ? 'Từ ngày phải trước hoặc bằng đến ngày.' : 'The from date must be on or before the to date.'); return }
          setValidityDates({ ...searchDates }); setPage(1); searchDialog.current?.close()
        }}>
          <header><OverviewIcon name="document" size={22} /><h2 id="sales-search-title">{vi ? 'Điều kiện tìm chứng từ' : 'Search documents'}</h2></header>
          <div className="list-search-fields">
            <label htmlFor="sales-search-from" data-field-size="short"><span>{vi ? 'Hiệu lực từ ngày' : 'Expiry from date'}</span><LocalizedDateInput id="sales-search-from" dayFirst value={searchDates.from} max={searchDates.to || undefined} onChange={from => { setSearchDates(current => ({ ...current, from })); setSearchError('') }} /></label>
            <label htmlFor="sales-search-to" data-field-size="short"><span>{vi ? 'Đến ngày' : 'To date'}</span><LocalizedDateInput id="sales-search-to" dayFirst value={searchDates.to} min={searchDates.from || undefined} onChange={to => { setSearchDates(current => ({ ...current, to })); setSearchError('') }} /></label>
            {searchError && <p className="sales-error" role="alert">{searchError}</p>}
          </div>
          <footer><button type="button" onClick={() => { setSearchDates({ from: '', to: '' }); setSearchError(''); setSearchFormKey(current => current + 1) }}>{vi ? 'Xóa điều kiện' : 'Clear conditions'}</button><button type="submit" data-tone="primary"><OverviewIcon name="search" size={16} />{vi ? 'Tìm' : 'Search'}</button><button type="button" onClick={() => searchDialog.current?.close()}>{vi ? 'Hủy' : 'Cancel'}</button></footer>
        </form>
      </dialog>
      <section className="sales-register" aria-label={kindLabel(kind, vi)}>
        <div className="sales-toolbar">
          {kind !== 'Quotation' && <Link to={`/${user?.roles.includes('Seller') ? 'seller' : 'buyer'}/requests`} data-tone="primary"><OverviewIcon name="plus" size={16} />{vi ? 'Mới từ RFQ' : 'New from RFQ'}</Link>}
          <button type="button" disabled={!chosen} onClick={() => { if (chosen) void navigate(`${base}/${chosen.id}`) }}><OverviewIcon name="eye" size={16} />{vi ? 'Xem' : 'View'}</button>
          <button type="button" disabled={!chosen?.allowedActions.includes('Edit')} onClick={() => { if (chosen) void navigate(`${base}/${chosen.id}?edit=1`) }}><OverviewIcon name="edit" size={16} />{vi ? 'Sửa' : 'Edit'}</button>
          <button type="button" disabled={!chosen} onClick={() => { if (chosen && !printSales(chosen, vi)) setError(vi ? 'Cho phép mở cửa sổ để in chứng từ.' : 'Allow the print window to open.') }}><OverviewIcon name="print" size={16} />{vi ? 'In' : 'Print'}</button>
          <button type="button" aria-haspopup="dialog" onClick={() => { setSearchDates({ ...validityDates }); setSearchError(''); setSearchFormKey(current => current + 1); searchDialog.current?.showModal() }}><OverviewIcon name="search" size={16} />{vi ? 'Tìm' : 'Search'}</button>
          <ListCount total={data?.totalCount} shown={data?.items.length} />
          <button type="button" onClick={() => setAttempt(x => x + 1)}><OverviewIcon name="refresh" size={16} />{vi ? 'Tải lại' : 'Reload'}</button>
        </div>
        {!data && !error && <p role="status">{vi ? 'Đang tải chứng từ…' : 'Loading documents…'}</p>}
        {data && <>
          <div className="sales-grid"><table className="sales-register-table">
            <colgroup><col className="sales-col-select" /><col className="sales-col-date" /><col className="sales-col-number" /><col className="sales-col-party" /><col className="sales-col-destination" /><col className="sales-col-amount" /><col className="sales-col-currency" /><col className="sales-col-date" /><col className="sales-col-state" /></colgroup>
            <thead>
              <tr><th scope="col" aria-label={vi ? 'Chọn chứng từ' : 'Select document'} /><th scope="col">{vi ? 'Ngày' : 'Date'}</th><th scope="col">{vi ? 'Số chứng từ' : 'Number'}</th><th scope="col">{vi ? 'Đối tác' : 'Counterparty'}</th><th scope="col">{vi ? 'Nơi giao hàng' : 'Delivery destination'}</th><th scope="col">{vi ? 'Tiền' : 'Amount'}</th><th scope="col">{vi ? 'Tiền tệ' : 'Currency'}</th><th scope="col">{vi ? 'Hiệu lực đến' : 'Valid until'}</th><th scope="col">{vi ? 'Trạng thái' : 'Status'}</th></tr>
              <tr className="list-column-filters">
                <td>{query || state || validityDates.from || validityDates.to ? <button type="button" className="list-clear-filters" aria-label={vi ? 'Xóa bộ lọc' : 'Clear filters'} onClick={() => { setQuery(''); setState(''); setValidityDates({ from: '', to: '' }); setPage(1) }}><OverviewIcon name="close" size={15} /></button> : <span aria-hidden="true">*</span>}</td>
                <td /><td><input type="search" aria-label={vi ? 'Tìm số phiếu / đối tác' : 'Search number / counterparty'} maxLength={200} value={query} onChange={event => { setQuery(event.target.value); setPage(1) }} /></td><td /><td /><td /><td /><td />
                <td><select aria-label={vi ? 'Trạng thái' : 'Status'} value={state} onChange={event => { setState(event.target.value); setPage(1) }}><option value="">{vi ? 'Tất cả' : 'All'}</option>{states.map(value => <option key={value} value={value}>{stateLabel(value, vi)}</option>)}</select></td>
              </tr>
            </thead>
            <tbody>{data.items.map(d => <tr key={d.id} className={selected === d.id ? 'is-selected' : undefined} onDoubleClick={() => { void navigate(`${base}/${d.id}`) }}>
              <td><input type="radio" name="sales-document" checked={selected === d.id} onChange={() => setSelected(d.id)} aria-label={`${vi ? 'Chọn' : 'Select'} ${d.number}`} /></td>
              <td>{new Date(d.createdAt).toLocaleDateString(locale)}</td><td className="sales-register-number"><Link to={`${base}/${d.id}`}>{d.number}</Link></td><td className="sales-register-party">{d.isBuyer ? d.sellerName : d.buyerName}</td><td><span className="sales-register-destination" title={d.destination?.trim() ?? ''}>{d.destination?.trim() ?? ''}</span></td><td className="sales-number">{money(isCash(d.kind) ? d.paidAmount : d.total, d.currency)}</td><td>{d.currency}</td><td>{d.validUntil ? new Date(d.validUntil).toLocaleDateString(locale) : '—'}</td><td><span className="sales-state" data-state={d.completedAt ? 'Completed' : d.state}>{d.completedAt ? (vi ? 'Đã hoàn tất' : 'Completed') : stateLabel(d.state, vi)}{d.holds.some(h => h.active) ? ' ⏸' : ''}</span></td>
            </tr>)}</tbody>
          </table></div>
          {!data.items.length && <p>{vi ? 'Chưa có chứng từ phù hợp. Bắt đầu từ RFQ hoặc chứng từ nguồn đã chốt.' : 'No matching documents. Start from an RFQ or an accepted source document.'}</p>}
          <div className="sales-pagination"><span>{data.totalCount} {vi ? 'chứng từ' : 'documents'} · {page} / {Math.max(1, data.totalPages)}</span><button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{vi ? 'Trước' : 'Previous'}</button><button disabled={page >= data.totalPages} onClick={() => setPage(p => p + 1)}>{vi ? 'Sau' : 'Next'}</button></div>
        </>}
      </section>
    </>}

    {rfqChangeId && <ConfirmDialog title={vi ? 'Đổi RFQ nguồn?' : 'Change source RFQ?'} message={vi ? 'Hàng hóa và điều kiện đã nhập sẽ được thay bằng dữ liệu của RFQ mới.' : 'The current items and terms will be replaced with the new RFQ data.'}
      confirmLabel={vi ? 'Đổi RFQ' : 'Change RFQ'} onCancel={() => setRfqChangeId('')}
      onConfirm={() => { const next = rfqChangeId; setRfqChangeId(''); void selectQuotationRfq(next) }} />}
    {leaveRequest && <ConfirmDialog title={vi ? 'Bỏ thay đổi?' : 'Discard changes?'} message={vi ? 'Bạn có thay đổi chưa lưu.' : 'You have unsaved changes.'}
      confirmLabel={vi ? 'Bỏ thay đổi và đóng' : 'Discard and close'} onCancel={() => setLeaveRequest(null)}
      onConfirm={() => { const proceed = leaveRequest.proceed; setLeaveRequest(null); discardChanges(); proceed() }} />}

  </div>
}
