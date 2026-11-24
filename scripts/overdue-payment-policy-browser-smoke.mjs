import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5185'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19483', `--user-data-dir=${root}/.local/chrome-overdue-policy-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19483/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  const target = pages?.find(p => p.type === 'page')
  assert.ok(target, 'Chrome is available')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0
  const pending = new Map(), exceptions = []
  socket.addEventListener('message', event => {
    const response = JSON.parse(event.data)
    if (response.method === 'Runtime.exceptionThrown') exceptions.push(response.params)
    const entry = pending.get(response.id)
    if (!entry) return
    clearTimeout(entry.timer); pending.delete(response.id)
    response.error ? entry.reject(new Error(JSON.stringify(response.error))) : entry.resolve(response.result)
  })
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)) }, 15000)
      pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }))
    })
  }
  async function evaluate(expression) {
    const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails))
    return response.result.value
  }
  async function waitFor(expression) {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(`Boolean(${expression})`)) return
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new Error(`Condition failed: ${expression}; URL: ${await evaluate('location.href')}; text: ${await evaluate('document.body.innerText.slice(-1200)')}`)
  }
  async function input(id, value) {
    await evaluate(`(() => {const e=document.getElementById(${JSON.stringify(id)});if(!e)throw new Error('Missing '+${JSON.stringify(id)});const prototype=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`)
  }
  async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); await new Promise(resolve => setTimeout(resolve, 90)) }
  async function navigate(path) {
    const previous = await evaluate('performance.timeOrigin')
    await send('Page.navigate', { url: origin + path })
    await waitFor(`performance.timeOrigin !== ${previous} && document.readyState === 'complete'`)
  }
  async function reload() {
    const previous = await evaluate('performance.timeOrigin')
    await send('Page.reload')
    await waitFor(`performance.timeOrigin !== ${previous} && document.readyState === 'complete'`)
  }
  async function step(index) { await waitFor(`document.querySelector('.seller-step-badge')?.textContent.includes('${index} / 4')`) }
  async function next(index) { await click('.seller-actions .seller-primary'); await step(index) }
  async function screenshot(width, name) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await evaluate('scrollTo(0,0);document.querySelector("dialog[open]")?.scrollTo(0,0)')
    await new Promise(resolve => setTimeout(resolve, 130))
    const size = await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth,dialog:document.querySelector("dialog[open]")?{width:document.querySelector("dialog").clientWidth,scroll:document.querySelector("dialog").scrollWidth}:null})')
    assert.equal(size.width, width)
    assert.ok(size.scroll <= width, JSON.stringify(size))
    if (size.dialog) assert.ok(size.dialog.scroll <= size.dialog.width, JSON.stringify(size))
    const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
    await writeFile(`${root}/.local/${name}.png`, Buffer.from(image.data, 'base64'))
  }
  async function chooseFile(selector, name = 'ERC.pdf', type = 'application/pdf', large = false) {
    const photo = type.startsWith('image/') ? await readFile(`${root}/VYGO_FE/public/images/connection/rice.jpg`, 'base64') : ''
    await evaluate(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); const transfer=new DataTransfer(); transfer.items.add(new File([${large ? 'new Uint8Array(16*1024*1024)' : photo ? `Uint8Array.from(atob(${JSON.stringify(photo)}),c=>c.charCodeAt(0))` : "'%PDF-1.4 QA file'"}],${JSON.stringify(name)},{type:${JSON.stringify(type)}}));e.files=transfer.files;e.dispatchEvent(new Event('change',{bubbles:true})); })()`)
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  await send('Page.enable'); await send('Runtime.enable')

  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const native = fetch.bind(window), json = data => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
    const role = () => sessionStorage.getItem('qa.role') || 'Seller';
    const now = new Date().toISOString();
    const terms = { timeZoneId: 'Asia/Ho_Chi_Minh', lines: [{ id: '11111111-1111-4111-8111-111111111111', label: 'Balance', amountType: 'Balance', value: 0, trigger: 'FullReceipt', days: 30, dueOn: null, requiredBeforeDelivery: false }] };
    const document = () => {
      const cancelled = sessionStorage.getItem('qa.cancelled') === '1';
      const proposal = JSON.parse(sessionStorage.getItem('qa.proposal') || 'null');
      const agreed = JSON.parse(sessionStorage.getItem('qa.agreed') || 'null') || terms;
      return { id: 'order', organizationId: 'seller', buyerId: 'buyer', rfqId: 'rfq', rootId: 'order', sourceId: null, kind: 'Order', number: 'ORD-QA', revision: 1, state: cancelled ? 'Cancelled' : 'Accepted', version: sessionStorage.getItem('qa.version') || 'v1', isBuyer: role() === 'Buyer', buyerName: 'DASUN', sellerName: 'LOC TROI', market: 'Domestic', currency: 'VND', validUntil: '2099-01-01', destination: 'Warehouse', paymentTerms: 'Net 30', packaging: '', notes: '', internalNotes: '', externalReference: '', issuer: '', fee: 0, feeTaxRate: 0, documentDiscount: 0, paidAmount: 0, paid: 0, total: 10000, createdAt: now, updatedAt: now, lines: [{ id: 'line', name: 'Coffee', unit: 'kg', quantity: 10, unitPrice: 1000, total: 10000, net: 10000, tax: 0, discount: 0, discountRate: 0, taxRate: 0, taxTreatment: 'NotDeclared', specifications: '', accepted: 4, delivered: 4, issued: 0, received: 4, invoiced: 0, reserved: 0, closedQuantity: 0 }], events: [], approvals: [], holds: [], files: [], sources: [], allowedActions: cancelled ? ['Message'] : ['Create:Payment','Create:Delivery','Finalize'],
        money: { expected: cancelled ? 0 : 10000, declaredPending: 0, received: 3000, refunded: 0, netReceived: 3000, outstanding: cancelled ? 0 : 7000, overpaid: cancelled ? 3000 : 0, invoiceApplied: 0 },
        paymentScheduleTerms: agreed, paymentSchedule: { terms: agreed, revision: sessionStorage.getItem('qa.agreed') ? 2 : 1, active: !cancelled, today: '2026-11-24', due: 7000, overdue: 7000, beforeDeliveryOutstanding: 0, nextDueOn: null, nextDueAmount: 0, proposal, canPropose: !cancelled && !proposal, canReview: !!proposal && proposal.proposedByBuyer !== (role() === 'Buyer'), canWithdraw: !!proposal && proposal.proposedByBuyer === (role() === 'Buyer'), installments: [{ key: 'balance', lineId: terms.lines[0].id, label: 'Balance', trigger: 'FullReceipt', dueOn: '2026-11-16', amount: 10000, received: 3000, pending: 0, outstanding: 7000, overdueDays: 8, requiredBeforeDelivery: false, receipts: [] }] },
        paymentPolicy: { overdueDays: cancelled ? 0 : 8, overdueUnreported: cancelled ? 0 : 7000, creditBlocked: !cancelled, newOrdersBlocked: !cancelled, shipmentBlocked: !cancelled, escalated: false, autoCancelEligible: false, cancellationSettlementPending: cancelled, disputed: false }, buyerPaymentRestriction: { overdueDays: 8, creditBlocked: !cancelled, newOrdersBlocked: !cancelled, debtOrderId: 'order', debtOrderNumber: 'ORD-QA' }
      };
    };
    window.fetch = async (input, init = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.origin), path = url.pathname;
      if (!path.startsWith('/api/')) return native(input, init);
      if (path.endsWith('/csrf')) return json({ token: 'qa' });
      if (path.endsWith('/refresh')) return json({ accessToken: 'qa', expiresAt: '2099-01-01', user: { id: role().toLowerCase(), displayName: 'QA', email: 'qa@example.test', roles: [role()] } });
      if (path === '/api/v1/onboarding') return json([{ role: role(), completed: true, version: '1', draft: { step: 3, company: { companyName: 'QA' }, products: [], certificates: [], profile: { companyName: 'QA' } } }]);
      if (path.endsWith('/customer-debts')) return json([{ orderId: 'order', orderNumber: 'ORD-QA', buyerName: 'DASUN', sellerName: 'LOC TROI', currency: 'VND', overdueAmount: 7000, overdueDays: 30, escalated: true, cancellationSettlementPending: false }]);
      if (path.endsWith('/payment-schedule')) {
        const body = JSON.parse(init.body); sessionStorage.setItem('qa.command', JSON.stringify(body)); sessionStorage.setItem('qa.version', 'v' + (Date.now()));
        if (body.action === 'Propose') sessionStorage.setItem('qa.proposal', JSON.stringify({ terms: body.terms, proposedByBuyer: role() === 'Buyer', reason: body.reason, createdAt: now }));
        if (body.action === 'Accept') { sessionStorage.setItem('qa.agreed', JSON.stringify(JSON.parse(sessionStorage.getItem('qa.proposal')).terms)); sessionStorage.removeItem('qa.proposal'); }
        if (body.action === 'Withdraw' || body.action === 'Reject') sessionStorage.removeItem('qa.proposal');
        return json(document());
      }
      if (path.endsWith('/flow')) return json({ orderId: 'order', completedAt: null, canManageCases: false, documents: [{ ...document(), id: 'payment', number: 'PAY-QA', kind: 'Payment', state: 'Confirmed', paidAmount: 3000, allowedActions: role() === 'Seller' ? ['Create:Refund'] : [] }], lines: [], completionBlockers: [], cases: [], invoiced: 0, credited: 0, paid: 3000, outstanding: 0, unallocated: 3000 });
      if (path.endsWith('/order')) return json(document());
      if (path === '/api/v1/sales/documents') return json({ items: [document()], totalCount: 1, totalPages: 1, page: 1 });
      return json([]);
    };
  })();` });
  async function clickText(selector, text) {
    await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(e => e.textContent.includes(${JSON.stringify(text)})).click()`);
  }
  await navigate('/');
  await evaluate(`localStorage.setItem('vygo.locale','vi');sessionStorage.setItem('qa.role','Seller')`);
  await navigate('/seller/sales/order?tab=payment');
  await waitFor(`document.querySelector('.payment-schedule-command')`);
  assert.ok(await evaluate(`document.querySelector('.payment-policy-alert').textContent.includes('Tạm dừng giao tiếp')`));
  assert.ok(await evaluate(`document.body.textContent.includes('chặn đơn mới')`));
  await clickText('.payment-schedule-actions button', 'Đề xuất gia hạn');
  await waitFor(`document.querySelector('dialog[open] .payment-schedule-editor')`);
  await evaluate(`(() => { const e=document.querySelector('dialog[open] textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Xin gia hạn thêm 7 ngày'); e.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await screenshot(375, 'overdue-policy-extension-375');
  await screenshot(1440, 'overdue-policy-extension-1440');
  await clickText('dialog[open] button', 'Gửi đề xuất');
  await waitFor(`document.querySelector('.payment-schedule-proposal')`);
  assert.equal(await evaluate(`JSON.parse(sessionStorage.getItem('qa.command')).action`), 'Propose');
  await evaluate(`sessionStorage.setItem('qa.role','Buyer')`);
  await navigate('/buyer/sales/order?tab=payment');
  await waitFor(`document.querySelector('.payment-schedule-proposal')`);
  assert.ok(await evaluate(`document.querySelector('.payment-installment-pay:not(:disabled)') !== null`), 'Existing schedule remains payable during a proposal');
  await clickText('.payment-schedule-actions button', 'Chấp thuận lịch mới');
  await waitFor(`!document.querySelector('.payment-schedule-proposal')`);
  assert.equal(await evaluate(`JSON.parse(sessionStorage.getItem('qa.command')).action`), 'Accept');
  assert.equal(await evaluate(`JSON.parse(sessionStorage.getItem('qa.command')).expectedVersion.startsWith('v')`), true);
  await evaluate(`sessionStorage.setItem('qa.role','Seller');sessionStorage.setItem('qa.cancelled','1')`);
  await navigate('/seller/sales/order?tab=payment');
  await waitFor(`document.querySelector('.cancelled-order-funds a')`);
  assert.equal(await evaluate(`document.querySelector('.cancelled-order-funds a:last-child').getAttribute('href')`), '/seller/sales?source=payment&kind=Refund');
  assert.ok(await evaluate(`document.querySelector('.order-payment-status').textContent.includes('Đơn đã hủy')`));
  for (const width of [1440, 375, 320]) await screenshot(width, 'overdue-policy-cancelled-' + width);
  await evaluate(`sessionStorage.setItem('qa.role','Admin');localStorage.setItem('vygo.locale','en')`);
  await navigate('/admin/commissions?tab=debts');
  await waitFor(`document.body.textContent.includes('Admin follow-up required')`);
  assert.ok(await evaluate(`document.body.textContent.includes('DASUN') && document.body.textContent.includes('30 days')`));
  await screenshot(1440, 'overdue-policy-admin-1440');
  assert.equal(exceptions.length, 0, JSON.stringify(exceptions));
  console.log('PASS overdue payment policy: blocked shipment and purchasing banners, extension proposal and consent, payment during proposal, cancelled deposit refund link, admin debt queue, VI/EN and responsive layouts; zero JS exceptions');
  await send('Browser.close').catch(() => {});
} finally { socket?.close(); if (browser.exitCode === null) browser.kill() }
