import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { salesSubmission, pendingSalesSubmission } from '../model/salesSubmission'
import { useSupplierChat } from '../providers/SupplierChatProvider'
import SalesConfirmDialog from '../components/SalesConfirmDialog'
import SalesReasonDialog from '../components/SalesReasonDialog'
import SalesDocumentToolbar from '../components/SalesDocumentToolbar'
import OrderSummary from '../components/OrderSummary'
import SalesPaymentTab from '../components/SalesPaymentTab'
import OrderPaymentPolicyBanner from '../components/OrderPaymentPolicyBanner'
import GoodsReceiptDialog from '../components/GoodsReceiptDialog'
import { paymentScheduleDescription } from '../model/paymentSchedule'
import { orderConfirmationDeliveryDate, shipmentToday } from '../model/shipmentDeadline'
import PaymentSummary from '../components/PaymentSummary'
import SalesHistory from '../components/SalesHistory'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { ApiError } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { tradeWorkspaceLabels } from '../../workspace/i18n/workspaceMessages'
import { tradeApi } from '../api/tradeApi'
import { salesApi, type BuyerPurchaseFilter } from '../api/salesApi'
import { salesKinds, isCash } from '../api/salesTypes'
import { kindLabel, salesError } from '../model/salesLabels'
import type { SalesDoc, SalesInput, SalesKind, SalesLine, SalesTeam, SalesAllocation } from '../api/salesTypes'
import { SalesFlowPanel } from '../components/SalesFlowPanel'
import OrderChangesPanel from '../components/OrderChangesPanel'
import OrderProcessPanel from '../components/OrderProcessPanel'
import CommissionPanel from '../components/CommissionPanel'
import ContractOrderProgress from '../components/ContractOrderProgress'
import SalesNavigation from '../components/SalesNavigation'
import MarketplaceSalesList from '../components/MarketplaceSalesList'
import SalesAttachments from '../components/SalesAttachments'
import type { PendingSalesFile } from '../components/SalesAttachments'
import { lateShipmentDiscountPreview, quotationPreview } from '../model/quotationPreview'
import QuotationRfqInput from '../components/QuotationRfqInput'
import QuotationAssistantButton from '../components/QuotationAssistantButton'
import type { QuotationDraft } from '../api/assistantApi'
import { quotationErrorTab, validateQuotation } from '../model/quotationValidation'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { salesFieldKit } from '../components/salesFieldKit'
import { documentAmounts, quotationDraftFromRfq, sourceDraft } from '../model/salesDraftLoaders'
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
import SalesDocumentNotices from '../components/SalesDocumentNotices'
import SalesDocumentFooter from '../components/SalesDocumentFooter'
import SalesDocumentLoading from '../components/SalesDocumentLoading'
import ContractSourceReference from '../components/ContractSourceReference'
import QuotationSummary from '../components/QuotationSummary'
import { SalesCashEditingNotice, SalesCashSummary } from '../components/SalesCashDetails'
import { defaultValidityDates, draft, dayTime, registerKind } from '../model/salesDraft'
import { buyerSalesPaths, type BuyerSalesRegister } from '../model/buyerSalesPaths'
import { mergeQuotationDraft } from '../model/salesPrefill'
import { initialOrderTab, salesDocumentTabs } from '../model/salesDocumentTabs'
import { defaultActionMessage, isDeliveryPaymentBlocked, visibleDocumentActions } from '../model/salesActions'
import { attachmentSelectionError } from '../model/attachmentRules'
import { refundFieldIssue, salesDateIssue } from '../model/salesSaveValidation'
import type { CashFieldIssue } from '../model/salesSaveValidation'
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard'
import { useSalesDocumentRefresh } from '../hooks/useSalesDocumentRefresh'
import { useQuotationFieldAria, useStickyDocumentHeader } from '../hooks/useSalesFormLayout'
import NoticeDialog from '../../../shared/components/dialogs/NoticeDialog'
import ConfirmDialog from '../../../shared/components/dialogs/ConfirmDialog'
import '../styles/sales.css'
import '../styles/rfq-form.css'
import '../styles/quotation-form.css'
import '../styles/order-detail.css'

