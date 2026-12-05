import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { salesSubmission, pendingSalesSubmission } from '../model/salesSubmission'
import { useSupplierChat } from '../providers/SupplierChatProvider'
import SalesActionDialog from '../components/SalesActionDialog'
import SalesDocumentActions from '../components/SalesDocumentActions'
import OrderDocumentActions from '../components/OrderDocumentActions'
import OrderSummary from '../components/OrderSummary'
import SalesPaymentTab from '../components/SalesPaymentTab'
import OrderPaymentPolicyBanner from '../components/OrderPaymentPolicyBanner'
import GoodsReceiptDialog from '../components/GoodsReceiptDialog'
import { paymentScheduleDescription } from '../model/paymentSchedule'
import { orderConfirmationDeliveryDate, shipmentDateLabel, shipmentToday } from '../model/shipmentDeadline'
import PaymentSummary from '../components/PaymentSummary'
import SalesHistory from '../components/SalesHistory'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { ApiError } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { tradeWorkspaceLabels } from '../../workspace/i18n/workspaceMessages'
import { tradeApi } from '../api/tradeApi'
import { salesApi, salesKinds, isCash } from '../api/salesApi'
import { kindLabel, actionLabel, salesError } from '../model/salesLabels'
import type { SalesDoc, SalesInput, SalesKind, SalesLine, SalesTeam, SalesAllocation } from '../api/salesApi'
import { printSales } from '../printing/printSales'
import { SalesFlowPanel } from '../components/SalesFlowPanel'
import OrderChangesPanel from '../components/OrderChangesPanel'
import OrderProcessPanel from '../components/OrderProcessPanel'
import CommissionPanel from '../components/CommissionPanel'
import ContractOrderProgress from '../components/ContractOrderProgress'
import SalesNavigation from '../components/SalesNavigation'
import MarketplaceSalesList from '../components/MarketplaceSalesList'
import SalesAttachments from '../components/SalesAttachments'
import type { PendingSalesFile } from '../components/SalesAttachments'
import { actionTone } from '../model/actionTone'
import { lateShipmentDiscountPreview, quotationPreview } from '../model/quotationPreview'
import QuotationRfqInput from '../components/QuotationRfqInput'
import QuotationAssistantButton from '../components/QuotationAssistantButton'
import type { QuotationDraft } from '../api/assistantApi'
import { quotationErrorTab, validateQuotation } from '../model/quotationValidation'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'
import { changeIncotermLocation, hasSeparateDapPlace, initializeIncotermLocation } from '../model/incotermLocation'
import type { TaxChoice } from '../model/taxCatalogue'
import SalesDocumentFrame from '../components/SalesDocumentFrame'
import QuotationHeaderFields from '../components/QuotationHeaderFields'
import DocumentHeaderFields from '../components/DocumentHeaderFields'
import SalesDeliveryTab from '../components/SalesDeliveryTab'
import SalesLinesTab from '../components/SalesLinesTab'
import SalesCostsTab from '../components/SalesCostsTab'
import SalesNotesTab from '../components/SalesNotesTab'
import FulfillmentHeaderFields from '../components/FulfillmentHeaderFields'
import SalesDocumentDetails from '../components/SalesDocumentDetails'
import { defaultValidityDates, draft, dayTime, emptyLine, registerKind } from '../model/salesDraft'
import NoticeDialog from '../../../shared/components/dialogs/NoticeDialog'
import ConfirmDialog from '../../../shared/components/dialogs/ConfirmDialog'
import '../styles/sales.css'
import '../styles/rfq-form.css'
import '../styles/quotation-form.css'
import '../styles/order-detail.css'

