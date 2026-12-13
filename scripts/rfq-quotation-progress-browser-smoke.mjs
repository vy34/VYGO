import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5176'
const artifacts = new URL('../.local/rfq-progress/', import.meta.url)
await mkdir(artifacts, { recursive: true })
const chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--disable-gpu', '--no-first-run', '--remote-debugging-port=19459',
  `--user-data-dir=${new URL('../.local/chrome-rfq-progress', import.meta.url).pathname.replace(/^\//, '')}`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let target
  for (let i = 0; i < 80 && !target; i++) {
    try { target = (await fetch('http://127.0.0.1:19459/json').then(r => r.json())).find(p => p.type === 'page') } catch {}
    if (!target) await new Promise(r => setTimeout(r, 100))
  }
  assert.ok(target, 'Chrome started')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise(r => socket.addEventListener('open', r, { once: true }))
  let sequence = 0
  const pending = new Map(), exceptions = []
  socket.addEventListener('message', event => {
    const response = JSON.parse(event.data)
    if (response.method === 'Runtime.exceptionThrown') exceptions.push(response.params)
    const request = pending.get(response.id)
    if (request) { pending.delete(response.id); response.error ? request.reject(response.error) : request.resolve(response.result) }
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  const wait = async expression => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(expression)) return
      await new Promise(r => setTimeout(r, 100))
    }
    throw new Error(`Timed out: ${expression}; ${await evaluate('document.body.innerText.slice(-1500)')}; ${JSON.stringify(exceptions)}`)
  }
  const button = async (selector, label) => evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(b => b.textContent === ${JSON.stringify(label)}).click()`)
  await send('Page.enable'); await send('Runtime.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
    const user = () => ({ id: sessionStorage.getItem('role') || 'buyer', displayName: 'QA', roles: [sessionStorage.getItem('role') === 'seller' ? 'Seller' : 'Buyer'] })
    const record = () => ({ id: 'rfq-qa', number: '3', revision: 1, kind: 'Quotation', status: sessionStorage.getItem('closed') ? 'Closed' : 'Open',
      version: sessionStorage.getItem('closed') ? '2' : '1', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      isBuyer: user().id === 'buyer', buyerName: 'QA Buyer', sellerId: 'seller-qa', sellerName: 'QA Supplier', subject: 'Coffee RFQ', message: '',
      terms: { market: 'Domestic', currency: 'VND', destination: 'Warehouse', responseDeadline: '2099-01-01T00:00:00Z' },
      items: [{ name: 'Coffee', quantity: 1, unit: 'tons', specifications: '' }], events: [], files: [], versions: [],
      hasSentQuotation: true, quotationId: 'quotation-qa', allowedActions: sessionStorage.getItem('closed') ? ['Copy'] : user().id === 'buyer' ? ['Message', 'Amend', 'Close', 'Copy'] : ['Message'] })
    const original = fetch.bind(window)
    window.fetch = async (input, init = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
      const p = url.pathname
      if (!p.startsWith('/api/')) return original(input, init)
      if (p.endsWith('/csrf')) return json({ token: 'qa' })
      if (p.endsWith('/refresh')) return json({ accessToken: 'qa', expiresAt: '2099-01-01', user: user() })
      if (p === '/api/v1/onboarding') return json([{ role: user().roles[0], completed: true, version: '1', draft: { step: 3, profile: { companyName: 'QA Buyer', country: 'VN', category: 'coffee', quantity: '1', unit: 'tons', frequency: 'monthly', verificationLevel: '0' } } }])
      if (p.endsWith('/notices')) return json([])
      if (p === '/api/v1/sales/team') return json([])
      if (p === '/api/v1/sales/documents/register') {
        const kind = url.searchParams.get('kind')
        const id = { Order: 'order-qa', Contract: 'contract-qa', Quotation: 'quotation-qa' }[kind]
        const items = id ? [{ id, kind, number: id, state: 'Cancelled', isBuyer: true, createdAt: new Date().toISOString(), currency: 'VND', total: 1000 }] : []
        return json({ items, page: 1, totalPages: 1, totalCount: items.length })
      }
      if (p === '/api/v1/sales/documents/quotation-cancelled' || p === '/api/v1/sales/documents/quotation-qa') return json({
        id: p.split('/').at(-1), organizationId: 'seller', buyerId: 'buyer', rfqId: 'rfq-qa', rootId: p.split('/').at(-1),
        kind: 'Quotation', number: 'QUO-CANCELLED', revision: 1, state: 'Cancelled', version: '1', isBuyer: user().id === 'buyer',
        buyerName: 'QA Buyer', sellerName: 'QA Seller', market: 'Domestic', currency: 'VND', destination: 'Warehouse',
        paymentTerms: 'Cash', packaging: '', notes: '', internalNotes: '', externalReference: '', issuer: '', incoterm: '', incotermPlace: '',
        validUntil: '2099-01-01T00:00:00Z', neededOn: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        documentDiscount: 0, fee: 0, feeTaxRate: 0, total: 1000, paidAmount: 0, paid: 0, approvals: [], holds: [], files: [], events: [],
        approvalMode: 'Any', allowedActions: ['Message', 'Revise'],
        lines: [{ id: 'line', name: 'Cà phê Robusta rang mộc nguyên hạt, vụ thu hoạch Tây Nguyên', unit: 'tons', quantity: 1, unitPrice: 1000, discountRate: 0, discount: 0,
          taxTreatment: 'NotDeclared', taxRate: 0, tax: 0, net: 1000, total: 1000,
          specifications: 'Đóng trong bao có lớp lót, mỗi bao 25 kg và ghi rõ mã lô sản xuất' }],
      })
      if (p === '/api/v1/rfqs') return json({ items: [record()], page: 1, totalPages: 1, totalCount: 1 })
      if (p === '/api/v1/rfqs/rfq-qa/actions') {
        const body = JSON.parse(init.body)
        sessionStorage.setItem('closePayload', JSON.stringify(body))
        if (!sessionStorage.getItem('failedOnce')) { sessionStorage.setItem('failedOnce', '1'); return json({ errorCode: 'REQUEST_CHANGED' }, 409) }
        sessionStorage.setItem('closed', '1'); return json(record())
      }
      if (p === '/api/v1/rfqs/rfq-qa') return json(record())
      return json({})
    }
  })()` })
  await send('Page.navigate', { url: origin + '/buyer/requests/rfq-qa' })
  await wait(`!!document.querySelector('.rfq-view-actions')`)
  // Use the app's default language consistently for exact button assertions.
  await evaluate(`localStorage.setItem('vygo.locale', 'vi')`)
  const pageStart = await evaluate(`performance.timeOrigin`)
  await send('Page.reload')
  await wait(`performance.timeOrigin !== ${pageStart} && !!document.querySelector('.rfq-form-dialog-content .sales-notice a')`)
  await wait(`document.body.innerText.includes('Ngừng nhận báo giá')`)
  assert.ok(await evaluate(`document.body.innerText.includes('Đã nhận báo giá')`))
  assert.equal(await evaluate(`document.querySelector('.rfq-form-dialog-content .sales-notice a').getAttribute('href')`), '/buyer/quotations/quotation-qa')
  await button('.rfq-view-actions button', 'Đóng cửa sổ')
  await wait(`!document.querySelector('.rfq-form-dialog')`)
  assert.equal(await evaluate(`sessionStorage.getItem('closePayload')`), null)
  await wait(`!!document.querySelector('.sales-register tbody a')`)
  await evaluate(`document.querySelector('.sales-register tbody a').click()`)
  await wait(`!!document.querySelector('.rfq-view-actions')`)
  await button('.rfq-view-actions button', 'Ngừng nhận báo giá')
  await wait(`!!document.querySelector('.vygo-confirm-dialog[open]')`)
  await button('.vygo-confirm-dialog button', 'Quay lại')
  assert.equal(await evaluate(`sessionStorage.getItem('closePayload')`), null)
  await button('.rfq-view-actions button', 'Ngừng nhận báo giá')
  await button('.vygo-confirm-dialog button', 'Ngừng nhận báo giá')
  await wait(`!!document.querySelector('.vygo-notice-dialog[open]')`)
  const first = await evaluate(`JSON.parse(sessionStorage.getItem('closePayload'))`)
  await button('.vygo-notice-dialog button', 'Đã hiểu')
  await button('.rfq-view-actions button', 'Ngừng nhận báo giá')
  await button('.vygo-confirm-dialog button', 'Ngừng nhận báo giá')
  await wait(`document.body.innerText.includes('Đã đóng yêu cầu')`)
  const retry = await evaluate(`JSON.parse(sessionStorage.getItem('closePayload'))`)
  assert.equal(retry.action, 'Close'); assert.equal(retry.requestKey, first.requestKey)
  assert.ok(await evaluate(`!Array.from(document.querySelectorAll('.rfq-view-actions button')).some(b => b.textContent === 'Ngừng nhận báo giá')`))
  for (const width of [1440, 375]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    assert.ok(await evaluate(`document.documentElement.scrollWidth <= innerWidth`))
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(new URL(`buyer-closed-${width}.png`, artifacts), Buffer.from(shot.data, 'base64'))
  }
  await button('.rfq-view-actions button', 'Đóng cửa sổ')
  await wait(`!document.querySelector('.rfq-form-dialog')`)
  for (const [path, id, title] of [
    ['/buyer/sales', 'order-qa', 'Đơn mua'],
    ['/buyer/contracts', 'contract-qa', 'Hợp đồng'],
    ['/buyer/quotations', 'quotation-qa', 'Báo giá nhận được'],
  ]) {
    await evaluate(`document.querySelector('.ss-section-tabs a[href="${path}"]').click()`)
    await wait(`!!document.querySelector('.marketplace-sales-list a[href="${path}/${id}"]')`)
    assert.equal(await evaluate(`document.querySelector('.ss-section-tabs a[aria-current="page"]').getAttribute('href')`), path)
    assert.equal(await evaluate(`document.querySelector('.sales-heading h1').textContent`), title)
    assert.equal(await evaluate(`document.querySelector('.sales-navigation')`), null)
    assert.ok(await evaluate(`document.documentElement.scrollWidth <= innerWidth`))
  }
  await send('Page.navigate', { url: origin + '/buyer/sales/quotation-qa?tab=lines' })
  await wait(`location.pathname === '/buyer/quotations/quotation-qa' && !!document.querySelector('.quotation-document')`)
  assert.equal(await evaluate(`location.search`), '?tab=lines')
  assert.ok(await evaluate(`(() => {
    const header = document.querySelector('.quotation-header')
    return header.scrollWidth === header.clientWidth
  })()`), 'Mobile quotation header fits without horizontal scrolling')
  assert.ok(await evaluate(`(() => {
    const values = Array.from(document.querySelectorAll('.sales-line-read-value'))
    return values.length === 2 && values.every(value => {
      const text = document.createRange()
      text.selectNodeContents(value)
      return text.getClientRects().length > 1 && value.scrollWidth === value.clientWidth
    })
  })()`), 'Long item names and specifications wrap inside mobile quotation cards')
  await evaluate(`document.querySelector('.quotation-form-dialog .rfq-form-dialog-actions button').click()`)
  await wait(`location.pathname === '/buyer/quotations' && !!document.querySelector('.marketplace-sales-list')`)
  await evaluate(`sessionStorage.setItem('role', 'seller'); sessionStorage.removeItem('closed')`)
  await send('Page.navigate', { url: origin + '/seller/requests/rfq-qa' })
  await wait(`!!document.querySelector('.rfq-view-actions')`)
  assert.ok(await evaluate(`document.body.innerText.includes('Đã gửi báo giá')`))
  assert.ok(await evaluate(`!Array.from(document.querySelectorAll('.rfq-view-actions button')).some(b => b.textContent === 'Ngừng nhận báo giá' || b.textContent === 'Lập báo giá')`))
  await send('Page.navigate', { url: origin + '/seller/sales/quotation-cancelled' })
  await wait(`!!document.querySelector('.quotation-document')`)
  assert.ok(await evaluate(`document.body.innerText.includes('Đã hủy')`))
  assert.equal(await evaluate(`document.querySelectorAll('.quotation-document .sales-toolbar button').length`), 0, 'Cancelled document hides actions even if an older API returns them')
  assert.equal(await evaluate(`document.querySelectorAll('.quotation-document input:enabled, .quotation-document select:enabled, .quotation-document textarea:enabled').length`), 0)
  assert.equal(exceptions.length, 0, JSON.stringify(exceptions))
  console.log('PASS RFQ progress, separate buyer registers, quotation deep links and return navigation, cancelled quotation, zero JS exceptions')
  await send('Browser.close')
} finally { socket?.close(); if (chrome.exitCode === null) chrome.kill() }
