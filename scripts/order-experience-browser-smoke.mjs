import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5175'
await mkdir(`${root}/.local`, { recursive: true })
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19463',
  `--user-data-dir=${root}/.local/chrome-order-experience-qa`, 'about:blank'
], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 80; i++) {
    try { pages = await fetch('http://127.0.0.1:19463/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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
  async function openOrder(path) {
    await navigate(path)
    await waitFor(`document.querySelector('.order-form-lines-grid')`)
    assert.equal(await evaluate(`document.querySelector('.sales-tabs [aria-selected="true"]').textContent`), 'Lines')
    assert.equal(await evaluate(`document.querySelector('.order-guidance')`), null)
    const headings = await evaluate(`Array.from(document.querySelectorAll('.order-form-lines-grid th'), cell => cell.textContent)`)
    assert.deepEqual(headings, ['STT', 'Item', 'Unit', 'Quantity', 'Unit price', 'CK %', 'Tax treatment', 'Tax %', 'Amount', 'Specifications'])
    const header = await evaluate(`document.querySelector('.sales-header-fields').textContent`)
    for (const value of ['QA Buyer', 'QA Seller', 'Domestic', 'VND', 'Payment terms']) assert.ok(header.includes(value), header)
    const tabs = await evaluate(`Array.from(document.querySelectorAll('.sales-tabs button'), button => button.textContent)`)
    for (const value of ['Lines', 'Payment schedule', 'Costs', 'Delivery', 'Attachments', 'Notes', 'Messages & history', 'Overview & actions']) assert.ok(tabs.includes(value), tabs)
    assert.ok(await evaluate(`document.querySelector('.quotation-summary').textContent.includes('10.000') || document.querySelector('.quotation-summary').textContent.includes('10,000')`))
    for (const width of [1440, 768, 375, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
      const size = await evaluate(`({width:innerWidth,scroll:document.documentElement.scrollWidth,dialog:document.querySelector('.quotation-form-dialog').clientWidth,dialogScroll:document.querySelector('.quotation-form-dialog').scrollWidth})`)
      assert.ok(size.scroll <= width && size.dialogScroll <= size.dialog, JSON.stringify(size))
      await writeFile(`${root}/.local/order-details-${width}.png`, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await click(`Array.from(document.querySelectorAll('.sales-tabs button')).find(button => button.textContent === 'Overview & actions')`)
    assert.equal(await evaluate(`document.querySelector('.sales-flow .order-agreement, .sales-flow .order-payment-schedule, .sales-flow .order-money-overview')`), null)
    await click(`Array.from(document.querySelectorAll('.sales-tabs button')).find(button => button.textContent === 'Payment schedule')`)
    await waitFor(`document.querySelector('.order-payment-schedule')`)
    assert.ok(await evaluate(`document.querySelector('.order-payment-schedule').textContent.includes('Automatic in-app reminders')`))
    assert.ok(await evaluate(`document.querySelector('.order-money-overview') !== null`))
    await click(`Array.from(document.querySelectorAll('.sales-tabs button')).find(button => button.textContent === 'Overview & actions')`)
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
      const deposit = mode() === 'deposit', received = mode() === 'partial' ? 4 : 0
      const proposal = JSON.parse(sessionStorage.getItem('qa.proposal') || 'null')
      const base = { organizationId: 'seller', buyerId: 'buyer', rfqId: 'rfq', rootId: 'order', sourceId: null, revision: 1, version: mode(), state: 'Accepted', isBuyer: !seller(), buyerName: 'QA Buyer', sellerName: 'QA Seller', market: 'Domestic', currency: 'VND', validUntil: '2099-01-01', destination: sessionStorage.getItem('qa.destination') || 'Warehouse', paymentTerms: '30% before shipment, balance after receipt', neededOn: null, deliveryMethod: '', incoterm: '', incotermPlace: '', packaging: '', notes: '', internalNotes: '', externalReference: '', issuer: '', fee: 0, feeTaxRate: 0, documentDiscount: 0, paidAmount: 0, paid: 0, total: 10000, createdAt: now, updatedAt: now, lines: [line], events: [], approvals: [], holds: [], files: [], sources: [] }
      const tasks = deposit ? [task('DEPOSIT_REQUIRED', 'Buyer', 'Create:Payment', !seller(), { amount: 3000 }), task('UNFULFILLED_QUANTITY', 'Seller', 'Create:Delivery', false, { quantity: 10, item: 'Coffee', unit: 'tons' })] : [task('AWAITING_RECEIPT', 'Buyer', 'ViewDocument', !seller(), { documentId: 'delivery', documentNumber: 'DEL-QA' })]
      const installment = (key, amount, paid, dueOn, required) => ({ key, lineId: key, label: key, trigger: required ? 'OrderConfirmed' : 'EachReceipt', amount, received: paid, pending: 0, outstanding: amount - paid, dueOn, overdueDays: 0, requiredBeforeDelivery: required, receipts: [] })
      const order = { ...base, id: 'order', number: 'ORD-QA', kind: 'Order', workflowStatus: deposit ? 'AwaitingDeposit' : 'AwaitingReceipt', allowedActions: seller() ? ['Create:Delivery', 'Create:Payment', 'Hold', 'Close', 'Finalize'] : ['Create:Payment', 'Finalize'], guidance: { stage: deposit ? 'Deposit' : 'Receipt', tasks, completionBlockers: tasks }, money: { expected: 10000, declaredPending: 0, received: deposit ? 0 : 3000, refunded: 0, netReceived: deposit ? 0 : 3000, outstanding: deposit ? 10000 : 7000, overpaid: 0, invoiceApplied: 0 }, operations: { fulfillment: deposit ? 'AwaitingShipment' : 'AwaitingReceipt', payment: deposit ? 'AwaitingDeposit' : 'PaymentNotDue', canShip: false, beforeDeliveryOutstanding: deposit ? 3000 : 0, due: deposit ? 3000 : 0, overdue: 0, pending: 0, nextDueOn: deposit ? today : null }, paymentScheduleTerms: terms, paymentSchedule: { terms, revision: 1, active: true, today, due: deposit ? 3000 : 0, overdue: 0, beforeDeliveryOutstanding: deposit ? 3000 : 0, nextDueOn: deposit ? today : null, nextDueAmount: deposit ? 3000 : 0, installments: [installment('deposit', 3000, deposit ? 0 : 3000, today, true), installment('balance', 7000, 0, null, false)], proposal: null, canPropose: true, canReview: false, canWithdraw: false, canOverrideDelivery: seller() && deposit }, orderChanges: { proposal, history: JSON.parse(sessionStorage.getItem('qa.changeHistory') || '[]'), canPropose: !proposal, canReview: !!proposal && proposal.proposedByBuyer === seller(), canWithdraw: !!proposal && proposal.proposedByBuyer !== seller(), canChangeAmounts: deposit } }
      const delivery = { ...base, id: 'delivery', number: 'DEL-QA', kind: 'Delivery', sourceId: 'order', state: 'Confirmed', goodsReceiptToday: today, lines: [{ ...line, id: 'delivery-line', sourceLineId: 'line', received }], allowedActions: seller() ? [] : ['AcknowledgeDelivery', 'Create:Return'] }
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
        const command = JSON.parse(init.body)
        if (command.action === 'ConfirmOrder') { sessionStorage.setItem('qa.confirmOrder', JSON.stringify(command)); sessionStorage.setItem('qa.mode', 'deposit'); return json(documents()[0]) }
        const body = JSON.parse(init.body); sessionStorage.setItem('qa.receipt', JSON.stringify(body)); sessionStorage.setItem('qa.mode', 'partial'); return json(documents()[1])
      }
      if (p.endsWith('/order-change') && init.method === 'POST') {
        const body = JSON.parse(init.body)
        const history = JSON.parse(sessionStorage.getItem('qa.changeHistory') || '[]')
        if (body.action === 'Propose') {
          const proposal = { ...body, id: `change-${history.length + 1}`, revision: history.length + 1, proposedByBuyer: !seller() }
          sessionStorage.setItem('qa.proposal', JSON.stringify(proposal))
          history.unshift({ proposal, status: 'Pending', createdAt: new Date().toISOString(), resolvedAt: null, resolvedByBuyer: null })
        } else {
          const proposal = JSON.parse(sessionStorage.getItem('qa.proposal'))
          if (body.action === 'Accept') sessionStorage.setItem('qa.destination', proposal.destination)
          const entry = history.find(entry => entry.proposal.id === proposal.id)
          Object.assign(entry, { status: { Accept: 'Accepted', Reject: 'Rejected', Withdraw: 'Withdrawn' }[body.action], resolvedAt: new Date().toISOString(), resolvedByBuyer: !seller() })
          sessionStorage.removeItem('qa.proposal')
        }
        sessionStorage.setItem('qa.changeHistory', JSON.stringify(history))
        return json(documents()[0])
      }
      if (p === '/api/v1/sales/documents') { sessionStorage.setItem('qa.work', u.searchParams.get('work') || ''); return json({ items: [documents()[0]], totalCount: 1, totalPages: 1, page: 1 }) }
      if (p.endsWith('/order')) {
        const order = documents()[0]
        if (mode() === 'confirmation') {
          const confirm = task('ORDER_TERMS_REQUIRED', 'Seller', 'ConfirmOrder', seller())
          return json({ ...order, state: 'AwaitingSeller', allowedActions: seller() ? ['ConfirmOrder', 'ProposeChange', 'Decline'] : [], guidance: { stage: 'Confirmation', tasks: [confirm], completionBlockers: [confirm] } })
        }
        return json(order)
      }
      if (p.endsWith('/contract')) return json({ ...documents()[0], id: 'contract', number: 'CON-QA', kind: 'Contract', state: 'Draft', effectiveFrom: today, effectiveUntil: null, allowedActions: ['Edit'], sources: [] })
      if (p.endsWith('/delivery')) return json(documents()[1])
      return json([])
    }
  }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${installMocks.toString()})()` })
  await navigate('/')
  await evaluate(`localStorage.setItem('vygo.locale','en');sessionStorage.clear();sessionStorage.setItem('qa.role','Seller')`)
  await openOrder('/seller/sales/order')
  await waitFor(`document.querySelector('.order-changes')`)
  assert.equal(await evaluate(`document.querySelector('.order-progress-overview, .order-guidance')`), null)
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('.sales-document > .sales-toolbar button')).some(b=>b.textContent==='Ship goods')`), false)
  await click(`Array.from(document.querySelectorAll('.order-changes button')).find(b=>b.textContent.includes('Propose amendment'))`)
  await waitFor(`document.querySelector('.sales-action-dialog[open] form')`)
  for (const width of [1440, 768, 375, 320]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    const size = await evaluate(`(() => { const dialog = document.querySelector('.sales-action-dialog'); return { width: dialog.clientWidth, scroll: dialog.scrollWidth }; })()`)
    assert.ok(size.scroll <= size.width, JSON.stringify(size))
    if (width === 1440) assert.ok(size.width >= 850, JSON.stringify(size))
    await writeFile(`${root}/.local/order-amendment-${width}.png`, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await setValue('.sales-action-dialog input', 'New warehouse')
  await setValue('.sales-action-dialog textarea', 'New delivery destination')
  await click(`document.querySelector('.sales-action-dialog button[type="submit"]')`)
  await waitFor(`document.querySelector('.order-changes').textContent.includes('Pending order amendment')`)
  assert.equal(await evaluate(`sessionStorage.getItem('qa.destination')`), null)
  await evaluate(`sessionStorage.setItem('qa.role','Buyer')`)
  await openOrder('/buyer/sales/order')
  await waitFor(`document.querySelector('.order-changes')`)
  await click(`Array.from(document.querySelectorAll('.order-changes button')).find(b=>b.textContent.includes('Accept amendment'))`)
  await waitFor(`sessionStorage.getItem('qa.destination')==='New warehouse'`)
  await waitFor(`document.querySelector('.order-amendment-history')`)
  assert.match(await evaluate(`document.querySelector('.order-amendment-history').textContent`), /Accepted.*New warehouse.*New delivery destination/s)
  await openOrder('/buyer/sales/order')
  assert.match(await evaluate(`document.querySelector('.order-amendment-history').textContent`), /Accepted.*New warehouse.*New delivery destination/s)
  await writeFile(`${root}/.local/order-amendment-history.png`, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  await evaluate(`sessionStorage.setItem('qa.mode','shipment')`)
  await openOrder('/buyer/sales/order')
  await waitFor(`document.querySelector('.order-fulfillment button')`)
  await click(`document.querySelector('.order-fulfillment button')`)
  await waitFor(`document.querySelector('.sales-action-dialog input[type="date"]')`)
  assert.equal(await evaluate(`document.querySelector('.sales-action-dialog input[type="date"]').value`), '2026-11-21')
  await setValue('.sales-action-dialog input[aria-label="Coffee quantity"]', '4')
  assert.equal(await evaluate(`document.querySelector('.sales-action-dialog input[aria-label="Coffee acceptedQuantity"]').value`), '4')
  await click(`document.querySelector('.sales-action-dialog button[type="submit"]')`)
  await waitFor(`!document.querySelector('.sales-action-dialog[open]')`)
  const receipt = JSON.parse(await evaluate(`sessionStorage.getItem('qa.receipt')`))
  assert.equal(receipt.action, 'AcknowledgeDelivery'); assert.equal(receipt.receiptLines[0].quantity, 4); assert.ok(receipt.requestKey)
  await waitFor(`document.querySelector('.order-fulfillment').textContent.includes('4/10')`)
  for (const width of [1440, 768, 375, 320]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    const size = await evaluate(`({width:innerWidth,scroll:document.documentElement.scrollWidth,dialog:document.querySelector('.quotation-form-dialog').clientWidth,dialogScroll:document.querySelector('.quotation-form-dialog').scrollWidth})`)
    assert.ok(size.scroll <= width && size.dialogScroll <= size.dialog, JSON.stringify(size))
    await writeFile(`${root}/.local/order-experience-${width}.png`, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  }
  await evaluate(`sessionStorage.setItem('qa.role','Seller')`)
  await evaluate(`sessionStorage.setItem('qa.mode','confirmation')`)
  await navigate('/seller/sales/order')
  await waitFor(`Array.from(document.querySelectorAll('.sales-document > .sales-toolbar button')).some(button => button.textContent === 'Confirm order')`)
  await click(`Array.from(document.querySelectorAll('.sales-document > .sales-toolbar button')).find(button => button.textContent === 'Confirm order')`)
  await waitFor(`sessionStorage.getItem('qa.confirmOrder')`)
  assert.equal(await evaluate(`document.querySelector('.sales-action-dialog[open]')`), null)
  assert.equal(JSON.parse(await evaluate(`sessionStorage.getItem('qa.confirmOrder')`)).action, 'ConfirmOrder')
  await waitFor(`!Array.from(document.querySelectorAll('.sales-document > .sales-toolbar button')).some(button => button.textContent === 'Confirm order')`)
  await click(`Array.from(document.querySelectorAll('.sales-tabs button')).find(button => button.textContent === 'VYGO commission')`)
  await waitFor(`document.querySelector('.order-commission-balance strong')`)
  assert.equal(await evaluate(`document.querySelector('.order-commission-balance strong').textContent`), 'Not accrued')
  assert.equal(await evaluate(`document.querySelector('.commission-payments-panel')`), null)
  assert.match(await evaluate(`document.querySelector('.order-commission-basis').textContent`), /No commission is payable before order completion/)
  await navigate('/seller/sales/contract?edit=1')
  await waitFor(`document.querySelector('#contract-effective-until')`)
  assert.equal(await evaluate(`document.querySelector('.sales-document > form').noValidate`), true)
  await click(`document.querySelector('.sales-document > form button[type="submit"]')`)
  await waitFor(`document.querySelector('.vygo-notice-dialog[open]')`)
  assert.match(await evaluate(`document.querySelector('.vygo-notice-body').textContent`), /contract expiry date/i)
  await click(`document.querySelector('.vygo-notice-dialog button')`)
  await waitFor(`document.activeElement.id === 'contract-effective-until'`)
  await evaluate(`sessionStorage.setItem('qa.role','Buyer')`)
  await navigate('/buyer/sales')
  await waitFor(`document.querySelector('.marketplace-sales-list')`)
  assert.equal(await evaluate(`document.querySelector('.order-work-filters')`), null)
  await click(`Array.from(document.querySelectorAll('.marketplace-sales-list > .sales-toolbar button')).find(b=>b.textContent==='Search')`)
  await waitFor(`document.querySelector('.list-search-dialog[open]')`)
  await evaluate(`(() => { const select = document.querySelector('.list-search-dialog select'); select.value = 'Overdue'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`)
  assert.notEqual(await evaluate(`sessionStorage.getItem('qa.work')`), 'Overdue')
  await click(`document.querySelector('.list-search-dialog button[type="submit"]')`)
  await waitFor(`sessionStorage.getItem('qa.work')==='Overdue'`)
  assert.equal(exceptions.length, 0, JSON.stringify(exceptions))
  console.log('PASS deposit gating UI, reminder explanation, bilateral amendment comparison, partial receipt payload and prefill, work filters, 320–1440px; zero JS exceptions')
  await send('Browser.close').catch(() => {})
} finally { socket?.close(); if (browser.exitCode === null) browser.kill() }