export default function SalesPage() {
  const routeLocation = useLocation()
  const { openChat } = useSupplierChat()
  const { id } = useParams()
  const [params] = useSearchParams()
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const seller = routeLocation.pathname.startsWith('/seller/')
  const base = seller ? '/seller/sales' : '/buyer/sales'
  const transactionsLabel = seller
    ? tradeWorkspaceLabels.sellerTransactions
    : tradeWorkspaceLabels.buyerTransactions
  const navigate = useNavigate()
  const [columns, setColumns] = useState({ number: '', partner: '', destination: '' })
  const [work, setWork] = useState(() =>
    seller && params.get('work') === 'Commission' ? 'Commission' : '',
  )
  const [kind, setKind] = useState('Order')
  const [state, setState] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Awaited<ReturnType<typeof salesApi.register>> | null>(null)
  const [doc, setDoc] = useState<SalesDoc | null>(null)
  const [orderDeliveryDate, setOrderDeliveryDate] = useState('')
  const [orderDeliveryError, setOrderDeliveryError] = useState('')
  const confirmationDeliveryDate = doc ? orderConfirmationDeliveryDate(doc) : null
  const needsOrderDeadline =
    doc?.kind === 'Order' &&
    (!confirmationDeliveryDate || confirmationDeliveryDate < shipmentToday(doc.paymentSchedule?.terms))
  const [editInput, setInput] = useState<SalesInput | null>(null)
  const [editing, setEditing] = useState(false)
  const directNewQuotation = !id && params.get('new') === 'quotation' && !!user?.roles.includes('Seller')
  const readOnlyQuotation =
    !editing && !directNewQuotation && !params.get('rfq') && !params.get('source') && doc?.kind === 'Quotation'
  const input = readOnlyQuotation && doc ? draft(doc) : editInput
  const [tab, setTab] = useState('lines')
  const [occurredOn, setOccurredOn] = useState('')
  const [actualShipmentOn, setActualShipmentOn] = useState<string | null>(null)
  const actualShipmentToday = doc?.paymentSchedule?.today ?? shipmentToday(doc?.paymentSchedule?.terms)
  const shipmentFormDate = actualShipmentOn ?? actualShipmentToday
  const [autoPayCommission, setAutoPayCommission] = useState(false)
  const [separateDapPlace, setSeparateDapPlace] = useState(false)
  const beginInput = (value: SalesInput) => {
    setSendConsent(false)
    setActualShipmentOn(null)
    setSeparateDapPlace(hasSeparateDapPlace(value))
    setInput(initializeIncotermLocation(value))
  }
  const [team, setTeam] = useState<SalesTeam[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [action, setAction] = useState('')
  const [message, setMessage] = useState('')
  const [consent, setConsent] = useState(false)
  const [holdId, setHoldId] = useState('')
  const [sendConsent, setSendConsent] = useState(false)
  const [allocationDraft, setAllocationDraft] = useState<SalesAllocation[]>([])
  const [shared, setShared] = useState(true)
  const [pendingFiles, setPendingFiles] = useState<PendingSalesFile[]>([])
  const [uploadingFile, setUploadingFile] = useState('')
  const pendingSaved = useRef<{ id: string; fingerprint: string } | null>(null)
  const [selectedLine, setSelectedLine] = useState(0)
  const [deadlineInvalid, setDeadlineInvalid] = useState(false)
  const [quotationDrafting, setQuotationDrafting] = useState(false)
  const [quotationErrors, setQuotationErrors] = useState<Record<string, string>>({})
  const [validationNotice, setValidationNotice] = useState<{ key: string; message: string } | null>(null)
  const [leaveRequest, setLeaveRequest] = useState<{ proceed: () => void } | null>(null)
  const allowUnload = useRef(false)
  const documentForm = useRef<HTMLFormElement>(null)
  const [evidenceFocus, setEvidenceFocus] = useState(0)
  useLayoutEffect(() => {
    if (!evidenceFocus || tab !== 'files') return
    const control = documentForm.current?.querySelector<HTMLButtonElement>('[data-add-sales-file]')
    control?.focus()
    control?.scrollIntoView({ block: 'nearest' })
  }, [evidenceFocus, tab])
  function requireEvidence() {
    setAction('')
    setTab('files')
    setError('')
    setValidationNotice({
      key: 'evidence',
      message: vi
        ? 'Bắt buộc đính kèm minh chứng chuyển / nhận tiền trước khi gửi phiếu. Vui lòng thêm tệp tại mục Minh chứng thanh toán.'
        : 'Attach evidence of the transfer or receipt of funds before sending. Add a file under Payment proof.',
    })
  }
  const [draftDate] = useState(() => new Date())
  const [reservedNumber, setReservedNumber] = useState('')
  const [rfqChangeId, setRfqChangeId] = useState('')
  const numberKeys = useRef(new Map<string, string>())
  const [validityDates, setValidityDates] = useState(defaultValidityDates)
  const [parties, setParties] = useState({ buyer: '', seller: '' })
  const command = useRef({ body: '', key: randomUuid() })
  const viRef = useRef(vi)
  useEffect(() => {
    viRef.current = vi
  }, [vi])
  const rfqId = params.get('rfq')
  const sourceId = params.get('source')
  const newKind = params.get('kind') as SalesKind | null
  const isNew = !!rfqId || !!sourceId || directNewQuotation
  const editRequested = params.get('edit') === '1'
  const requestedTab = params.get('tab')
  const loadKey = JSON.stringify([
    id,
    rfqId,
    sourceId,
    newKind,
    kind,
    state,
    query,
    work,
    columns,
    page,
    attempt,
    editRequested,
    directNewQuotation,
    validityDates.from,
    validityDates.to,
    requestedTab,
  ])
  const [loadedKey, setLoadedKey] = useState('')
  const documentRequested = !!id || isNew
  useEffect(() => {
    if (isNew || doc?.kind !== 'Quotation' || !doc.validUntil) return
    const remaining = new Date(doc.validUntil).getTime() - Date.now()
    if (remaining <= 0) return
    const timer = window.setTimeout(() => setAttempt((value) => value + 1), Math.min(remaining + 25, 2147483647))
    return () => window.clearTimeout(timer)
  }, [doc?.kind, doc?.validUntil, isNew])
  const awaitingDocument = documentRequested && (loadedKey !== loadKey || (!doc && !editing))
  const keyFor = (body: unknown) => {
    const value = JSON.stringify(body)
    if (command.current.body !== value) command.current = { body: value, key: randomUuid() }
    return command.current.key
  }
  const money = (value: number, currency = doc?.currency ?? input?.currency ?? 'VND') =>
    new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value)
  useEffect(() => {
    pendingSaved.current = null
    setPendingFiles([])
    setUploadingFile('')
    const c = new AbortController()
    setError('')
    setDoc(null)
    setOrderDeliveryDate('')
    setOrderDeliveryError('')
    setData(null)
    setInput(null)
    setEditing(false)
    setTab('lines')
    setAction('')
    setSelectedLine(0)
    setReservedNumber('')
    const load = async () => {
      if (newKind === 'Invoice' || newKind === 'Credit' || kind === 'Invoice' || kind === 'Credit') {
        setKind('Order')
        void navigate(base, { replace: true })
        return
      }
      if (id) {
        const value = await salesApi.get(id, c.signal)
        if (c.signal.aborted) return
        if (value.kind === 'Invoice' || value.kind === 'Credit') {
          void navigate(base, { replace: true })
          return
        }
        setDoc(value)
        if (
          value.kind === 'Payment' &&
          value.isBuyer &&
          value.state === 'Draft' &&
          value.allowedActions.includes('Edit')
        ) {
          beginInput(draft(value))
          setEditing(true)
          setTab('files')
        } else if (value.kind === 'Payment' && !value.isBuyer) setTab('files')
        else if (editRequested && value.allowedActions.includes('Edit')) {
          beginInput(draft(value))
          setEditing(true)
        } else if (value.kind === 'Order') {
          setTab(
            requestedTab === 'payment'
              ? 'payment'
              : !value.isBuyer &&
                  (requestedTab === 'commission' || value.workflowStatus?.startsWith('AwaitingCommission'))
                ? 'commission'
                : requestedTab === 'flow' || requestedTab === 'delivery'
                  ? 'delivery'
                  : requestedTab === 'process'
                    ? 'process'
                    : value.allowedActions.includes('ConfirmOrder')
                      ? 'delivery'
                      : 'lines',
          )
          const requestedAction: unknown = routeLocation.state?.salesAction
          if (typeof requestedAction === 'string') {
            if (value.allowedActions.includes(requestedAction) && value.state !== 'Cancelled') {
              if (requestedAction === 'AttachEvidence') setTab('files')
              else if (requestedAction === 'ConfirmOrder') setTab('delivery')
              else {
                setAction(requestedAction)
                setMessage('')
                setConsent(false)
                setAllocationDraft([])
                setHoldId(value.holds.find((hold) => hold.active)?.id ?? '')
              }
            } else
              setError(
                viRef.current
                  ? 'Thao tác không còn khả dụng. Vui lòng kiểm tra trạng thái mới nhất của đơn hàng.'
                  : 'This action is no longer available. Review the latest order status.',
              )
            void navigate(`${base}/${value.id}`, { replace: true, state: null })
          }
        }
      } else if (sourceId && newKind && salesKinds.includes(newKind)) {
        if (newKind === 'Issue' || newKind === 'Receipt') {
          void navigate(`${base}/${sourceId}`, { replace: true })
          return
        }
        const source = await salesApi.get(sourceId, c.signal)
        if (newKind === 'Payment' && !source.allowedActions.includes('Create:Payment')) {
          if (!c.signal.aborted) void navigate(`${base}/${source.id}`, { replace: true })
          return
        }
        const value = draft(source, newKind)
        if (isCash(newKind)) {
          value.paymentDate = source.paymentSchedule?.today ?? dayTime(new Date().toISOString()).slice(0, 10)
          const installment = source.paymentSchedule?.installments.find(
            (row) => row.key === params.get('installmentKey'),
          )
          if (installment && ['Payment', 'Advance'].includes(newKind)) {
            const requestedAmount = Number(params.get('amount'))
            value.paidAmount =
              requestedAmount > 0
                ? Math.min(requestedAmount, installment.outstanding)
                : Math.max(0, installment.outstanding - installment.pending)
            value.paymentApplications = [{ installmentKey: installment.key, amount: value.paidAmount }]
          } else if (newKind === 'Payment' && source.paymentSchedule) {
            const due = source.paymentSchedule.installments.find(
              (row) =>
                row.outstanding > row.pending &&
                (row.requiredBeforeDelivery || (row.dueOn && row.dueOn <= source.paymentSchedule!.today)),
            )
            if (due) {
              value.paidAmount = due.outstanding - due.pending
              value.paymentApplications = [{ installmentKey: due.key, amount: value.paidAmount }]
            }
          } else if (newKind === 'Advance' && source.paymentSchedule) {
            const advance = source.paymentSchedule.installments.find(
              (row) => row.requiredBeforeDelivery && row.outstanding > 0,
            )
            if (advance) {
              value.paidAmount = Math.max(0, advance.outstanding - advance.pending)
              value.paymentApplications = [{ installmentKey: advance.key, amount: value.paidAmount }]
            }
          }
        }
        if (!isCash(newKind)) {
          const available = await salesApi.sourceLines(sourceId, newKind, c.signal)
          value.lines = value.lines
            .map((l) => {
              const quantity = available.find((a) => a.lineId === l.sourceLineId)?.available ?? 0
              return { ...l, quantity, acceptedQuantity: ['Receipt', 'Inspection'].includes(newKind) ? quantity : 0 }
            })
            .filter((l) => l.quantity > 0)
          if (!value.lines.length) throw new ApiError(409, undefined, 'SOURCE_QUANTITY_EXCEEDED')
        }
        if (newKind === 'Contract') {
          const numberKey = `Contract:${sourceId}`
          const reservationKey = numberKeys.current.get(numberKey) ?? randomUuid()
          numberKeys.current.set(numberKey, reservationKey)
          const reservation = await salesApi.reserveContractNumber(sourceId, reservationKey, c.signal)
          value.numberReservationKey = reservation.requestKey
          if (!c.signal.aborted) setReservedNumber(reservation.number)
        }
        if (!c.signal.aborted) {
          setDoc(source)
          beginInput(value)
          setEditing(true)
          if (isCash(newKind)) setTab('files')
        }
      } else if (directNewQuotation) {
        setReservedNumber('')
        setParties({ buyer: '', seller: user?.displayName ?? '' })
        beginInput(draft())
        setEditing(true)
      } else if (rfqId) {
        const rfq = await tradeApi.detail(rfqId, c.signal)
        if (rfq.quotationId) {
          if (!c.signal.aborted) void navigate(`${base}/${rfq.quotationId}`, { replace: true })
          return
        }
        const value = draft()
        value.rfqId = rfq.id
        const reservationKey = numberKeys.current.get(rfq.id) ?? randomUuid()
        numberKeys.current.set(rfq.id, reservationKey)
        const reservation = await salesApi.reserveQuotationNumber(rfq.id, reservationKey, c.signal)
        value.numberReservationKey = reservation.requestKey
        if (!c.signal.aborted) setReservedNumber(reservation.number)
        if (!c.signal.aborted) setParties({ buyer: rfq.buyerName, seller: rfq.sellerName })
        value.market = rfq.terms?.market ?? 'Domestic'
        value.currency = rfq.terms?.currency || 'VND'
        value.destination = rfq.terms?.destination ?? ''
        value.paymentTerms = rfq.terms?.paymentTerms ?? ''
        value.packaging = rfq.terms?.packaging ?? ''
        value.neededOn = rfq.terms?.neededOn ?? null
        value.incoterm = rfq.terms?.incoterm ?? ''
        value.incotermPlace = rfq.terms?.incotermPlace ?? ''
        value.deliveryMethod = rfq.terms?.deliveryMethod ?? ''
        value.lines = rfq.items.map((l) => ({ ...emptyLine(), ...l }))
        if (!c.signal.aborted) {
          beginInput(value)
          setEditing(true)
        }
      } else {
        const from = validityDates.from ? new Date(`${validityDates.from}T00:00:00`) : null
        const before = validityDates.to ? new Date(`${validityDates.to}T00:00:00`) : null
        if (before) before.setDate(before.getDate() + 1)
        const list = await salesApi.register(
          kind,
          state,
          query,
          page,
          c.signal,
          { from: from?.toISOString(), before: before?.toISOString() },
          columns,
          kind === 'Order' ? work : undefined,
        )
        if (!c.signal.aborted) setData(list)
      }
    }
    void load()
      .catch((e) => {
        if (!c.signal.aborted) setError(salesError(e, viRef.current))
      })
      .finally(() => {
        if (!c.signal.aborted) setLoadedKey(loadKey)
      })
    return () => c.abort()
  }, [
    id,
    rfqId,
    sourceId,
    newKind,
    kind,
    state,
    query,
    work,
    columns,
    page,
    attempt,
    editRequested,
    directNewQuotation,
    validityDates,
    loadKey,
    requestedTab,
  ])
  useEffect(() => {
    if (!id || !doc || doc.id !== id || isNew || editing || busy || action || pendingFiles.length || awaitingDocument)
      return
    const controller = new AbortController()
    let refreshing = false
    const refresh = async () => {
      if (document.hidden || refreshing) return
      refreshing = true
      try {
        const updated = await salesApi.get(id, controller.signal)
        if (!controller.signal.aborted) {
          // Related payments and shipments can change without changing the document version.
          setDoc((current) =>
            current === doc && JSON.stringify(current) !== JSON.stringify(updated) ? updated : current,
          )
        }
      } catch {
        // Keep the current form usable; the next refresh retries transient failures.
      } finally {
        refreshing = false
      }
    }
    const onFocus = () => {
      void refresh()
    }
    const timer = window.setInterval(onFocus, 5000)
    window.addEventListener('focus', onFocus)
    window.addEventListener('vygo:bank-payment', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('vygo:bank-payment', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [id, doc, isNew, editing, busy, action, pendingFiles.length, awaitingDocument])
  useEffect(() => {
    if (!id || tab !== 'history') return
    const c = new AbortController()
    void salesApi
      .team(c.signal)
      .then((value) => {
        if (!c.signal.aborted) setTeam(value)
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(salesError(e, vi))
      })
    return () => c.abort()
  }, [id, tab, attempt, vi])
  useEffect(() => {
    if (!editing) return
    const prevent = (e: BeforeUnloadEvent) => {
      if (!allowUnload.current) e.preventDefault()
    }
    window.addEventListener('beforeunload', prevent)
    const leave = (e: MouseEvent) => {
      const anchor = e.target instanceof Element ? e.target.closest('a[href]') : null
      if (
        !(anchor instanceof HTMLAnchorElement) ||
        anchor.download ||
        anchor.target === '_blank' ||
        e.button !== 0 ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        anchor.href === location.href
      )
        return
      e.preventDefault()
      e.stopPropagation()
      if (busy) return
      const destination = new URL(anchor.href)
      setLeaveRequest({
        proceed: () => {
          if (destination.origin === window.location.origin)
            void navigate(destination.pathname + destination.search + destination.hash)
          else {
            allowUnload.current = true
            window.location.assign(destination.href)
          }
        },
      })
    }
    document.addEventListener('click', leave, true)
    return () => {
      window.removeEventListener('beforeunload', prevent)
      document.removeEventListener('click', leave, true)
    }
  }, [editing, busy, navigate])
  function requestLeave(proceed: () => void) {
    if (busy) return
    if (editing) setLeaveRequest({ proceed })
    else proceed()
  }
  function discardChanges() {
    setEditing(false)
    setInput(null)
    setPendingFiles([])
    pendingSaved.current = null
    setQuotationErrors({})
    setValidationNotice(null)
    setDeadlineInvalid(false)
  }
  const update = <K extends keyof SalesInput>(key: K, value: SalesInput[K]) => {
    if (readOnlyQuotation) return
    if (key === 'incoterm' && value !== input?.incoterm) setSeparateDapPlace(false)
    setInput((current) => (current ? changeIncotermLocation(current, { [key]: value }, separateDapPlace) : current))
    setQuotationErrors((current) => {
      const next = { ...current }
      delete next[key]
      return next
    })
  }
  const applyQuotationDraft = (suggestion: QuotationDraft) => {
    if (readOnlyQuotation) return
    setInput((current) => {
      if (!current || current.rfqId !== suggestion.rfqId) return current
      const lines = current.lines.map((line, index) => {
        const proposed = suggestion.lines.find((item) => item.index === index)
        if (!proposed) return line
        return {
          ...line,
          unitPrice: proposed.unitPrice ?? line.unitPrice,
          specifications: proposed.specifications || line.specifications,
        }
      })
      const summary = `[${vi ? 'Trợ lý AI' : 'AI assistant'}] ${suggestion.internalSummary}`
      const internalNotes =
        suggestion.internalSummary && !current.internalNotes?.includes(summary)
          ? [current.internalNotes, summary].filter(Boolean).join('\n\n').slice(0, 3000)
          : current.internalNotes
      return {
        ...current,
        lines,
        notes: suggestion.notes || current.notes,
        paymentTerms: suggestion.paymentTerms || current.paymentTerms,
        packaging: suggestion.packaging || current.packaging,
        internalNotes,
        validUntil: new Date(Date.now() + suggestion.validityDays * 86400000).toISOString(),
        ...(suggestion.deliveryLeadDays != null
          ? { deliveryMode: 'ProcessingTime' as const, deliveryLeadDays: suggestion.deliveryLeadDays }
          : {}),
      }
    })
    setDeadlineInvalid(false)
    setQuotationErrors({})
  }
  const chooseDapPlace = (separate: boolean) => {
    setSeparateDapPlace(separate)
    if (!separate) setInput((current) => (current ? { ...current, incotermPlace: current.destination } : current))
    setQuotationErrors((current) => {
      const next = { ...current }
      delete next.incotermPlace
      return next
    })
  }
  const line = (index: number, key: keyof SalesLine, value: unknown) => {
    if (readOnlyQuotation) return
    setInput((current) =>
      current
        ? { ...current, lines: current.lines.map((l, i) => (i === index ? { ...l, [key]: value } : l)) }
        : current,
    )
    setQuotationErrors((current) => {
      const next = { ...current }
      delete next[`lines.${index}.${key}`]
      return next
    })
  }
  const changeLineTax = (index: number, tax: TaxChoice) => {
    setInput((current) =>
      current
        ? {
            ...current,
            lines: current.lines.map((item, i) =>
              i === index ? { ...item, taxCode: tax.code, taxTreatment: tax.treatment, taxRate: tax.rate } : item,
            ),
          }
        : current,
    )
    setQuotationErrors((current) => {
      const next = { ...current }
      delete next[`lines.${index}.taxTreatment`]
      delete next[`lines.${index}.taxRate`]
      return next
    })
  }
  useEffect(() => {
    documentForm.current?.querySelectorAll<HTMLElement>('[data-quotation-field]').forEach((wrapper) => {
      const control = wrapper.querySelector('input:not([aria-hidden="true"]), select, textarea')
      control?.setAttribute('aria-invalid', String(!!quotationErrors[wrapper.dataset.quotationField ?? '']))
      control?.setAttribute(
        'aria-required',
        String(!!control.hasAttribute('required') || !!wrapper.querySelector(':scope > .quotation-required')),
      )
    })
  }, [quotationErrors, tab, editing])
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!editing || !input || busy || quotationDrafting) return
    if (
      input.kind === 'Order' &&
      input.deliveryMode &&
      lockedPrice &&
      (!input.requestedDeliveryOn || input.requestedDeliveryOn < shipmentToday(input.paymentScheduleTerms))
    ) {
      setTab('delivery')
      setValidationNotice({
        key: 'order-requested-delivery',
        message: vi
          ? 'Chọn ngày bàn giao mong muốn từ ngày đặt hàng trở đi.'
          : 'Choose a delivery date on or after the order date.',
      })
      return
    }
    if (
      input.kind === 'Order' &&
      !lockedPrice &&
      (!input.shipByOn || input.shipByOn < shipmentToday(input.paymentScheduleTerms))
    ) {
      setValidationNotice({
        key: 'order-ship-by',
        message: vi
          ? 'Nhập hạn bàn giao từ hôm nay trở đi trước khi gửi đơn.'
          : 'Enter a shipment deadline today or later before sending the order.',
      })
      return
    }
    if (
      input.kind === 'Contract' &&
      (!input.effectiveFrom || !input.effectiveUntil || input.effectiveUntil < input.effectiveFrom)
    ) {
      const key = !input.effectiveFrom ? 'effectiveFrom' : 'effectiveUntil'
      const message = !input.effectiveFrom
        ? vi
          ? 'Nhập ngày hiệu lực hợp đồng.'
          : 'Enter the contract effective date.'
        : !input.effectiveUntil
          ? vi
            ? 'Nhập ngày hết hiệu lực hợp đồng.'
            : 'Enter the contract expiry date.'
          : vi
            ? 'Ngày hết hiệu lực phải bằng hoặc sau ngày hiệu lực.'
            : 'The expiry date must be on or after the effective date.'
      setValidationNotice({ key, message })
      return
    }
    if (input.kind === 'Contract') {
      const invalid = documentForm.current?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        'input:invalid, select:invalid, textarea:invalid',
      )
      if (invalid) {
        const label = invalid.closest('label')?.querySelector('span')?.textContent?.replace(/\*/g, '').trim()
        setValidationNotice({
          key: 'contract-form',
          message: vi
            ? `Nhập thông tin hợp lệ${label ? `: ${label}` : ''}.`
            : `Enter a valid value${label ? `: ${label}` : ''}.`,
        })
        return
      }
    }
    if (
      ['Quotation', 'Contract', 'Order'].includes(input.kind) &&
      !input.paymentScheduleTerms &&
      !(input.kind === 'Order' && doc?.isBuyer && !doc.sellerEditingProposal)
    ) {
      setTab('payment')
      setError(
        vi
          ? 'Chọn Điều kiện thanh toán ở phần thông tin chung và kiểm tra lịch trước khi gửi.'
          : 'Choose Payment terms in the document header and review the schedule before sending.',
      )
      return
    }
    const sendQuotation = input.kind === 'Quotation'
    const shipmentOn = input.kind === 'Delivery' ? shipmentFormDate : undefined
    if (input.kind === 'Delivery' && (!shipmentOn || shipmentOn > actualShipmentToday)) {
      setError(vi ? 'Nhập ngày bàn giao thực tế đến hôm nay.' : 'Enter the actual shipment date, no later than today.')
      return
    }
    if (
      isCash(input.kind) &&
      !pendingFiles.some((file) => file.shared) &&
      !((!isNew || pendingSaved.current) && doc?.files.some((file) => file.shared))
    ) {
      requireEvidence()
      return
    }
    if (sendQuotation && !sendConsent) return
    if (directNewQuotation && !input.rfqId) {
      setError(vi ? 'Chọn RFQ nguồn để lập báo giá.' : 'Choose a source RFQ to create the quotation.')
      return
    }
    if (input.kind === 'Quotation' && !checkQuotation(input)) return
    if (input.kind === 'Quotation' && deadlineInvalid) {
      setError(
        vi
          ? 'Nhập hạn xác nhận hợp lệ theo định dạng dd/mm/yyyy HH:mm.'
          : 'Enter a valid confirmation deadline as dd/mm/yyyy HH:mm.',
      )
      return
    }
    setBusy(true)
    setError('')
    let submitting = false
    try {
      const fingerprint = JSON.stringify(input)
      const previous = pendingSaved.current ? await salesApi.get(pendingSaved.current.id) : null
      const body = {
        ...input,
        paymentApplications: input.paymentApplications?.map((application) =>
          input.paymentApplications?.length === 1 ? { ...application, amount: input.paidAmount } : application,
        ),
        expectedVersion: previous?.version ?? input.expectedVersion,
      }
      let value =
        previous && pendingSaved.current?.fingerprint === fingerprint
          ? previous
          : await salesApi.save(previous?.id ?? (isNew ? null : (doc?.id ?? null)), {
              ...body,
              requestKey: keyFor(body),
            })
      pendingSaved.current = { id: value.id, fingerprint }
      setDoc(value)
      if (input.kind === 'Contract' && input.sourceId) numberKeys.current.delete(`Contract:${input.sourceId}`)
      const persistedIds = new Set(value.files.map((file) => file.id))
      setPendingFiles((current) => current.filter((entry) => !persistedIds.has(entry.id)))
      for (const entry of pendingFiles.filter((entry) => !persistedIds.has(entry.id))) {
        setUploadingFile(entry.id)
        const file = await salesApi.upload(value.id, entry.file, entry.shared, entry.id)
        setPendingFiles((current) => current.filter((pending) => pending.id !== entry.id))
        setDoc((current) =>
          current?.id === value.id
            ? { ...current, files: [...current.files.filter((existing) => existing.id !== file.id), file] }
            : current,
        )
      }
      if (pendingFiles.length) value = await salesApi.get(value.id)
      const action = pendingSalesSubmission(value)
      if (action) {
        submitting = true
        const message = sendQuotation ? (input.actionMessage ?? '') : ''
        value = await salesApi.act(
          value,
          action,
          message,
          keyFor({ id: value.id, version: value.version, action, message, shipmentOn }),
          undefined,
          shipmentOn,
        )
      }
      pendingSaved.current = null
      setEditing(false)
      setInput(null)
      setDoc(value)
      if (value.kind === 'Order') setTab('lines')
      if (value.id !== id) void navigate(`${base}/${value.id}`)
    } catch (e) {
      if (pendingSaved.current) {
        try {
          const saved = await salesApi.get(pendingSaved.current.id)
          setDoc(saved)
          const uploadedIds = new Set(saved.files.map((file) => file.id))
          setPendingFiles((current) => current.filter((entry) => !uploadedIds.has(entry.id)))
        } catch {
          /* Retain the saved ID and upload keys so the next attempt can safely resume. */
        }
        if (!submitting) setTab('files')
        setError(
          (vi
            ? 'Chưa gửi xong chứng từ. Dữ liệu đã nhập được giữ lại; bấm gửi để thử lại. '
            : 'Submission is incomplete. Your input is preserved; submit again to retry. ') + salesError(e, vi),
        )
      } else setError(salesError(e, vi))
      if (e instanceof ApiError && e.code === 'PAYMENT_EVIDENCE_REQUIRED') requireEvidence()
    } finally {
      setUploadingFile('')
      setBusy(false)
    }
  }
  async function selectAttachments(files: File[]) {
    if (busy || !files.length) return
    if ((!isNew || pendingSaved.current ? (doc?.files.length ?? 0) : 0) + pendingFiles.length + files.length > 10) {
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
          ? 'Chọn tệp PDF, PNG hoặc JPEG hợp lệ, tối đa 5 MB/tệp, tên tối đa 200 ký tự.'
          : 'Choose valid PDF, PNG or JPEG files up to 5 MB each, with names up to 200 characters.',
      )
      return
    }
    if (!editing && (doc?.canAddAttachments || doc?.allowedActions.includes('AttachEvidence'))) {
      setBusy(true)
      setError('')
      try {
        for (const file of files) {
          setUploadingFile(file.name)
          await salesApi.upload(doc.id, file, isCash(doc.kind) || doc.isBuyer || shared, randomUuid())
          const updated = await salesApi.get(doc.id)
          setDoc(updated)
        }
      } catch (reason) {
        setError(salesError(reason, vi))
      } finally {
        setBusy(false)
        setUploadingFile('')
      }
      return
    }
    if (!editing && doc) {
      beginInput(draft(doc))
      setEditing(true)
    }
    setPendingFiles((current) => [
      ...current,
      ...files.map((file) => ({
        id: randomUuid(),
        file,
        shared: isCash(input?.kind ?? doc?.kind ?? kind) || !!doc?.isBuyer || shared,
      })),
    ])
    setError('')
  }
  async function removeAttachment(file: { id: string }) {
    if (!doc || busy) return
    setBusy(true)
    setError('')
    try {
      const updated = await salesApi.deleteFile(doc.id, file.id)
      setDoc(updated)
      setInput((current) => (current ? { ...current, expectedVersion: updated.version } : current))
    } catch (e) {
      setError(salesError(e, vi))
    } finally {
      setBusy(false)
    }
  }
  function chooseAction(name: string) {
    if (!doc) return
    if (
      name === 'PlaceOrder' &&
      doc.deliveryMode &&
      doc.allowedActions.includes('Edit') &&
      (!doc.requestedDeliveryOn || doc.requestedDeliveryOn < shipmentToday(doc.paymentSchedule?.terms))
    ) {
      beginInput(draft(doc))
      setEditing(true)
      setTab('delivery')
      return
    }
    if (name === 'ConfirmOrder') {
      void confirmOrder()
      return
    }
    if (name === 'Submit' && needsOrderDeadline && doc.allowedActions.includes('Edit')) {
      beginInput(draft(doc))
      setEditing(true)
      setTab('delivery')
      return
    }
    if (name === 'Accept' && needsOrderDeadline && doc.allowedActions.includes('RequestChange')) {
      setAction('RequestChange')
      setMessage(
        vi ? 'Vui lòng bổ sung hạn bàn giao từ hôm nay trở đi.' : 'Please provide a shipment deadline today or later.',
      )
      setConsent(false)
      setError('')
      return
    }
    if (name === 'Revise' && doc.kind === 'Quotation' && !doc.isBuyer) {
      if (busy) return
      setBusy(true)
      setError('')
      void salesApi
        .act(doc, 'Revise', '', keyFor({ id: doc.id, version: doc.version, action: 'Revise', message: '' }))
        .then((value) => {
          void navigate(`${base}/${value.id}?edit=1`)
        })
        .catch((error) => setError(salesError(error, vi)))
        .finally(() => setBusy(false))
      return
    }
    if (doc.kind === 'Quotation' && ['Submit', 'SendQuote', 'Publish'].includes(name)) {
      const value = draft(doc)
      if (!checkQuotation(value)) {
        beginInput(value)
        setEditing(true)
        return
      }
    }
    if (name === 'AcknowledgeDelivery') {
      setAction('ReceiveGoods')
      return
    }
    if (name === 'AttachEvidence') {
      setTab('files')
      return
    }
    if (name === 'Edit') {
      beginInput(draft(doc))
      if (doc.kind !== 'Order' || tab !== 'delivery') setTab('lines')
      setEditing(true)
      return
    }
    if (
      isCash(doc.kind) &&
      ['Confirm', 'SubmitPayment', 'SubmitDocument'].includes(name) &&
      !doc.files.some((file) => file.shared)
    ) {
      requireEvidence()
      return
    }
    if (name.startsWith('Create:')) {
      void navigate(`${base}?source=${doc.id}&kind=${name.slice(7)}`)
      return
    }
    setOccurredOn(
      doc.kind === 'Delivery'
        ? (doc.goodsReceiptToday ?? shipmentToday(doc.paymentSchedule?.terms))
        : (doc.paymentDate ?? dayTime(new Date().toISOString()).slice(0, 10)),
    )
    setAction(name)
    setAllocationDraft([])
    setMessage(
      name === 'SendQuote'
        ? (draft(doc).actionMessage ?? '')
        : name === 'Close' && doc.kind === 'Order'
          ? doc.operations?.shipmentCancellation
            ? vi
              ? 'Đồng ý hủy phần hàng chưa bàn giao.'
              : 'Agreed to cancel the unshipped goods.'
            : doc.isBuyer && doc.operations?.shipmentDeadlineStatus === 'ShipmentOverdue'
              ? vi
                ? 'Yêu cầu hủy phần hàng chưa bàn giao do quá hạn.'
                : 'Cancel the unshipped goods after the shipment deadline.'
              : ''
          : '',
    )
    setConsent(false)
    setError('')
    setHoldId(doc.holds.find((h) => h.active)?.id ?? '')
  }
  async function confirmOrder() {
    const action = 'ConfirmOrder'
    if (!doc || busy || !doc.allowedActions.includes(action)) return
    const shipByOn = orderDeliveryDate
    setTab('delivery')
    if (!shipByOn || shipByOn < shipmentToday(doc.paymentSchedule?.terms)) {
      setOrderDeliveryError(
        !shipByOn
          ? vi
            ? 'Nhập ngày bàn giao để xác nhận đơn.'
            : 'Enter a delivery date to confirm the order.'
          : vi
            ? 'Ngày bàn giao phải từ hôm nay trở đi.'
            : 'The delivery date must be today or later.',
      )
      requestAnimationFrame(() =>
        documentForm.current?.querySelector<HTMLInputElement>('#order-confirmation-delivery-date')?.focus(),
      )
      return
    }
    // Older APIs accepted the command but ignored the date supplied by the seller.
    if (doc.allowedActions.includes('ProposeShipmentDeadline')) {
      setError(
        vi
          ? 'Backend đang chạy phiên bản cũ. Khởi động lại API rồi xác nhận để lưu đúng ngày bàn giao.'
          : 'Restart the API on the updated version before confirming so it saves the selected delivery date.',
      )
      return
    }
    setBusy(true)
    setError('')
    try {
      setDoc(await salesApi.confirmOrder(doc, shipByOn, keyFor({ id: doc.id, version: doc.version, action, shipByOn })))
    } catch (error) {
      setError(salesError(error, vi))
    } finally {
      setBusy(false)
    }
  }
  async function act(e: FormEvent) {
    e.preventDefault()
    if (!doc || busy || (!['PlaceOrder', 'Confirm', 'SubmitPayment'].includes(action) && !consent)) return
    if (
      isCash(doc.kind) &&
      ['Confirm', 'SubmitPayment', 'SubmitDocument'].includes(action) &&
      !doc.files.some((file) => file.shared)
    ) {
      requireEvidence()
      return
    }
    setBusy(true)
    setError('')
    try {
      const result =
        action === 'Allocate'
          ? await salesApi.allocate(doc, allocationDraft, keyFor({ id: doc.id, version: doc.version, allocationDraft }))
          : await salesApi.act(
              doc,
              action,
              message,
              keyFor({ id: doc.id, version: doc.version, action, message, holdId, occurredOn }),
              holdId || undefined,
              occurredOn || undefined,
            )
      setAction('')
      setDoc(result)
      if (action === 'ProposeChange' && result.allowedActions.includes('Edit')) {
        beginInput(draft(result))
        setEditing(true)
        setTab(tab === 'delivery' ? 'delivery' : 'lines')
      }
      if (action === 'Finalize') setTab(doc.kind === 'Order' ? 'lines' : 'flow')
      if (result.id !== doc.id) void navigate(`${base}/${result.id}`)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'PAYMENT_EVIDENCE_REQUIRED') requireEvidence()
      else setError(salesError(e, vi))
    } finally {
      setBusy(false)
    }
  }
  async function download(file: { id: string; name: string }) {
    if (!doc) return
    try {
      const blob = await salesApi.download(doc.id, file.id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = file.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setError(salesError(e, vi))
    }
  }
  const field = (label: string, key: keyof SalesInput, type = 'text', size = 'standard') => {
    const deliveryDate = key === 'neededOn' || key === 'shipByOn' || key === 'quotedDeliveryOn'
    const dateId = deliveryDate ? `sales-delivery-${key}` : undefined
    const value = String(input?.[key] ?? '')
    const readOnly =
      !!lockedPrice &&
      [
        'paymentTerms',
        'shipByOn',
        'deliveryMethod',
        'packaging',
        'incoterm',
        'incotermPlace',
        'documentDiscount',
        'fee',
        'feeTaxRate',
      ].includes(key)
    return (
      <label data-field-size={size} htmlFor={dateId} className={deliveryDate ? 'sales-delivery-date' : undefined}>
        <span>{label}</span>
        {quoteControl(
          key,
          deliveryDate && !readOnly ? (
            <LocalizedDateInput
              id={`sales-delivery-${key}`}
              dayFirst
              value={value}
              onChange={(date) => update(key, date || null)}
            />
          ) : (
            <input
              id={dateId}
              type={deliveryDate ? 'text' : type}
              readOnly={readOnly}
              value={deliveryDate ? formatCalendarDate(value, 'vi') : value}
              onChange={(e) =>
                update(
                  key,
                  type === 'number'
                    ? ((key === 'deliveryLeadDays' && e.target.value === '' ? null : Number(e.target.value)) as never)
                    : type === 'date'
                      ? ((e.target.value || null) as never)
                      : (e.target.value as never),
                )
              }
              step={type === 'number' ? (key === 'deliveryLeadDays' ? 1 : '0.000001') : undefined}
              min={type === 'number' ? 0 : undefined}
            />
          ),
          ['destination', 'shipByOn', 'quotedDeliveryOn', 'deliveryLeadDays'].includes(key) ||
            (key === 'incotermPlace' && !!input?.incoterm),
        )}
      </label>
    )
  }
  const lockedPrice =
    editing &&
    ((input?.kind === 'Order' && doc?.isBuyer && !doc.sellerEditingProposal) ||
      (!!input?.sourceId && !['Quotation', 'Contract', 'Order'].includes(input.kind)))
  const lineValues = editing ? (input?.lines ?? []) : (doc?.lines ?? [])
  const currentKind = (editing ? (input?.kind ?? kind) : (doc?.kind ?? kind)) as SalesKind
  const submission = salesSubmission(
    currentKind,
    doc?.isBuyer ?? !!user?.roles.includes('Buyer'),
    !isNew && !!doc?.sellerEditingProposal,
  )
  const quotationDialog = currentKind === 'Quotation' && (!!id || isNew)
  const documentDialog =
    quotationDialog ||
    ([
      'Contract',
      'Order',
      'Delivery',
      'Issue',
      'Receipt',
      'Inspection',
      'Return',
      'Payment',
      'Advance',
      'Refund',
    ].includes(currentKind) &&
      (!!id || isNew))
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
    observer.observe(header)
    observer.observe(tabs)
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
  useLayoutEffect(() => {
    if (tab === 'payment' && editing)
      documentForm.current?.querySelector('.payment-schedule-editor')?.scrollIntoView({ block: 'start' })
  }, [tab, editing])
  function acknowledgeValidation() {
    const key = validationNotice?.key
    setValidationNotice(null)
    if (!key) return
    if (key === 'evidence') {
      setTab('files')
      setEvidenceFocus((value) => value + 1)
      return
    }
    if (key === 'order-ship-by' || key === 'order-requested-delivery') {
      requestAnimationFrame(() => document.getElementById(key)?.focus())
      return
    }
    const targetTab = quotationErrorTab(key)
    if (targetTab) setTab(targetTab)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const wrapper = documentForm.current?.querySelector<HTMLElement>(`[data-quotation-field="${key}"]`)
        const control =
          key === 'contract-form'
            ? documentForm.current?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
                'input:invalid, select:invalid, textarea:invalid',
              )
            : wrapper?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
                'input:not([type="hidden"]):not([aria-hidden="true"]), select, textarea',
              )
        control?.focus({ preventScroll: true })
        control?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        if (control instanceof HTMLInputElement && control.type === 'text') control.select()
      }),
    )
  }
  function quoteControl(key: string, children: ReactNode, required = true) {
    return quotationDialog ? (
      <span className="quotation-control" data-quotation-field={key} data-invalid={!!quotationErrors[key]}>
        {required && !readOnlyQuotation && (
          <span className="quotation-required" aria-hidden="true">
            *
          </span>
        )}
        {children}
      </span>
    ) : (
      children
    )
  }
  const preview = documentDialog && editing && input ? quotationPreview(input) : null
  const quotationAmounts = editing
    ? preview
    : doc
      ? {
          gross: doc.lines.reduce((sum, l) => sum + l.net + l.discount, 0),
          discount: doc.lines.reduce((sum, l) => sum + l.discount, 0),
          fee: doc.fee,
          tax: doc.total - doc.lines.reduce((sum, l) => sum + l.net, 0) - doc.fee,
          total: doc.total,
        }
      : null
  function moveQuotationLine(direction: -1 | 1) {
    if (!input) return
    const next = selectedLine + direction
    if (next < 0 || next >= input.lines.length) return
    const lines = [...input.lines]
    ;[lines[selectedLine], lines[next]] = [lines[next], lines[selectedLine]]
    update('lines', lines)
    setSelectedLine(next)
  }
  function closeQuotation() {
    requestLeave(() => {
      setKind(registerKind(currentKind))
      void navigate(
        quotationDialog && rfqId ? `${base.replace('/sales', '/requests')}/${encodeURIComponent(rfqId)}` : base,
      )
    })
  }
  async function selectQuotationRfq(selectedId: string) {
    if (busy || !editing || pendingSaved.current || selectedId === input?.rfqId) return
    setBusy(true)
    setError('')
    try {
      const rfq = await tradeApi.detail(selectedId)
      if (rfq.isBuyer || !rfq.allowedActions?.includes('CreateQuotation')) {
        setError(vi ? 'RFQ này không còn cho phép lập báo giá.' : 'This RFQ is no longer available for a quotation.')
        return
      }
      const reservationKey = numberKeys.current.get(rfq.id) ?? randomUuid()
      numberKeys.current.set(rfq.id, reservationKey)
      const reservation = await salesApi.reserveQuotationNumber(rfq.id, reservationKey)
      const value = draft()
      Object.assign(value, {
        rfqId: rfq.id,
        numberReservationKey: reservation.requestKey,
        market: rfq.terms?.market ?? 'Domestic',
        currency: rfq.terms?.currency || 'VND',
        destination: rfq.terms?.destination ?? '',
        paymentTerms: rfq.terms?.paymentTerms ?? '',
        packaging: rfq.terms?.packaging ?? '',
        neededOn: rfq.terms?.neededOn ?? null,
        incoterm: rfq.terms?.incoterm ?? '',
        incotermPlace: rfq.terms?.incotermPlace ?? '',
        deliveryMethod: rfq.terms?.deliveryMethod ?? '',
        lines: rfq.items.map((item) => ({ ...emptyLine(), ...item })),
      })
      beginInput(value)
      setReservedNumber(reservation.number)
      setParties({ buyer: rfq.buyerName, seller: rfq.sellerName })
      setSelectedLine(0)
      setQuotationErrors({})
      setDeadlineInvalid(false)
    } catch (reason) {
      setError(salesError(reason, vi))
    } finally {
      setBusy(false)
    }
  }
  const defaultTabs = [
    ['lines', vi ? 'Chi tiết' : 'Lines'],
    ...(currentKind === 'Contract' && !editing
      ? [['contract-orders', vi ? 'Theo dõi đặt hàng' : 'Order allocation']]
      : []),
    ...(['Quotation', 'Contract', 'Order'].includes(currentKind)
      ? [
          [
            'payment',
            currentKind === 'Order' && !editing
              ? vi
                ? 'Thanh toán'
                : 'Payment'
              : vi
                ? 'Lịch thanh toán'
                : 'Payment schedule',
          ],
        ]
      : []),
    ['costs', vi ? 'Chi phí' : 'Costs'],
    ['delivery', vi ? 'Thông tin giao hàng' : 'Delivery'],
    ['files', vi ? 'Tệp đính kèm' : 'Attachments'],
    ['notes', vi ? 'Ghi chú' : 'Notes'],
    ['history', vi ? 'Lịch sử' : 'History'],
    ...(!['Quotation', 'Contract', 'Order'].includes(currentKind) && !editing
      ? [['flow', vi ? 'Tổng quan & thực hiện' : 'Overview & actions']]
      : []),
  ]
  function openQuotationChat() {
    if (!doc || doc.state === 'Cancelled') return
    if (!doc.isBuyer) {
      openChat({ rfqId: doc.rfqId, label: doc.buyerName })
      return
    }
    void tradeApi
      .detail(doc.rfqId)
      .then((rfq) => openChat({ sellerId: rfq.sellerId, label: doc.sellerName }))
      .catch((reason) => setError(salesError(reason, vi)))
  }
  const standardTabs = (
    isCash(currentKind)
      ? defaultTabs.filter((t) => ['files', 'notes', 'history'].includes(t[0]))
      : ['Delivery', 'Return', 'Inspection'].includes(currentKind)
        ? defaultTabs.filter((t) => ['lines', 'files', 'notes', 'history'].includes(t[0]))
        : defaultTabs
  ).map(([key, title]) => [
    key,
    isCash(currentKind) && key === 'files'
      ? vi
        ? editing
          ? 'Minh chứng thanh toán *'
          : 'Minh chứng thanh toán'
        : editing
          ? 'Payment proof *'
          : 'Payment proof'
      : title,
  ])
  const tabs =
    currentKind === 'Order' && !editing
      ? [
          ...standardTabs.filter(([key]) => !['history', 'flow'].includes(key)),
          ['process', vi ? 'Trao đổi & lịch sử' : 'Messages & history'],
          ...(doc?.organizationId === user?.id ? [['commission', vi ? 'Hoa hồng VYGO' : 'VYGO commission']] : []),
        ]
      : standardTabs
  const deliveryPaymentBlocked =
    doc?.kind === 'Delivery' &&
    (doc.paymentSchedule?.beforeDeliveryOutstanding ?? 0) > 0 &&
    !doc.paymentSchedule?.deliveryPaymentOverridden
  const documentActions =
    doc?.allowedActions.filter(
      (a) =>
        !(a === 'Confirm' && deliveryPaymentBlocked) &&
        doc.state !== 'Cancelled' &&
        ![
          'Create:Invoice',
          'Create:Credit',
          'Allocate',
          'Approve',
          'Return',
          'Unapprove',
          'Message',
          'ProposeShipmentDeadline',
        ].includes(a) &&
        !(currentKind === 'Payment' && a === 'Allocate') &&
        (!quotationDialog || !['Submit', 'Approve', 'Return', 'Unapprove', 'Publish'].includes(a)),
    ) ?? []
  const summaryCurrency = input?.currency ?? doc?.currency ?? 'VND'
  const availableDiscountPercent = doc?.availableLateShipmentDiscountPercent ?? 0
  const estimatedDiscount =
    currentKind === 'Order' && quotationAmounts && availableDiscountPercent > 0
      ? lateShipmentDiscountPreview(quotationAmounts.total, summaryCurrency, availableDiscountPercent)
      : null
  const appliedDiscount = !editing && doc?.kind === 'Order' ? (doc.money?.lateShipmentDiscount ?? 0) : 0
  const lateShipmentDiscount = estimatedDiscount?.discount ?? appliedDiscount
  const discountedPayable = lateShipmentDiscount > 0 ? (estimatedDiscount?.payable ?? doc?.money?.expected) : undefined
  const discountPercent = estimatedDiscount ? availableDiscountPercent : 10
  const quotationSummary = (
    <div className="quotation-summary">
      <span className="quotation-summary-caption">
        {editing || estimatedDiscount ? (vi ? 'Tạm tính' : 'Estimate') : vi ? 'Tổng hợp' : 'Summary'} ·{' '}
        {summaryCurrency}
      </span>
      <dl>
        {[
          [vi ? 'Tiền hàng' : 'Goods amount', quotationAmounts?.gross],
          [vi ? 'Chi phí' : 'Charges', quotationAmounts?.fee],
          [vi ? 'Tiền chiết khấu' : 'Discount', quotationAmounts?.discount],
          [vi ? 'Tiền thuế' : 'Tax', quotationAmounts?.tax],
          ...(lateShipmentDiscount > 0
            ? [
                [
                  vi ? `Giảm ${discountPercent}% do giao trễ` : `${discountPercent}% late shipment discount`,
                  -lateShipmentDiscount,
                  true,
                ],
              ]
            : []),
          discountedPayable === undefined
            ? [vi ? 'Tổng cộng' : 'Total', quotationAmounts?.total]
            : [vi ? 'Cần thanh toán' : 'Total payable', discountedPayable],
        ].map(([label, value, highlighted]) => (
          <div key={String(label)} className={highlighted ? 'quotation-summary-discount' : undefined}>
            <dt>{label}</dt>
            <dd>{typeof value === 'number' ? money(value, summaryCurrency) : ''}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
  const shipmentCancellation = doc?.kind === 'Order' ? doc.operations?.shipmentCancellation : null
  const confirmingShipment = action === 'Confirm' && doc?.kind === 'Delivery'
  const shipmentDeadline = confirmingShipment ? doc.operations?.deliveryTiming?.shipByOn : null
  const requestShipmentCancellation =
    action === 'Close' &&
    doc?.isBuyer &&
    doc.operations?.shipmentDeadlineStatus === 'ShipmentOverdue' &&
    !shipmentCancellation
  const confirmShipmentCancellation = action === 'Close' && !!shipmentCancellation
  const actionTitle = requestShipmentCancellation
    ? vi
      ? 'Yêu cầu hủy phần chưa giao'
      : 'Request cancellation of unshipped goods'
    : confirmShipmentCancellation
      ? vi
        ? 'Xác nhận hủy phần chưa giao'
        : 'Confirm cancellation of unshipped goods'
      : actionLabel(action, vi, doc?.kind)
  const reasonRequired = [
    'Close',
    'RejectShipmentCancellation',
    'Reopen',
    'Hold',
    'Release',
    'Decline',
    'RequestChange',
    'ProposeChange',
    'ReturnPayment',
  ].includes(action)
  return (
    <div
      className={`sales-page trade-heading-page${!id && !isNew ? ' list-page sales-register-page sales-marketplace-page' : ''}`}
    >
      <header className="sales-heading">
        <h1>
          <OverviewIcon name="box" size={22} />
          {transactionsLabel[locale]}
        </h1>
      </header>
      <SalesNavigation
        selected={(id || isNew ? currentKind : kind) as SalesKind}
        seller={seller}
        vi={vi}
        onSelect={(selectedKind) =>
          requestLeave(() => {
            setKind(registerKind(selectedKind))
            setState('')
            setQuery('')
            setValidityDates(selectedKind === 'Contract' ? { from: '', to: '' } : defaultValidityDates())
            setPage(1)
            void navigate(base)
          })
        }
      />
      {error && !documentDialog && !awaitingDocument && (
        <ToastNotice variant="error">
          {error}
          <button type="button" onClick={() => setAttempt((x) => x + 1)}>
            {vi ? 'Tải lại' : 'Reload'}
          </button>
        </ToastNotice>
      )}
      {awaitingDocument ? (
        <SalesDocumentFrame
          modal
          title={
            newKind && salesKinds.includes(newKind)
              ? kindLabel(newKind, vi)
              : rfqId || directNewQuotation
                ? kindLabel('Quotation', vi)
                : vi
                  ? 'Chứng từ giao dịch'
                  : 'Transaction document'
          }
          onClose={() => {
            void navigate(base)
          }}
        >
          <section className="sales-document-loading" aria-busy={loadedKey !== loadKey}>
            {loadedKey === loadKey && error ? (
              <ToastNotice
                variant="error"
                onDismiss={() => {
                  setError('')
                  if (newKind && salesKinds.includes(newKind)) {
                    setKind(registerKind(newKind))
                    setValidityDates(newKind === 'Contract' ? { from: '', to: '' } : defaultValidityDates())
                    setPage(1)
                  }
                  void navigate(base, { replace: true })
                }}
              >
                {error}
                <button type="button" onClick={() => setAttempt((value) => value + 1)}>
                  {vi ? 'Thử lại' : 'Retry'}
                </button>
              </ToastNotice>
            ) : (
              <p role="status">{vi ? 'Đang tải thông tin chứng từ…' : 'Loading document details…'}</p>
            )}
          </section>
        </SalesDocumentFrame>
      ) : documentRequested && (doc || editing) ? (
        <SalesDocumentFrame
          modal={documentDialog}
          title={
            isNew
              ? `${vi ? 'Thêm' : 'New'} ${kindLabel(currentKind, vi).toLocaleLowerCase(locale)}`
              : `${kindLabel(currentKind, vi)} · ${doc?.number ?? ''}`
          }
          onClose={closeQuotation}
          headerAction={
            editing &&
            quotationDialog &&
            !readOnlyQuotation &&
            !lockedPrice &&
            input?.rfqId &&
            user?.roles.includes('Seller') ? (
              <QuotationAssistantButton
                key={input.rfqId}
                vi={vi}
                rfqId={input.rfqId}
                input={input}
                disabled={busy || !!pendingSaved.current}
                busy={quotationDrafting}
                onBusyChange={setQuotationDrafting}
                onApply={applyQuotationDraft}
              />
            ) : undefined
          }
        >
          <article
            className={`sales-document${documentDialog ? ' quotation-document' : ''}${currentKind === 'Contract' ? ' contract-document' : ''}${currentKind === 'Order' ? ' order-document' : ''}${currentKind === 'Delivery' ? ' delivery-document' : ''}${currentKind === 'Issue' ? ' issue-document' : ''}${currentKind === 'Receipt' ? ' receipt-document' : ''}${isCash(currentKind) ? ' payment-document' : ''}${editing ? ' is-editing' : ''}`}
          >
            {documentDialog && error && <ToastNotice variant="error">{error}</ToastNotice>}
            <div className="sales-toolbar">
              {!documentDialog && <Link to={base}>{vi ? '← Danh sách' : '← Register'}</Link>}
              {!editing && (
                <>
                  {doc && ['Quotation', 'Order'].includes(doc.kind) && doc.state !== 'Cancelled' && (
                    <button type="button" aria-haspopup="dialog" disabled={busy} onClick={openQuotationChat}>
                      <OverviewIcon name="chat" size={16} />
                      {vi ? 'Trao đổi' : 'Chat'}
                    </button>
                  )}
                  {doc?.kind === 'Delivery' && doc.state === 'Draft' && doc.operations?.shipmentCancellation && (
                    <span className="order-action-status" role="status">
                      {vi
                        ? 'Đơn đang chờ phản hồi yêu cầu hủy. Nếu hàng chưa giao, hãy hủy phiếu nháp.'
                        : 'The order is awaiting a cancellation response. Cancel this draft if the goods have not shipped.'}
                    </span>
                  )}
                  {!documentDialog && currentKind !== 'Payment' && (
                    <button
                      onClick={() => {
                        if (doc && !printSales(doc, vi))
                          setError(vi ? 'Cho phép mở cửa sổ để in chứng từ.' : 'Allow the print window to open.')
                      }}
                    >
                      {vi ? 'In / Lưu PDF' : 'Print / Save PDF'}
                    </button>
                  )}
                  {doc &&
                    (doc.kind === 'Order' ? (
                      <OrderDocumentActions
                        key={`${doc.id}-${doc.version}-${locale}`}
                        doc={doc}
                        actions={documentActions}
                        base={base}
                        vi={vi}
                        busy={busy}
                        onChoose={chooseAction}
                        onViewOrderChanges={() => setTab('process')}
                        onCommission={() => {
                          setTab('commission')
                          setAutoPayCommission(true)
                        }}
                      />
                    ) : (
                      <SalesDocumentActions
                        key={doc.id}
                        kind={doc.kind}
                        buyer={doc.isBuyer}
                        vi={vi}
                        busy={busy}
                        onChoose={chooseAction}
                        actions={documentActions}
                      />
                    ))}
                </>
              )}
            </div>
            <h2>
              {kindLabel(currentKind, vi)}{' '}
              {doc && !isNew ? `${doc.number} / ${doc.revision}` : vi ? '— Thêm mới' : '— New'}
            </h2>
            {deliveryPaymentBlocked && (
              <p className="sales-notice">
                {vi
                  ? 'Chưa được xác nhận giao: cần nhận đủ khoản cọc / trả trước. '
                  : 'Shipment cannot be confirmed until the required advance is received. '}
                <Link to={`${base}/${doc?.sourceId}`}>
                  {vi ? 'Mở đơn để đối soát tiền cọc' : 'Open order to review advance'}
                </Link>
              </p>
            )}
            {!editing && doc?.rfqChanged && (
              <p className="sales-notice">
                {vi
                  ? 'Yêu cầu báo giá đã được Buyer điều chỉnh. Báo giá này theo phiên bản cũ; cần tạo bản sửa đổi trước khi duyệt, phát hành hoặc chấp nhận.'
                  : 'The buyer amended the RFQ. This quotation is based on an older revision; create a revised quotation before submitting, publishing or accepting it.'}
              </p>
            )}
            {!editing && doc?.kind === 'Order' && doc.isBuyer && doc.completedAt && (
              <div className="sales-toolbar">
                {doc.lines
                  .filter((l) => l.productId && l.accepted > 0)
                  .map((l) => (
                    <Link key={l.id} to={`/products/${l.productId}#product-reviews`}>
                      {vi ? 'Đánh giá sản phẩm' : 'Review product'}: {l.name}
                    </Link>
                  ))}
              </div>
            )}
            {currentKind === 'Issue' && (
              <p className="sales-notice">
                {vi
                  ? 'Chứng từ tham chiếu: nhập nguồn và số chứng từ thực tế để đối soát giao nhận.'
                  : 'Reference document: record the actual issuer and reference for fulfillment reconciliation.'}
              </p>
            )}
            <form ref={documentForm} noValidate={quotationDialog || currentKind === 'Contract'} onSubmit={save}>
              <fieldset disabled={busy || quotationDrafting} className="sales-fieldset">
                {directNewQuotation && (
                  <QuotationRfqInput
                    vi={vi}
                    value={input?.rfqId ?? ''}
                    disabled={busy || !!pendingSaved.current}
                    onSelect={(selectedId) => {
                      if (input?.rfqId && input.rfqId !== selectedId) setRfqChangeId(selectedId)
                      else void selectQuotationRfq(selectedId)
                    }}
                  />
                )}
                <fieldset disabled={readOnlyQuotation} className="sales-control-group">
                  <div className={`sales-header-fields${documentDialog ? ' quotation-header' : ''}`}>
                    {showFormControls && input ? (
                      quotationDialog ? (
                        <QuotationHeaderFields
                          vi={vi}
                          doc={doc}
                          input={input}
                          isNew={isNew}
                          parties={parties}
                          draftDate={draftDate}
                          reservedNumber={reservedNumber}
                          deadlineInvalid={deadlineInvalid}
                          quotationErrors={quotationErrors}
                          lockedPrice={lockedPrice}
                          setDeadlineInvalid={setDeadlineInvalid}
                          setInput={setInput}
                          setTab={setTab}
                          update={update}
                          quoteControl={quoteControl}
                          field={field}
                        />
                      ) : ['Delivery', 'Payment', 'Advance', 'Refund', 'Return', 'Inspection'].includes(currentKind) ? (
                        <FulfillmentHeaderFields
                          vi={vi}
                          doc={doc}
                          input={input}
                          currentKind={currentKind}
                          parties={parties}
                          shipmentDate={{
                            value: shipmentFormDate,
                            today: actualShipmentToday,
                            onChange: setActualShipmentOn,
                          }}
                          update={update}
                          field={field}
                        />
                      ) : (
                        <DocumentHeaderFields
                          vi={vi}
                          base={base}
                          doc={doc}
                          input={input}
                          currentKind={currentKind}
                          isNew={isNew}
                          documentDialog={documentDialog}
                          parties={parties}
                          reservedNumber={reservedNumber}
                          deadlineInvalid={deadlineInvalid}
                          lockedPrice={lockedPrice}
                          setDeadlineInvalid={setDeadlineInvalid}
                          setInput={setInput}
                          setTab={setTab}
                          requestLeave={requestLeave}
                          update={update}
                          quoteControl={quoteControl}
                          field={field}
                        />
                      )
                    ) : doc?.kind === 'Order' ? (
                      <OrderSummary doc={doc} base={base} vi={vi} />
                    ) : (
                      doc && (
                        <SalesDocumentDetails vi={vi} locale={locale} base={base} doc={doc} currentKind={currentKind} />
                      )
                    )}
                    {currentKind === 'Order' &&
                      ((isNew && doc?.kind === 'Contract') ||
                        (!isNew && doc?.sources?.some((source) => source.kind === 'Contract'))) && (
                        <div className="contract-source-reference">
                          <span>{vi ? 'Hợp đồng nguồn' : 'Source contract'}</span>
                          <div>
                            {isNew && doc?.kind === 'Contract' ? (
                              <Link
                                to={`${base}/${doc.id}`}
                                onClick={(event) => {
                                  event.preventDefault()
                                  requestLeave(() => {
                                    void navigate(`${base}/${doc.id}`)
                                  })
                                }}
                              >
                                {doc.number}
                              </Link>
                            ) : (
                              doc?.sources
                                ?.filter((source) => source.kind === 'Contract')
                                .map((source) => (
                                  <Link key={source.id} to={`${base}/${source.id}`}>
                                    {source.number}
                                  </Link>
                                ))
                            )}
                          </div>
                        </div>
                      )}
                  </div>
                </fieldset>
                {!editing && doc && (doc.sources?.length ?? 0) > 1 && (
                  <div className="sales-toolbar">
                    <span>{vi ? 'Các báo giá nguồn:' : 'Source quotations:'}</span>
                    {doc.sources?.map((s) => (
                      <Link key={s.id} to={`${base}/${s.id}`}>
                        {s.number} / {s.revision}
                      </Link>
                    ))}
                  </div>
                )}
                {doc && <OrderPaymentPolicyBanner doc={doc} base={base} vi={vi} />}
                <div className="sales-tabs" role="tablist">
                  {tabs.map(([key, title]) => (
                    <button role="tab" aria-selected={tab === key} type="button" key={key} onClick={() => setTab(key)}>
                      {title}
                    </button>
                  ))}
                </div>
                {tab === 'contract-orders' && !editing && doc?.kind === 'Contract' && (
                  <ContractOrderProgress doc={doc} vi={vi} />
                )}
                {tab === 'lines' && !isCash(currentKind) && (
                  <SalesLinesTab
                    vi={vi}
                    currentKind={currentKind}
                    editing={editing}
                    readOnlyQuotation={readOnlyQuotation}
                    showFormControls={showFormControls}
                    quotationDialog={quotationDialog}
                    documentDialog={documentDialog}
                    input={input}
                    lineValues={lineValues}
                    lockedPrice={lockedPrice}
                    preview={preview}
                    selectedLine={selectedLine}
                    setSelectedLine={setSelectedLine}
                    update={update}
                    line={line}
                    moveQuotationLine={moveQuotationLine}
                    quoteControl={quoteControl}
                    money={money}
                    onTaxChange={changeLineTax}
                  />
                )}
                {tab === 'costs' && (
                  <SalesCostsTab
                    vi={vi}
                    doc={doc}
                    input={input}
                    currentKind={currentKind}
                    readOnlyQuotation={readOnlyQuotation}
                    showFormControls={showFormControls}
                    quotationDialog={quotationDialog}
                    money={money}
                    field={field}
                  />
                )}
                {tab === 'delivery' && (
                  <>
                    <SalesDeliveryTab
                      vi={vi}
                      doc={doc}
                      input={input}
                      readOnlyQuotation={readOnlyQuotation}
                      showFormControls={showFormControls}
                      quotationDialog={quotationDialog}
                      showSeparateDapPlace={showSeparateDapPlace}
                      lockedPrice={lockedPrice}
                      chooseDapPlace={chooseDapPlace}
                      update={update}
                      field={field}
                      onChoose={chooseAction}
                      orderDeliveryDate={orderDeliveryDate}
                      orderDeliveryError={orderDeliveryError}
                      onOrderDeliveryDateChange={(date) => {
                        setOrderDeliveryDate(date)
                        setOrderDeliveryError('')
                      }}
                      onViewOrderChanges={() => setTab('process')}
                    />
                    {doc?.kind === 'Order' && !editing && (
                      <SalesFlowPanel
                        key={`delivery-cases-${doc.id}`}
                        casesOnly
                        doc={doc}
                        base={base}
                        vi={vi}
                        onChange={setDoc}
                      />
                    )}
                  </>
                )}

                {tab === 'notes' && (
                  <SalesNotesTab
                    vi={vi}
                    doc={doc}
                    readOnlyQuotation={readOnlyQuotation}
                    showFormControls={showFormControls}
                    quotationDialog={quotationDialog}
                    field={field}
                  />
                )}
                {tab === 'files' && (
                  <SalesAttachments
                    required={isCash(currentKind)}
                    vi={vi}
                    files={(doc && !isNew) || pendingSaved.current ? (doc?.files ?? []) : []}
                    pending={pendingFiles}
                    busy={busy}
                    uploading={uploadingFile}
                    canAdd={
                      editing ||
                      !!doc?.canAddAttachments ||
                      !!doc?.allowedActions.includes('AttachEvidence') ||
                      ((currentKind === 'Contract' || isCash(currentKind)) && !!doc?.allowedActions.includes('Edit'))
                    }
                    canDelete={editing && !!doc?.allowedActions.includes('Edit')}
                    shared={isCash(currentKind) || !!doc?.isBuyer || shared}
                    sharedDisabled={isCash(currentKind) || !!doc?.isBuyer || !!pendingSaved.current}
                    onSharedChange={(value) => {
                      setShared(value)
                      setPendingFiles((current) => current.map((entry) => ({ ...entry, shared: value })))
                    }}
                    onSelect={selectAttachments}
                    onRemovePending={(key) => setPendingFiles((current) => current.filter((entry) => entry.id !== key))}
                    onRemoveSaved={(file) => {
                      void removeAttachment(file)
                    }}
                    onDownload={(file) => {
                      void download(file)
                    }}
                  />
                )}

                {tab === 'history' && <SalesHistory doc={doc} team={team} vi={vi} />}
                {tab === 'commission' && doc?.kind === 'Order' && doc.organizationId === user?.id && !editing && (
                  <CommissionPanel
                    orderId={doc.id}
                    orderNumber={doc.number}
                    sellerId={doc.organizationId}
                    vi={vi}
                    searchReceipts={!documentDialog}
                    completionRequired={doc.workflowStatus?.startsWith('AwaitingCommission')}
                    autoPay={autoPayCommission}
                    onAutoPayHandled={() => setAutoPayCommission(false)}
                    onOrderChanged={() => {
                      void salesApi
                        .get(doc.id)
                        .then(setDoc)
                        .catch((reason) => setError(salesError(reason, vi)))
                    }}
                  />
                )}
                {tab === 'payment' && ['Quotation', 'Contract', 'Order'].includes(currentKind) && (
                  <SalesPaymentTab
                    vi={vi}
                    base={base}
                    doc={doc}
                    input={input}
                    editing={editing}
                    lockedPrice={lockedPrice}
                    total={(editing ? estimatedDiscount?.payable : undefined) ?? quotationAmounts?.total ?? doc?.total}
                    onDocChange={setDoc}
                    onScheduleChange={(value) =>
                      setInput((current) =>
                        current
                          ? {
                              ...current,
                              paymentScheduleTerms: value,
                              paymentTerms: paymentScheduleDescription(value, vi),
                            }
                          : current,
                      )
                    }
                  />
                )}
                {tab === 'flow' && doc && doc.kind !== 'Order' && !editing && (
                  <SalesFlowPanel
                    key={`${doc.id}-${doc.version}-${locale}`}
                    doc={doc}
                    base={base}
                    vi={vi}
                    onChange={setDoc}
                  />
                )}
                {tab === 'process' && doc?.kind === 'Order' && !editing && (
                  <>
                    <div className="sales-tab-content">
                      <OrderChangesPanel key={`change-${doc.id}-${doc.version}`} doc={doc} vi={vi} onChange={setDoc} />
                    </div>
                    <OrderProcessPanel doc={doc} base={base} vi={vi} />
                  </>
                )}
                {tab === 'lines' && editing && isCash(currentKind) && (
                  <section className="sales-tab-content payment-details">
                    <h4>
                      {currentKind === 'Advance'
                        ? vi
                          ? 'Ghi nhận tiền cọc / Trả trước'
                          : 'Record deposit / advance'
                        : currentKind === 'Refund'
                          ? vi
                            ? 'Ghi nhận hoàn tiền'
                            : 'Record refund'
                          : vi
                            ? 'Ghi nhận thanh toán'
                            : 'Record payment'}
                    </h4>
                    <p>
                      {vi
                        ? 'Nhập số tiền đã thanh toán và số tham chiếu chuyển khoản nếu có. Khoản khai báo được đối soát khi người bán xác nhận đã nhận tiền.'
                        : 'Enter the amount paid and the transfer reference, if available. The payment is reconciled when the seller confirms receipt.'}
                    </p>
                  </section>
                )}
                {tab === 'lines' && !editing && doc && isCash(doc.kind) && (
                  <div className="sales-tab-content">
                    <p>
                      {vi
                        ? 'Chỉ khoản đã được bên nhận xác nhận mới cập nhật tiền đã đối chiếu.'
                        : 'Only confirmation by the receiving party updates reconciled funds.'}
                    </p>
                    <dl>
                      <dt>{vi ? 'Đã hoàn' : 'Refunded'}</dt>
                      <dd>{money(doc.refunded ?? 0)}</dd>
                    </dl>
                  </div>
                )}
                <footer
                  className={`sales-totals${documentDialog ? ` quotation-totals${editing && quotationDialog ? ' quotation-compact-footer' : ''}` : ''}`}
                >
                  {documentDialog &&
                    (isCash(currentKind) ? (
                      <PaymentSummary
                        amount={editing ? (input?.paidAmount ?? 0) : (doc?.paidAmount ?? 0)}
                        currency={input?.currency ?? doc?.currency ?? 'VND'}
                        vi={vi}
                      />
                    ) : (
                      (currentKind !== 'Order' || tab === 'lines') && quotationSummary
                    ))}
                  {editing
                    ? !documentDialog && (
                        <p>
                          {vi
                            ? 'Lưu để tính lại tiền, thuế và kiểm tra nguồn. Giá thay đổi phải được đối tác xác nhận trước khi chốt.'
                            : 'Save to recalculate amounts and validate source allocations. Changes require counterparty acceptance.'}
                        </p>
                      )
                    : doc &&
                      !documentDialog && (
                        <>
                          <span>{vi ? 'Tổng thanh toán' : 'Total'}</span>
                          <strong>{money(discountedPayable ?? doc.total)}</strong>
                          {isCash(doc.kind) && (
                            <>
                              <span>{vi ? 'Khoản khai báo' : 'Declared payment'}</span>
                              <strong>{money(doc.paidAmount)}</strong>
                            </>
                          )}
                        </>
                      )}
                  {editing && quotationDialog && (
                    <div className="quotation-send-fields">
                      <label className="sales-check">
                        <input
                          type="checkbox"
                          checked={sendConsent}
                          onChange={(e) => setSendConsent(e.target.checked)}
                        />
                        <span>
                          {vi
                            ? 'Tôi đã kiểm tra và xác nhận gửi báo giá cho'
                            : 'I reviewed and confirm sending this quotation to'}{' '}
                          <strong>{doc?.buyerName || parties.buyer}</strong>.
                        </span>
                      </label>
                    </div>
                  )}
                  {editing && (
                    <div className="sales-footer-actions">
                      <button type="submit" data-tone="primary" disabled={busy || (quotationDialog && !sendConsent)}>
                        {busy ? (vi ? 'Đang xử lý…' : 'Processing…') : submission[vi ? 'vi' : 'en']}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          requestLeave(() => {
                            if (isNew) {
                              setKind(registerKind(currentKind))
                              void navigate(base)
                            } else if (editRequested && doc) void navigate(`${base}/${doc.id}`, { replace: true })
                          })
                        }
                      >
                        {vi ? 'Hủy' : 'Cancel'}
                      </button>
                    </div>
                  )}
                </footer>
              </fieldset>
            </form>
            {['PlaceOrder', 'Confirm'].includes(action) && (
              <SalesActionDialog
                modal
                compact
                className={action === 'Confirm' && doc?.kind === 'Payment' ? 'payment-receipt-confirm-dialog' : ''}
                label={
                  action === 'Confirm'
                    ? doc?.kind === 'Payment'
                      ? vi
                        ? 'Xác nhận nhận tiền'
                        : 'Confirm payment receipt'
                      : confirmingShipment
                        ? vi
                          ? 'Xác nhận bàn giao hàng'
                          : 'Confirm shipment'
                        : vi
                          ? 'Xác nhận'
                          : 'Confirm'
                    : vi
                      ? 'Xác nhận gửi đặt hàng'
                      : 'Confirm order submission'
                }
                busy={busy}
                onClose={() => setAction('')}
              >
                <section className="sales-action-box">
                  <form onSubmit={act}>
                    {error && <ToastNotice variant="error">{error}</ToastNotice>}
                    {action === 'Confirm' && doc?.kind === 'Payment' ? (
                      <div className="payment-receipt-summary">
                        <p>
                          {vi
                            ? 'Kiểm tra thông tin khoản tiền đã nhận trước khi xác nhận.'
                            : 'Review the received payment before confirming.'}
                        </p>
                        <dl>
                          <div>
                            <dt>{vi ? 'Số tiền thực nhận' : 'Amount received'}</dt>
                            <dd className="payment-receipt-amount">{money(doc.paidAmount)}</dd>
                          </div>
                          <div>
                            <dt>{vi ? 'Bên chuyển tiền' : 'Sender'}</dt>
                            <dd>{doc.buyerName}</dd>
                          </div>
                        </dl>
                      </div>
                    ) : (
                      <p>
                        {action === 'Confirm' ? (
                          <>
                            {vi ? 'Bạn xác nhận' : 'Confirm'}{' '}
                            {kindLabel(doc?.kind ?? currentKind, vi).toLocaleLowerCase(vi ? 'vi' : 'en')}{' '}
                            <strong>{doc?.number}</strong>?
                          </>
                        ) : (
                          <>
                            {vi ? 'Bạn xác nhận gửi đơn hàng' : 'Confirm sending order'} <strong>{doc?.number}</strong>{' '}
                            {vi ? 'cho' : 'to'} <strong>{doc?.sellerName}</strong>?
                          </>
                        )}
                      </p>
                    )}
                    {action === 'Confirm' && doc && isCash(doc.kind) && (
                      <label data-field-size="short" htmlFor="confirm-payment-receipt-date">
                        <span>{vi ? 'Ngày thực nhận' : 'Actual receipt date'}</span>
                        <LocalizedDateInput
                          id="confirm-payment-receipt-date"
                          value={occurredOn}
                          required
                          dayFirst
                          onChange={setOccurredOn}
                        />
                      </label>
                    )}
                    {confirmingShipment && (
                      <>
                        <p>
                          {vi
                            ? 'Nhập ngày hàng thực tế được bàn giao.'
                            : 'Enter the date the goods were actually dispatched.'}
                          {shipmentDeadline && (
                            <>
                              {' '}
                              {vi ? 'Hạn bàn giao hiện tại' : 'Current shipment deadline'} ·{' '}
                              {shipmentDateLabel(shipmentDeadline, vi)}.
                            </>
                          )}
                        </p>
                        <label data-field-size="short" htmlFor="confirm-actual-shipment-date">
                          <span>{vi ? 'Ngày bàn giao thực tế' : 'Actual shipment date'}</span>
                          <LocalizedDateInput
                            id="confirm-actual-shipment-date"
                            value={occurredOn}
                            max={doc.goodsReceiptToday ?? undefined}
                            required
                            dayFirst
                            onChange={setOccurredOn}
                          />
                        </label>
                        <label data-field-size="text">
                          <span>{vi ? 'Ghi chú bàn giao (không bắt buộc)' : 'Shipment note (optional)'}</span>
                          <textarea
                            rows={3}
                            maxLength={3000}
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                          />
                        </label>
                      </>
                    )}
                    <footer className="sales-action-footer">
                      <button type="button" disabled={busy} onClick={() => setAction('')}>
                        {vi ? 'Hủy' : 'Cancel'}
                      </button>
                      <button
                        type="submit"
                        data-tone="primary"
                        disabled={
                          busy ||
                          (action === 'Confirm' && !!doc && (confirmingShipment || isCash(doc.kind)) && !occurredOn)
                        }
                      >
                        {busy ? (vi ? 'Đang gửi…' : 'Sending…') : vi ? 'Xác nhận' : 'Confirm'}
                      </button>
                    </footer>
                  </form>
                </section>
              </SalesActionDialog>
            )}
            {action === 'ReceiveGoods' && doc && (
              <GoodsReceiptDialog
                delivery={doc}
                vi={vi}
                onClose={() => setAction('')}
                onReceived={(value) => {
                  setDoc(value)
                  setAction('')
                  if (value.sourceId) void navigate(`${base}/${value.sourceId}`, { replace: true })
                }}
              />
            )}
            {action && !['ReceiveGoods', 'PlaceOrder', 'Confirm'].includes(action) && (
              <SalesActionDialog
                key={action}
                modal={documentDialog}
                label={`${actionTitle} · ${doc?.number ?? ''}`}
                busy={busy}
                onClose={() => setAction('')}
              >
                <section className="sales-action-box" aria-label={actionTitle}>
                  <form onSubmit={act}>
                    {documentDialog && error && <ToastNotice variant="error">{error}</ToastNotice>}
                    {!documentDialog && (
                      <h3>
                        {actionTitle} — {doc?.number}
                      </h3>
                    )}
                    {action === 'Cancel' && (
                      <p className="sales-action-description">
                        {vi
                          ? 'Kiểm tra lại thông tin trước khi hủy. Bạn có thể ghi lý do để đối tác tiện theo dõi.'
                          : 'Review the details before cancelling. You can add a reason for your counterparty.'}
                      </p>
                    )}
                    {action === 'ProposeChange' && (
                      <p className="sales-action-description">
                        {vi
                          ? 'Nhập lý do để mở bản nháp điều chỉnh. Sau khi cập nhật điều kiện, gửi lại đơn để bên mua chấp thuận.'
                          : 'Enter a reason to open an editable draft. Update the terms and send the order back for the buyer to accept.'}
                      </p>
                    )}
                    {action === 'AcknowledgeDelivery' && (
                      <>
                        <p>
                          {vi
                            ? 'Xác nhận đã nhận số lượng hàng trong đợt giao này. Ngày nhận là mốc tính hạn thanh toán theo thỏa thuận; có thể mở khiếu nại nếu có vấn đề chất lượng.'
                            : 'Confirm receipt of the quantities in this shipment. The receipt date starts the agreed payment period; quality issues can be raised as a dispute.'}
                        </p>
                        <label data-field-size="short">
                          <span>{vi ? 'Ngày thực nhận hàng' : 'Actual goods receipt date'}</span>
                          <input
                            type="date"
                            value={occurredOn}
                            required
                            onChange={(event) => setOccurredOn(event.target.value)}
                          />
                        </label>
                      </>
                    )}
                    {action === 'Accept' && (
                      <p>
                        {vi
                          ? 'Bạn xác nhận đúng phiên bản, số lượng, giá, thuế, phí, giao hàng và thanh toán đang hiển thị. Đây là xác nhận điều kiện giao dịch của doanh nghiệp bạn.'
                          : 'You confirm this revision, quantities, prices, taxes, fees, delivery and payment terms on behalf of your organization.'}
                      </p>
                    )}
                    {doc?.deliveryMode && doc.kind === 'Order' && action === 'Accept' && doc.proposedDeliveryOn && (
                      <p>
                        {vi ? 'Ngày bàn giao sẽ được xác nhận' : 'Delivery date to confirm'} ·{' '}
                        <strong>{shipmentDateLabel(confirmationDeliveryDate!, vi)}</strong>
                      </p>
                    )}
                    {action === 'Close' && (
                      <p>
                        {requestShipmentCancellation
                          ? vi
                            ? 'VYGO tạm dừng giao phần còn lại trong khi chờ bên bán phản hồi. Sau 48 giờ chưa có phản hồi, bạn có thể gửi VYGO hỗ trợ.'
                            : 'VYGO pauses the remaining shipment during review. If the seller has not responded after 48 hours, you can ask VYGO for support.'
                          : confirmShipmentCancellation
                            ? vi
                              ? 'Chỉ phần chưa giao được đóng. Hàng đã giao vẫn được đối soát, và bên bán lập phiếu hoàn tiền nếu phát sinh tiền thu dư.'
                              : 'Only unshipped goods will be closed. Reconcile delivered goods and create a refund if there is any overpayment.'
                            : doc?.kind === 'Quotation'
                              ? vi
                                ? 'Báo giá sẽ được đóng ngay sau khi xác nhận, không cần bên còn lại xác nhận. Lịch sử báo giá vẫn được lưu.'
                                : 'The quotation closes immediately upon confirmation without counterparty approval. Its history is preserved.'
                              : vi
                                ? 'Đóng ngừng cam kết/giao hàng mới; giữ nguyên nghĩa vụ hàng đã giao và công nợ. Đơn hàng/hợp đồng cần bên còn lại xác nhận phần còn lại được đóng.'
                                : 'Closing stops new commitments/shipments and preserves existing goods and debt obligations. Orders/contracts require the counterparty to agree to close the remainder.'}
                      </p>
                    )}
                    {action === 'EscalateShipmentCancellation' && (
                      <p>
                        {vi
                          ? 'VYGO sẽ xem yêu cầu hủy và phản hồi trong lịch sử đơn. Bên bán vẫn có thể phản hồi yêu cầu hủy trong thời gian này.'
                          : 'VYGO will review the cancellation request and reply in the order history. The seller can still respond in the meantime.'}
                      </p>
                    )}
                    {shipmentCancellation &&
                      (confirmShipmentCancellation ||
                        action === 'RejectShipmentCancellation' ||
                        action === 'WithdrawShipmentCancellation' ||
                        action === 'EscalateShipmentCancellation') && (
                        <p>
                          {vi ? 'Lý do bên mua gửi' : 'Buyer’s reason'} · {shipmentCancellation.reason}
                          {' · '}
                          <time dateTime={shipmentCancellation.requestedAt}>
                            {new Date(shipmentCancellation.requestedAt).toLocaleString(vi ? 'vi-VN' : 'en-GB')}
                          </time>
                        </p>
                      )}
                    {action === 'Finalize' && (
                      <p>
                        {vi
                          ? 'Xác nhận hoàn thành giao dịch khi giao nhận, chất lượng và tiền hàng đã đối soát, không còn treo hoặc vụ việc. Hai bên xác nhận trên cùng tập chứng từ.'
                          : 'Trade completion requires reconciled goods, inspection and order funds, with no open holds or disputes. Both parties confirm the same evidence.'}
                      </p>
                    )}
                    <label data-field-size="text">
                      <span>{vi ? 'Nội dung / Lý do' : 'Message / Reason'}</span>
                      <textarea
                        required={reasonRequired}
                        minLength={reasonRequired ? 3 : undefined}
                        rows={3}
                        placeholder={
                          vi
                            ? action === 'ProposeChange'
                              ? 'Ví dụ: điều chỉnh ngày giao hàng, số lượng hoặc điều kiện thanh toán…'
                              : action === 'Cancel'
                                ? 'Nhập lý do hủy (không bắt buộc)…'
                                : reasonRequired
                                  ? 'Nhập lý do (tối thiểu 3 ký tự)…'
                                  : 'Ghi chú (không bắt buộc)…'
                            : action === 'ProposeChange'
                              ? 'For example: delivery date, quantity or payment terms…'
                              : action === 'Cancel'
                                ? 'Reason for cancellation (optional)…'
                                : reasonRequired
                                  ? 'Reason (at least 3 characters)…'
                                  : 'Notes (optional)…'
                        }
                        maxLength={3000}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                      />
                    </label>
                    {quotationDialog && action === 'SendQuote' && (
                      <p>
                        {vi
                          ? 'B\u00e1o gi\u00e1 s\u1ebd \u0111\u01b0\u1ee3c g\u1eedi tr\u1ef1c ti\u1ebfp cho'
                          : 'This quotation will be sent directly to'}{' '}
                        <strong>{doc?.buyerName}</strong>.
                      </p>
                    )}
                    {action === 'Release' && (
                      <select
                        aria-label={vi ? 'Lý do treo cần xử lý' : 'Hold to release'}
                        value={holdId}
                        onChange={(e) => setHoldId(e.target.value)}
                      >
                        {doc?.holds
                          .filter((h) => h.active)
                          .map((h) => (
                            <option value={h.id} key={h.id}>
                              {h.reason}
                            </option>
                          ))}
                      </select>
                    )}
                    <label className="sales-check">
                      <input
                        type="checkbox"
                        required
                        checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                      />
                      {vi
                        ? 'Tôi đã kiểm tra chứng từ và có quyền thực hiện thao tác này.'
                        : 'I reviewed the document and am authorized to perform this action.'}
                    </label>
                    <footer className="sales-action-footer">
                      <button type="button" disabled={busy} onClick={() => setAction('')}>
                        {vi ? 'Quay lại' : 'Back'}
                      </button>
                      <button type="submit" data-tone={actionTone(action) ?? 'primary'} disabled={busy || !consent}>
                        {busy
                          ? vi
                            ? 'Đang xử lý…'
                            : 'Processing…'
                          : action === 'ProposeChange'
                            ? vi
                              ? 'Tiếp tục chỉnh sửa'
                              : 'Continue editing'
                            : actionTitle}
                      </button>
                    </footer>
                  </form>
                </section>
              </SalesActionDialog>
            )}
            {validationNotice && (
              <NoticeDialog message={validationNotice.message} onAcknowledge={acknowledgeValidation} />
            )}
          </article>
        </SalesDocumentFrame>
      ) : (
        <>
          <MarketplaceSalesList
            work={work}
            onWork={(value) => {
              setWork(value)
              setPage(1)
            }}
            columns={columns}
            onColumns={(value) => {
              setColumns(value)
              setPage(1)
            }}
            data={data}
            kind={kind as SalesKind}
            seller={seller}
            vi={vi}
            base={base}
            query={query}
            state={state}
            page={page}
            dates={validityDates}
            error={!!error}
            onQuery={(value) => {
              setQuery(value)
              setPage(1)
            }}
            onState={(value) => {
              setState(value)
              setPage(1)
            }}
            onPage={setPage}
            onDates={(value) => {
              setValidityDates(value)
              setPage(1)
            }}
            onRefresh={() => setAttempt((value) => value + 1)}
          />
        </>
      )}

      {rfqChangeId && (
        <ConfirmDialog
          title={vi ? 'Đổi RFQ nguồn?' : 'Change source RFQ?'}
          message={
            vi
              ? 'Hàng hóa và điều kiện đã nhập sẽ được thay bằng dữ liệu của RFQ mới.'
              : 'The current items and terms will be replaced with the new RFQ data.'
          }
          confirmLabel={vi ? 'Đổi RFQ' : 'Change RFQ'}
          onCancel={() => setRfqChangeId('')}
          onConfirm={() => {
            const next = rfqChangeId
            setRfqChangeId('')
            void selectQuotationRfq(next)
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
            discardChanges()
            proceed()
          }}
        />
      )}
    </div>
  )
}