const buyerRegisterLabels = {
  Order: tradeWorkspaceLabels.buyerOrders,
  Contract: tradeWorkspaceLabels.buyerContracts,
  Quotation: tradeWorkspaceLabels.buyerQuotations,
}

export default function SalesPage({ buyerRegister = 'Order' }: { buyerRegister?: BuyerSalesRegister }) {
  const routeLocation = useLocation()
  const { openChat } = useSupplierChat()
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const seller = routeLocation.pathname.startsWith('/seller/')
  const base = seller ? '/seller/sales' : buyerSalesPaths.Order
  const registerBase = seller ? base : buyerSalesPaths[buyerRegister]
  const transactionsLabel = seller ? tradeWorkspaceLabels.sellerTransactions : buyerRegisterLabels[buyerRegister]
  const navigate = useNavigate()
  const [columns, setColumns] = useState({ number: '', partner: '', destination: '' })
  const [work, setWork] = useState(() => (seller && params.get('work') === 'Commission' ? 'Commission' : ''))
  const [sellerKind, setSellerKind] = useState('Order')
  const kind = seller ? sellerKind : buyerRegister
  const purchase = useMemo<BuyerPurchaseFilter | undefined>(() => {
    const purchaseItem = params.get('purchaseItem')?.trim()
    if (seller || kind !== 'Order' || !purchaseItem) return undefined
    return {
      purchaseItem,
      purchaseUnit: params.get('purchaseUnit') ?? '',
      purchaseCurrency: params.get('purchaseCurrency') ?? '',
      purchaseMonths: params.get('purchaseMonths') ?? '',
    }
  }, [kind, params, seller])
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
  const [cashIssue, setCashIssue] = useState<CashFieldIssue | null>(null)
  const documentForm = useRef<HTMLFormElement>(null)
  useLayoutEffect(() => {
    if (!cashIssue || busy) return
    const field = documentForm.current?.querySelector<HTMLElement>(`[data-sales-field="${cashIssue.key}"]`)
    const alert = field?.querySelector<HTMLElement>('[role="alert"]')
    const control =
      field?.querySelector<HTMLElement>(
        'input:not([hidden], [aria-hidden="true"], :disabled), button[data-add-sales-file]:enabled',
      ) ?? alert
    alert?.scrollIntoView({ block: 'center', inline: 'nearest' })
    control?.focus({ preventScroll: true })
  }, [cashIssue, busy])
  function showCashIssue(issue: CashFieldIssue) {
    setError('')
    if (issue.key === 'notes') setTab('notes')
    if (issue.key === 'evidence') setTab('files')
    setCashIssue(issue)
  }
  function requireEvidence() {
    setAction('')
    showCashIssue({
      key: 'evidence',
      message: vi
        ? 'Thêm minh chứng chuyển / nhận tiền trước khi gửi phiếu.'
        : 'Add proof of the transfer or receipt of funds before sending.',
    })
  }
  const [draftDate] = useState(() => new Date())
  const [reservedNumber, setReservedNumber] = useState('')
  const [rfqChangeId, setRfqChangeId] = useState('')
  const numberKeys = useRef(new Map<string, string>())
  const [validityDates, setValidityDates] = useState(() =>
    purchase || buyerRegister === 'Contract' ? { from: '', to: '' } : defaultValidityDates(),
  )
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
    purchase,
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
    setCashIssue(null)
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
        setSellerKind('Order')
        void navigate(registerBase, { replace: true })
        return
      }
      if (!seller && !id && (newKind === 'Quotation' || newKind === 'Contract') && buyerRegister !== newKind) {
        void navigate(
          { pathname: buyerSalesPaths[newKind], search: routeLocation.search, hash: routeLocation.hash },
          { replace: true, state: routeLocation.state },
        )
        return
      }
      if (id) {
        const value = await salesApi.get(id, c.signal)
        if (c.signal.aborted) return
        if (value.kind === 'Invoice' || value.kind === 'Credit') {
          void navigate(registerBase, { replace: true })
          return
        }
        const documentRegister = registerKind(value.kind)
        if (!seller && buyerRegister !== documentRegister) {
          void navigate(
            {
              pathname: `${buyerSalesPaths[documentRegister]}/${value.id}`,
              search: routeLocation.search,
              hash: routeLocation.hash,
            },
            { replace: true, state: routeLocation.state },
          )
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
          setTab(initialOrderTab(value, requestedTab))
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
        const { source, value, reservedNumber } = await sourceDraft(
          sourceId,
          newKind,
          numberKeys.current,
          { key: params.get('installmentKey'), amount: Number(params.get('amount')) },
          c.signal,
        )
        if (!value) {
          if (!c.signal.aborted) void navigate(`${base}/${source.id}`, { replace: true })
          return
        }
        if (reservedNumber !== null && !c.signal.aborted) setReservedNumber(reservedNumber)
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
        const { value, reservedNumber } = await quotationDraftFromRfq(rfq, numberKeys.current, c.signal)
        if (!c.signal.aborted) {
          setReservedNumber(reservedNumber)
          setParties({ buyer: rfq.buyerName, seller: rfq.sellerName })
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
          purchase,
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
    purchase,
    page,
    attempt,
    editRequested,
    directNewQuotation,
    validityDates,
    loadKey,
    requestedTab,
  ])
  useSalesDocumentRefresh(
    id,
    doc,
    isNew || editing || busy || !!action || pendingFiles.length > 0 || awaitingDocument,
    setDoc,
  )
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
  const { leaveRequest, setLeaveRequest, requestLeave } = useUnsavedChangesGuard(editing, busy, navigate)
  function discardChanges() {
    setEditing(false)
    setInput(null)
    setPendingFiles([])
    pendingSaved.current = null
    setQuotationErrors({})
    setValidationNotice(null)
    setCashIssue(null)
    setDeadlineInvalid(false)
  }
  const update = <K extends keyof SalesInput>(key: K, value: SalesInput[K]) => {
    if (readOnlyQuotation) return
    if (cashIssue?.key === key) setCashIssue(null)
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
    setInput((current) =>
      !current || current.rfqId !== suggestion.rfqId ? current : mergeQuotationDraft(current, suggestion, vi),
    )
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
  useQuotationFieldAria(documentForm, quotationErrors, tab, editing)
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!editing || !input || busy || quotationDrafting) return
    const dateIssue = salesDateIssue(input, !!lockedPrice, vi)
    if (dateIssue) {
      if (dateIssue.tab) setTab(dateIssue.tab)
      setValidationNotice({ key: dateIssue.key, message: dateIssue.message })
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
    const refundIssue = refundFieldIssue(input, vi)
    if (refundIssue) {
      showCashIssue(refundIssue)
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
    setCashIssue(null)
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
      if (value.id !== id) void navigate(`${seller ? base : buyerSalesPaths[registerKind(value.kind)]}/${value.id}`)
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
      }
      const code = e instanceof ApiError ? e.code : undefined
      if (code === 'PAYMENT_EVIDENCE_REQUIRED') requireEvidence()
      else if (input.kind === 'Refund' && code === 'REFUND_EXCEEDS_PAYMENT') {
        showCashIssue({ key: 'paidAmount', message: salesError(e, vi) })
      } else if (input.kind === 'Refund' && code === 'PAYMENT_DATE_INVALID') {
        showCashIssue({ key: 'paymentDate', message: salesError(e, vi) })
      } else if (pendingSaved.current) {
        if (!submitting) setTab('files')
        setError(
          (vi
            ? 'Chưa gửi xong chứng từ. Dữ liệu đã nhập được giữ lại; bấm gửi để thử lại. '
            : 'Submission is incomplete. Your input is preserved; submit again to retry. ') + salesError(e, vi),
        )
      } else setError(salesError(e, vi))
    } finally {
      setUploadingFile('')
      setBusy(false)
    }
  }
  async function selectAttachments(files: File[]) {
    if (busy || !files.length) return
    const savedCount = !isNew || pendingSaved.current ? (doc?.files.length ?? 0) : 0
    const selectionError = attachmentSelectionError(files, savedCount + pendingFiles.length, vi)
    if (selectionError) {
      setError(selectionError)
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
        if (cashIssue?.key === 'evidence') setCashIssue(null)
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
    if (cashIssue?.key === 'evidence') setCashIssue(null)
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
    setMessage(defaultActionMessage(name, doc, vi, name === 'SendQuote' ? (draft(doc).actionMessage ?? '') : ''))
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
  useStickyDocumentHeader(documentForm, documentDialog, editing, doc?.id)
  const { field, quoteControl } = salesFieldKit({
    input,
    lockedPrice: !!lockedPrice,
    quotationDialog,
    readOnlyQuotation,
    quotationErrors,
    cashIssue,
    update,
  })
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
  const preview = documentDialog && editing && input ? quotationPreview(input) : null
  const quotationAmounts = editing ? preview : doc ? documentAmounts(doc) : null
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
      if (seller) setSellerKind(registerKind(currentKind))
      void navigate(
        quotationDialog && rfqId ? `${base.replace('/sales', '/requests')}/${encodeURIComponent(rfqId)}` : registerBase,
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
      const { value, reservedNumber } = await quotationDraftFromRfq(rfq, numberKeys.current)
      beginInput(value)
      setReservedNumber(reservedNumber)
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
  const tabs = salesDocumentTabs(currentKind, editing, vi, doc?.organizationId === user?.id)
  const deliveryPaymentBlocked = isDeliveryPaymentBlocked(doc)
  const documentActions = visibleDocumentActions(doc, currentKind, quotationDialog)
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
    <QuotationSummary
      vi={vi}
      estimate={editing || !!estimatedDiscount}
      currency={summaryCurrency}
      amounts={quotationAmounts}
      lateShipmentDiscount={lateShipmentDiscount}
      discountPercent={discountPercent}
      discountedPayable={discountedPayable}
      money={money}
    />
  )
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
      {seller && (
        <SalesNavigation
          selected={(id || isNew ? currentKind : kind) as SalesKind}
          vi={vi}
          onSelect={(selectedKind) =>
            requestLeave(() => {
              setSellerKind(registerKind(selectedKind))
              setState('')
              setQuery('')
              setValidityDates(selectedKind === 'Contract' ? { from: '', to: '' } : defaultValidityDates())
              setPage(1)
              void navigate(base)
            })
          }
        />
      )}
      {error && !documentDialog && !awaitingDocument && (
        <ToastNotice variant="error">
          {error}
          <button type="button" onClick={() => setAttempt((x) => x + 1)}>
            {vi ? 'Tải lại' : 'Reload'}
          </button>
        </ToastNotice>
      )}
      {awaitingDocument ? (
        <SalesDocumentLoading
          title={
            newKind && salesKinds.includes(newKind)
              ? kindLabel(newKind, vi)
              : rfqId || directNewQuotation
                ? kindLabel('Quotation', vi)
                : vi
                  ? 'Chứng từ giao dịch'
                  : 'Transaction document'
          }
          loading={loadedKey !== loadKey}
          error={error}
          vi={vi}
          onClose={() => {
            void navigate(registerBase)
          }}
          onDismissError={() => {
            setError('')
            if (seller && newKind && salesKinds.includes(newKind)) {
              setSellerKind(registerKind(newKind))
              setValidityDates(newKind === 'Contract' ? { from: '', to: '' } : defaultValidityDates())
              setPage(1)
            }
            void navigate(registerBase, { replace: true })
          }}
          onRetry={() => setAttempt((value) => value + 1)}
        />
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
            <SalesDocumentToolbar
              doc={doc}
              currentKind={currentKind}
              documentDialog={documentDialog}
              editing={editing}
              base={registerBase}
              vi={vi}
              locale={locale}
              busy={busy}
              actions={documentActions}
              onChat={openQuotationChat}
              onError={setError}
              onChoose={chooseAction}
              onViewOrderChanges={() => setTab('process')}
              onCommission={() => {
                setTab('commission')
                setAutoPayCommission(true)
              }}
            />
            <h2>
              {kindLabel(currentKind, vi)}{' '}
              {doc && !isNew ? `${doc.number} / ${doc.revision}` : vi ? '— Thêm mới' : '— New'}
            </h2>
            <SalesDocumentNotices
              doc={doc}
              currentKind={currentKind}
              editing={editing}
              base={base}
              vi={vi}
              deliveryPaymentBlocked={deliveryPaymentBlocked}
            />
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
                          paymentDateError={cashIssue?.key === 'paymentDate' ? cashIssue.message : undefined}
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
                    {currentKind === 'Order' && (
                      <ContractSourceReference
                        doc={doc}
                        isNew={isNew}
                        base={base}
                        vi={vi}
                        onOpenSource={(contractId) =>
                          requestLeave(() => {
                            void navigate(`${base}/${contractId}`)
                          })
                        }
                      />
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
                    refund={currentKind === 'Refund'}
                  />
                )}
                {tab === 'files' && (
                  <SalesAttachments
                    required={isCash(currentKind)}
                    evidenceError={cashIssue?.key === 'evidence' ? cashIssue.message : undefined}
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
                  <SalesCashEditingNotice kind={currentKind} vi={vi} />
                )}
                {tab === 'lines' && !editing && doc && isCash(doc.kind) && (
                  <SalesCashSummary doc={doc} vi={vi} money={money} />
                )}
                <SalesDocumentFooter
                  doc={doc}
                  vi={vi}
                  editing={editing}
                  busy={busy}
                  documentDialog={documentDialog}
                  quotationDialog={quotationDialog}
                  summary={
                    isCash(currentKind) ? (
                      <PaymentSummary
                        amount={editing ? (input?.paidAmount ?? 0) : (doc?.paidAmount ?? 0)}
                        currency={input?.currency ?? doc?.currency ?? 'VND'}
                        vi={vi}
                      />
                    ) : (
                      (currentKind !== 'Order' || tab === 'lines') && quotationSummary
                    )
                  }
                  discountedPayable={discountedPayable}
                  money={money}
                  buyerName={doc?.buyerName || parties.buyer}
                  sendConsent={sendConsent}
                  onSendConsentChange={setSendConsent}
                  submitLabel={submission[vi ? 'vi' : 'en']}
                  onCancel={() =>
                    requestLeave(() => {
                      if (isNew) {
                        if (seller) setSellerKind(registerKind(currentKind))
                        void navigate(registerBase)
                      } else if (editRequested && doc) void navigate(`${registerBase}/${doc.id}`, { replace: true })
                    })
                  }
                />
              </fieldset>
            </form>
            {(action === 'PlaceOrder' || action === 'Confirm') && (
              <SalesConfirmDialog
                action={action}
                doc={doc}
                currentKind={currentKind}
                vi={vi}
                busy={busy}
                error={error}
                occurredOn={occurredOn}
                onOccurredOnChange={setOccurredOn}
                message={message}
                onMessageChange={setMessage}
                money={money}
                onSubmit={act}
                onClose={() => setAction('')}
              />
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
              <SalesReasonDialog
                key={action}
                action={action}
                doc={doc}
                vi={vi}
                busy={busy}
                error={error}
                documentDialog={documentDialog}
                quotationDialog={quotationDialog}
                confirmationDeliveryDate={confirmationDeliveryDate}
                message={message}
                onMessageChange={setMessage}
                occurredOn={occurredOn}
                onOccurredOnChange={setOccurredOn}
                holdId={holdId}
                onHoldIdChange={setHoldId}
                consent={consent}
                onConsentChange={setConsent}
                onSubmit={act}
                onClose={() => setAction('')}
              />
            )}
            {validationNotice && (
              <NoticeDialog message={validationNotice.message} onAcknowledge={acknowledgeValidation} />
            )}
          </article>
        </SalesDocumentFrame>
      ) : (
        <>
          <MarketplaceSalesList
            purchaseItem={purchase?.purchaseItem}
            onClearPurchase={() => {
              if (!purchase) return
              const next = new URLSearchParams(params)
              for (const key of Object.keys(purchase)) next.delete(key)
              setParams(next, { replace: true })
            }}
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
            base={registerBase}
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
