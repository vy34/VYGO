import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5175'
await mkdir(`${root}/.local`, { recursive: true })
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19464',
  `--user-data-dir=${root}/.local/chrome-receipt-confirmation-qa`, 'about:blank'
], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 80; i++) {
    try { pages = await fetch('http://127.0.0.1:19464/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(pages?.some(p => p.type === 'page'), 'Chrome available')
  socket = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  const pending = new Map(), exceptions = []
  let sequence = 0
  socket.addEventListener('message', event => {
    const result = JSON.parse(event.data)
    if (result.method === 'Runtime.exceptionThrown') exceptions.push(result.params)
    const task = pending.get(result.id)
    if (!task) return
    clearTimeout(task.timer); pending.delete(result.id)
    result.error ? task.reject(new Error(JSON.stringify(result.error))) : task.resolve(result.result)
  })
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence
      pending.set(id, { resolve, reject, timer: setTimeout(() => reject(new Error(method)), 15000) })
      socket.send(JSON.stringify({ id, method, params }))
    })
  }
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  async function waitFor(expression) {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(`Boolean(${expression})`)) return
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new Error(`Missing ${expression}: ${await evaluate('document.body.innerText.slice(-1600)')}`)
  }
  async function navigate(path) {
    const before = await evaluate('performance.timeOrigin')
    await send('Page.navigate', { url: origin + path })
    await waitFor(`performance.timeOrigin !== ${before} && document.readyState === 'complete'`)
  }
  async function click(expression) { await evaluate(`${expression}.click()`); await new Promise(resolve => setTimeout(resolve, 120)) }
  async function setValue(selector, value) {
    await evaluate(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)}); e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); })()`)
  }
  function installMocks() {
    const native = fetch.bind(window), json = value => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } })
    const seller = () => sessionStorage.getItem('qa.role') !== 'Buyer'
    const mode = () => sessionStorage.getItem('qa.mode') || 'deposit'
    const now = new Date().toISOString()
    const today = '2026-11-21'
    const line = { id: 'line', name: 'Coffee', unit: 'tons', quantity: 10, unitPrice: 1000, net: 10000, total: 10000, tax: 0, discount: 0, discountRate: 0, taxRate: 0, taxTreatment: 'NotDeclared', taxCode: '', specifications: '', received: 0, accepted: 0, delivered: 0, issued: 0, invoiced: 0, reserved: 0, closedQuantity: 0 }
    const task = (code, party, action, canAct, extra = {}) => ({ code, responsibleParty: party, action, canAct, documentId: 'order', documentNumber: 'ORD-QA', amount: null, item: null, quantity: null, unit: null, ...extra })
    const terms = { timeZoneId: 'Asia/Ho_Chi_Minh', lines: [{ id: 'deposit', label: 'Deposit 30%', amountType: 'Percentage', value: 30, trigger: 'OrderConfirmed', days: 3, dueOn: null, requiredBeforeDelivery: true }, { id: 'balance', label: 'Balance', amountType: 'Balance', value: 0, trigger: 'EachReceipt', days: 15, dueOn: null, requiredBeforeDelivery: false }] }
    function documents() {
      const deposit = mode() === 'deposit', received = mode() === 'received' ? 10 : mode() === 'partial' ? 4 : 0
      const base = { organizationId: 'seller', buyerId: 'buyer', rfqId: 'rfq', rootId: 'order', sourceId: null, revision: 1, version: mode(), state: 'Accepted', isBuyer: !seller(), buyerName: 'QA Buyer', sellerName: 'QA Seller', market: 'Domestic', currency: 'VND', validUntil: '2099-01-01', destination: sessionStorage.getItem('qa.destination') || 'Warehouse', paymentTerms: '30% before shipment, balance after receipt', neededOn: null, deliveryMethod: '', incoterm: '', incotermPlace: '', packaging: '', notes: '', internalNotes: '', externalReference: '', issuer: '', fee: 0, feeTaxRate: 0, documentDiscount: 0, paidAmount: 0, paid: 0, total: 10000, createdAt: now, updatedAt: now, lines: [line], events: [], approvals: [], holds: [], files: [], sources: [] }
      const tasks = deposit ? [task('DEPOSIT_REQUIRED', 'Buyer', 'Create:Payment', !seller(), { amount: 3000 }), task('UNFULFILLED_QUANTITY', 'Seller', 'Create:Delivery', false, { quantity: 10, item: 'Coffee', unit: 'tons' })] : [task('AWAITING_RECEIPT', 'Buyer', 'ViewDocument', !seller(), { documentId: 'delivery', documentNumber: 'DEL-QA' })]
      const installment = (key, amount, paid, dueOn, required) => ({ key, lineId: key, label: key, trigger: required ? 'OrderConfirmed' : 'EachReceipt', amount, received: paid, pending: 0, outstanding: amount - paid, dueOn, overdueDays: 0, requiredBeforeDelivery: required, receipts: [] })
      const order = { ...base, id: 'order', number: 'ORD-QA', kind: 'Order', workflowStatus: deposit ? 'AwaitingDeposit' : 'AwaitingReceipt', allowedActions: seller() ? ['Create:Delivery', 'Create:Payment', 'Hold', 'Close', 'Finalize'] : ['Create:Payment', 'Finalize'], guidance: { stage: deposit ? 'Deposit' : 'Receipt', tasks, completionBlockers: tasks }, money: { expected: 10000, declaredPending: 0, received: deposit ? 0 : 3000, refunded: 0, netReceived: deposit ? 0 : 3000, outstanding: deposit ? 10000 : 7000, overpaid: 0, invoiceApplied: 0 }, operations: { fulfillment: deposit ? 'AwaitingShipment' : 'AwaitingReceipt', payment: deposit ? 'AwaitingDeposit' : 'PaymentNotDue', canShip: false, beforeDeliveryOutstanding: deposit ? 3000 : 0, due: deposit ? 3000 : 0, overdue: 0, pending: 0, nextDueOn: deposit ? today : null }, paymentScheduleTerms: terms, paymentSchedule: { terms, revision: 1, active: true, today, due: deposit ? 3000 : 0, overdue: 0, beforeDeliveryOutstanding: deposit ? 3000 : 0, nextDueOn: deposit ? today : null, nextDueAmount: deposit ? 3000 : 0, installments: [installment('deposit', 3000, deposit ? 0 : 3000, today, true), installment('balance', 7000, 0, null, false)], proposal: null, canPropose: true, canReview: false, canWithdraw: false, canOverrideDelivery: seller() && deposit } }
      if (received === 10) {
        order.workflowStatus = 'AwaitingPayment'
        const payment = task('BALANCE_REQUIRED', 'Buyer', 'Create:Payment', !seller(), { amount: 7000 })
        order.guidance = { stage: 'Payment', tasks: [payment], completionBlockers: [payment] }
      }
      const delivery = { ...base, id: 'delivery', number: 'DEL-QA', kind: 'Delivery', sourceId: 'order', state: 'Confirmed', goodsReceiptToday: today, lines: [{ ...line, id: 'delivery-line', sourceLineId: 'line', received }], allowedActions: seller() || received === 10 ? [] : ['AcknowledgeDelivery', 'Create:Return'] }
      return deposit ? [order] : [order, delivery]
    }
    window.fetch = async (input, init = {}) => {
      const u = new URL(typeof input === 'string' ? input : input.url, location.origin), p = u.pathname
      if (!p.startsWith('/api/')) return native(input, init)
      if (p.endsWith('/csrf')) return json({ token: 'qa' })
      if (p.endsWith('/refresh')) return json({ accessToken: 'qa', expiresAt: '2099-01-01', user: { id: seller() ? 'seller' : 'buyer', displayName: 'QA', email: 'qa@test.test', roles: [seller() ? 'Seller' : 'Buyer'] } })
      if (p === '/api/v1/onboarding') return json([{ role: seller() ? 'Seller' : 'Buyer', completed: true, version: '1', draft: { step: 3, company: { companyName: 'QA' }, products: [], certificates: [], profile: { companyName: 'QA' } } }])
      if (p.includes('/workspaces/')) return json({})
      if (p === '/api/v1/marketplace/orders/order/commission') return json({ orderCompleted: false, currency: 'VND', rate: 5, actualCollected: 3000, charge: 0, paid: 0, outstanding: 0, sellerCredit: 0, entries: [], receipts: [] })
      if (p.endsWith('/history')) return json([])
      if (p.endsWith('/flow')) return json({ orderId: 'order', completedAt: null, canManageCases: true, documents: documents(), lines: [{ lineId: 'line', name: 'Coffee', unit: 'tons', ordered: 10, shipped: mode() === 'deposit' ? 0 : 10, received: mode() === 'partial' ? 4 : 0, accepted: mode() === 'partial' ? 4 : 0, returned: 0, closed: 0, invoiced: 0 }], completionBlockers: ['AWAITING_RECEIPT'], cases: [], invoiced: 0, credited: 0, paid: 3000, outstanding: 7000, unallocated: 0 })
      if (p.endsWith('/actions') && init.method === 'POST') {
        if (sessionStorage.getItem('qa.failReceipt')) return new Response(JSON.stringify({ errorCode: 'RECEIPT_QUANTITY_INVALID' }), { status: 400, headers: { 'Content-Type': 'application/json' } })
        const body = JSON.parse(init.body); sessionStorage.setItem('qa.receipt', JSON.stringify(body)); sessionStorage.setItem('qa.mode', body.receiptLines[0].quantity === 10 ? 'received' : 'partial'); return json(documents()[1])
      }
      if (p === '/api/v1/sales/documents') { sessionStorage.setItem('qa.work', u.searchParams.get('work') || ''); return json({ items: [documents()[0]], totalCount: 1, totalPages: 1, page: 1 }) }
      if (p.endsWith('/order')) return json(documents()[0])
      if (p.endsWith('/delivery')) return json(documents()[1])
      return json([])
    }
  }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${installMocks.toString()})()` })
  await navigate('/')
  await evaluate(`localStorage.setItem('vygo.locale','en');sessionStorage.clear();sessionStorage.setItem('qa.role','Buyer')`)
  for (const quantity of [4, 10]) {
    await evaluate(`sessionStorage.setItem('qa.mode','shipment')`)
    await navigate('/buyer/sales/delivery')
    await waitFor(`document.querySelector('.delivery-document')`)
    await click(`Array.from(document.querySelectorAll('.sales-toolbar button')).find(button => button.textContent === 'Confirm goods received')`)
    await waitFor(`document.querySelector('.goods-receipt-dialog[open]')`)
    await setValue('.goods-receipt-dialog input[aria-label="Coffee quantity"]', String(quantity))
    if (quantity === 10) {
      await evaluate(`sessionStorage.setItem('qa.failReceipt','1')`)
      await click(`document.querySelector('.goods-receipt-dialog button[type="submit"]')`)
      await waitFor(`document.querySelector('.vygo-notice-dialog[open]')`)
      assert.equal(await evaluate(`location.pathname`), '/buyer/sales/delivery', 'Failed receipt keeps the delivery form open')
      assert.ok(await evaluate(`!!document.querySelector('.goods-receipt-dialog[open]')`))
      await click(`document.querySelector('.vygo-notice-dialog button')`)
      await evaluate(`sessionStorage.removeItem('qa.failReceipt')`)
    }
    await click(`document.querySelector('.goods-receipt-dialog button[type="submit"]')`)
    await waitFor(`location.pathname === '/buyer/sales/order' && document.querySelector('.order-document')`)
    assert.equal(await evaluate(`document.querySelector('.goods-receipt-dialog[open]')`), null)
    assert.match(await evaluate(`document.querySelector('#rfq-form-title').textContent`), /Order · ORD-QA/)
    assert.equal(await evaluate(`document.querySelector('.sales-tabs [aria-selected="true"]').textContent`), 'Lines')
    if (quantity === 10) await waitFor(`Array.from(document.querySelectorAll('.sales-toolbar button')).some(button => button.textContent === 'Pay')`)
    assert.equal(JSON.parse(await evaluate(`sessionStorage.getItem('qa.receipt')`)).receiptLines[0].quantity, quantity)
  }
  assert.equal(exceptions.length, 0, JSON.stringify(exceptions))
  console.log('PASS partial/full receipt immediately opens the order, updated Pay action, failed receipt stays open; zero JS exceptions')
  await send('Browser.close').catch(() => {})
} finally { socket?.close(); if (browser.exitCode === null) browser.kill() }
