import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const root = new URL('../', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')
await mkdir(new URL('../.local/', import.meta.url), { recursive: true })
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19459', `--user-data-dir=${root}/.local/chrome-admin-dashboard`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let target
  for (let i = 0; i < 70; i++) {
    try { target = (await fetch('http://127.0.0.1:19459/json').then(r => r.json())).find(p => p.type === 'page'); if (target) break } catch {}
    await new Promise(r => setTimeout(r, 100))
  }
  assert.ok(target, 'Chrome started')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise(r => socket.addEventListener('open', r, { once: true }))
  let sequence = 0
  const pending = new Map(), errors = []
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params)
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id); clearTimeout(entry.timer)
    message.error ? entry.reject(Error(JSON.stringify(message.error))) : entry.resolve(message.result)
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => reject(Error(method)), 15000)
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }))
  })
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  async function wait(expression) {
    for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await new Promise(r => setTimeout(r, 100)) }
    throw Error(`Failed ${expression}: ${await evaluate('document.body.innerText.slice(-1000)')}`)
  }

  function mockApi() {
    if (!sessionStorage.getItem('localeInitialized')) { localStorage.setItem('vygo.locale', 'vi'); sessionStorage.setItem('localeInitialized', '1') }
    const realFetch = window.fetch.bind(window)
    const user = { id: 'dashboard-smoke', displayName: 'Admin', email: 'admin@example.test', roles: ['Admin'] }
    window.fetch = async (input, options) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
      if (!url.pathname.startsWith('/api/')) return realFetch(input, options)
      let data = {}, status = 200
      if (url.pathname.endsWith('/auth/csrf')) data = { token: 'mock' }
      else if (url.pathname.endsWith('/auth/refresh')) data = { accessToken: 'mock', expiresAt: '2099-01-01', user }
      else if (url.pathname === '/api/v1/onboarding' || url.pathname === '/api/v1/marketplace/operations/notices') data = []
      else if (url.pathname === '/api/v1/onboarding/admin/verification') data = sessionStorage.getItem('empty') ? [] : [{ id: 'review', status: 'Submitted' }]
      else if (url.pathname === '/api/v1/marketplace/commission-payments/pending') {
        if (sessionStorage.getItem('queueFail')) { status = 500; data = {} }
        else data = sessionStorage.getItem('empty') ? { pendingCount: 0, payments: [] } : { pendingCount: 105, payments: [{ id: 'proof', orderId: 'order-proof', orderNumber: 'ORD-PROOF', sellerName: 'Seller awaiting commission', amount: 500000, currency: 'VND' }] }
      }
      else if (url.pathname === '/api/v1/admin/marketplace/revenue') {
        if (sessionStorage.getItem('cashFail')) { status = 500; data = {} }
        else if (sessionStorage.getItem('empty')) data = { currencies: [], receipts: [] }
        else {
          const now = new Date().toISOString(), old = new Date(); old.setDate(old.getDate() - 10)
          data = { currencies: [
            { currency: 'VND', received: 3500000, charged: 4500000, outstanding: 1200000, sellerCredit: 200000, pendingConfirmation: 500000 },
            { currency: 'USD', received: 125, charged: 150, outstanding: 25, sellerCredit: 0, pendingConfirmation: 10 },
          ], receipts: [{ currency: 'VND', amount: 1000000, createdAt: now }, { currency: 'VND', amount: 500000, createdAt: now }, { currency: 'VND', amount: 2000000, createdAt: old.toISOString() }, { currency: 'USD', amount: 125, createdAt: now }] }
        }
      }
      else if (url.pathname === '/api/v1/admin/marketplace/orders') {
        if (sessionStorage.getItem('fail')) { status = 500; data = {} }
        else {
          const now = new Date().toISOString()
          const orders = Array.from({ length: 27 }, (_, i) => ({ id: String(i), number: `DH-${i + 1}`, buyerName: 'Công ty thu mua Việt Nam', sellerId: `supplier-${i % 3}`, sellerName: ['Nông sản xanh', 'Hợp tác xã An Giang', 'Nông sản Việt'][i % 3], currency: i === 0 ? 'USD' : 'VND', orderAmount: i === 0 ? 100 : (i + 1) * 1000000, state: i % 4 === 3 ? 'Closed' : 'Accepted', onHold: i % 4 === 2, createdAt: i === 26 ? '2020-01-01T00:00:00Z' : now, completedAt: i % 4 === 0 ? now : null, workflowStatus: i === 0 ? 'AwaitingCommissionPayment' : i % 4 === 3 ? 'AwaitingCompletion' : undefined, shipmentCancellationNeedsSupport: i === 1 }))
          const filter = url.searchParams.get('state')
          const items = orders.filter(order => {
            if (filter === 'InProgress') return !order.completedAt && !order.onHold
            if (filter === 'ShipmentCancellationNeedsSupport') return order.shipmentCancellationNeedsSupport
            if (filter === 'AwaitingCommissionPayment') return order.workflowStatus === filter
            return true
          })
          const page = Number(url.searchParams.get('page') || 1)
          data = sessionStorage.getItem('empty') ? { items: [], totalPages: 0, totalCount: 0 } : { items: items.slice((page - 1) * 25, page * 25), totalPages: Math.ceil(items.length / 25), totalCount: items.length }
        }
      }
      return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
    }
  }
  await send('Runtime.enable'); await send('Page.enable')
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${mockApi.toString()})()` })
  async function navigate() { await send('Page.navigate', { url: 'http://127.0.0.1:15183/admin' }); await wait("!!document.querySelector('.ad-dashboard')") }
  async function capture(width, name) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1100, deviceScaleFactor: 1, mobile: width < 600 })
    await new Promise(r => setTimeout(r, 200))
    await evaluate("Promise.all(document.querySelector('.ad-dashboard').getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {})))")
    await evaluate("document.activeElement.blur(); window.scrollTo(0, 0)")
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `${name} horizontal overflow`)
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
    await writeFile(new URL(`../.local/${name}.png`, import.meta.url), Buffer.from(shot.data, 'base64'))
    if (name === 'admin-dashboard-desktop') {
      const clip = await evaluate("(() => { const r = document.querySelector('.ad-summary').getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height, scale: 1 } })()")
      const summaryShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip })
      await writeFile(new URL('../.local/admin-dashboard-summary.png', import.meta.url), Buffer.from(summaryShot.data, 'base64'))
    }
  }
  await navigate()
  await wait("document.querySelector('.ad-stat > strong')?.textContent === '27'")
  assert.equal(await evaluate("document.querySelectorAll('.ad-stat').length"), 4)
  assert.equal(await evaluate("document.querySelectorAll('.ad-priorities a[href*=\"AwaitingCommissionConfirmation\"]').length"), 0)
  assert.equal(await evaluate("document.querySelectorAll('.commission-payment-queue').length"), 0)
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.ad-stat > strong'), el => el.textContent)"), ['27', '13', '1', '1'])
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.ad-page-nav a'), el => el.textContent)"), ['Tổng quan', 'Dòng tiền', 'Đơn hàng gần đây', 'Phân tích giao dịch'])
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.ad-priorities strong'), el => el.textContent)"), ['1', '7', '1'])
  await evaluate("document.querySelector('.ad-stat[href*=\"AwaitingCommissionPayment\"]').click()")
  await wait("document.querySelector('.marketplace-orders-grid tbody .order-status-badge')?.textContent === 'Đã hoàn thành giao dịch'")
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.marketplace-orders-grid select option'), el => el.value)"), ['', 'PendingConfirmation', 'InProgress', 'OnHold', 'TransactionCompleted', 'Cancelled', 'Declined'])
  assert.ok(await evaluate('!!document.querySelector(\'button[aria-label="Bỏ lọc: Chờ thanh toán hoa hồng"]\')'))
  await evaluate("{ const select = document.querySelector('.marketplace-orders-grid select'); select.value = 'InProgress'; select.dispatchEvent(new Event('change', { bubbles: true })) }")
  await wait("new URLSearchParams(location.search).get('state') === 'InProgress' && document.querySelectorAll('.marketplace-orders-grid tbody .order-status-badge').length === 13")
  assert.ok(await evaluate("Array.from(document.querySelectorAll('.marketplace-orders-grid .marketplace-order-status small'), el => el.textContent).includes('Chờ hai bên xác nhận hoàn thành giao dịch')"))
  await evaluate("document.querySelector('.marketplace-orders-page .sales-toolbar button[aria-pressed]').click()")
  await wait("document.querySelector('.marketplace-orders-grid .marketplace-order-status small')?.textContent === 'Chờ VYGO hỗ trợ hủy' && document.querySelectorAll('.marketplace-orders-grid tbody .order-status-badge').length === 1")
  await evaluate("document.querySelector('.marketplace-orders-page .sales-toolbar button[aria-pressed]').click()")
  await wait("!new URLSearchParams(location.search).has('state') && document.querySelectorAll('.marketplace-orders-grid tbody .order-status-badge').length === 25")
  assert.equal(errors.length, 0, JSON.stringify(errors))
  console.log('PASS: order lifecycle filter, progress details, cancellation queue and existing commission link.')
  await navigate()
  await wait("document.querySelector('.ad-stat > strong')?.textContent === '27'")
  await evaluate("document.querySelector('.ad-page-nav a[href=\"#ad-cash-title\"]').click()")
  await wait("document.querySelector('.ad-page-nav a[aria-current=\"location\"]')?.getAttribute('href') === '#ad-cash-title'")
  await evaluate("window.scrollTo(0, 0)")
  assert.equal(await evaluate("document.querySelector('.ad-chart-summary > strong').textContent"), '26 đơn mới')
  assert.equal(await evaluate("document.querySelectorAll('.ad-recent tbody tr').length"), 5)
  assert.ok(await evaluate("document.querySelector('.ad-cash-total > strong').textContent.includes('3.500.000')"), 'All-time receipts')
  assert.ok(await evaluate("document.querySelector('.ad-cash-period > strong').textContent.includes('1.500.000')"), '7-day actual receipts exclude older receipts')
  assert.equal(await evaluate("document.querySelectorAll('.ad-cash-column').length"), 7)
  assert.equal(await evaluate("document.querySelectorAll('.ad-cash-line').length"), 0)
  assert.ok(await evaluate("document.querySelector('.ad-cash-column:last-child') !== null"))
  assert.equal(await evaluate("document.querySelector('.ad-collection-gauge > strong').textContent"), '73%', 'Collection gauge excludes surplus receipts from collected charged fees')
  assert.ok(await evaluate("document.querySelector('.ad-collection-health p').textContent.includes('1.200.000')"), 'Outstanding fees are called out')
  assert.ok(await evaluate("document.querySelector('.ad-distribution .ad-chart-insight').textContent.includes('7')"), 'On-hold orders have an actionable insight')
  assert.equal(await evaluate("document.querySelector('.ad-donut > div > strong').textContent"), '26%')
  await evaluate("{ const select = document.querySelector('.ad-platform-revenue select:last-child'); select.value = '30'; select.dispatchEvent(new Event('change', { bubbles: true })) }")
  await wait("document.querySelectorAll('.ad-cash-day').length === 30")
  assert.ok(await evaluate("document.querySelector('.ad-cash-period > strong').textContent.includes('3.500.000')"))
  await evaluate("{ const select = document.querySelector('.ad-platform-revenue select'); select.value = 'USD'; select.dispatchEvent(new Event('change', { bubbles: true })) }")
  await wait("document.querySelector('.ad-cash-total > strong').textContent.includes('125')")
  assert.ok(await evaluate("document.querySelector('.ad-cash-period > strong').textContent.includes('125')"))
  await evaluate("{ const select = document.querySelector('.ad-platform-revenue select'); select.value = 'VND'; select.dispatchEvent(new Event('change', { bubbles: true })) }")
  await evaluate("{ const select = document.querySelector('.ad-platform-revenue select:last-child'); select.value = '7'; select.dispatchEvent(new Event('change', { bubbles: true })) }")
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.ad-bar-pair > span')).animationName"), 'ad-bar-grow')
  await evaluate("document.querySelector('.ad-day:last-child').focus()")
  await wait("getComputedStyle(document.querySelector('.ad-day:last-child .ad-chart-tooltip')).visibility === 'visible'")
  assert.ok(await evaluate("document.querySelector('.ad-day:last-child .ad-chart-tooltip').textContent.includes('26')"))
  await evaluate("document.activeElement.blur(); document.querySelector('.ad-donut').scrollIntoView({ block: 'center' })")
  await wait("(() => { const r = document.querySelector('.ad-donut').getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - innerHeight / 2) < 2 })()")
  await evaluate("Promise.all(document.querySelector('.ad-donut-ring').getAnimations({ subtree: true }).map(animation => animation.finished))")
  const ring = await evaluate("(() => { const r = document.querySelector('.ad-donut').getBoundingClientRect(); return { x: r.x + 139, y: r.y + 33 } })()")
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...ring })
  await wait("!!document.querySelector('.ad-donut-tooltip')")
  assert.ok(await evaluate("document.querySelector('.ad-donut-tooltip').textContent.includes('26%')"))
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
  await wait("!document.querySelector('.ad-donut-tooltip')")
  await evaluate("document.querySelector('.ad-status-list li').focus()")
  assert.equal(await evaluate("document.querySelector('.ad-donut > div > strong').textContent"), '7')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape' })
  await wait("!document.querySelector('.ad-donut-tooltip')")
  await evaluate("document.activeElement.blur(); window.scrollTo(0, 0)")
  assert.ok(await evaluate("document.querySelector('.ad-revenue-summary strong').textContent.includes('350.000.000')"), 'VND total excludes USD and out-of-range orders')
  assert.equal(await evaluate("document.querySelectorAll('.ad-seller-ranking li').length"), 3)
  assert.equal(await evaluate("document.querySelector('.ad-seller-track > span').style.width"), '36%', 'Supplier bars show share of the entire period, not relative to leader')
  assert.ok(await evaluate("document.querySelector('.ad-revenue .ad-chart-insight').textContent.includes('350.000.000')"), 'Peak value is explained')
  await evaluate("document.querySelector('.ad-value-day:last-child').focus()")
  await wait("getComputedStyle(document.querySelector('.ad-value-day:last-child .ad-chart-tooltip')).visibility === 'visible'")
  assert.ok(await evaluate("document.querySelector('.ad-value-day:last-child .ad-chart-tooltip').textContent.includes('350.000.000')"))
  await evaluate("{ document.activeElement.blur(); const select = document.querySelector('.ad-revenue .ad-financial-filters select'); select.value = 'USD'; select.dispatchEvent(new Event('change', { bubbles: true })) }")
  await wait("document.querySelector('.ad-revenue-summary strong').textContent.includes('100')")
  assert.equal(await evaluate("document.querySelectorAll('.ad-seller-ranking li').length"), 1)
  await evaluate("{ const select = document.querySelector('.ad-revenue .ad-financial-filters select'); select.value = 'VND'; select.dispatchEvent(new Event('change', { bubbles: true })); window.scrollTo(0,0) }")
  await capture(1440, 'admin-dashboard-desktop')
  await capture(390, 'admin-dashboard-mobile')
  assert.ok(await evaluate("(() => { const el = document.querySelector('.ad-recent .ad-table-scroll'); return el.scrollWidth <= el.clientWidth })()"), 'Mobile orders display all columns without horizontal scrolling')
  await evaluate("document.querySelector('.ad-cash-day:last-child').focus()")
  await wait("getComputedStyle(document.querySelector('.ad-cash-day:last-child .ad-chart-tooltip')).visibility === 'visible'")
  assert.ok(await evaluate("document.querySelector('.ad-cash-day:last-child .ad-chart-tooltip').textContent.includes('1.500.000')"))
  assert.ok(await evaluate("(() => { const r = document.querySelector('.ad-cash-day:last-child .ad-chart-tooltip').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth })()"), 'Actual receipts tooltip fits mobile')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape' })
  await evaluate("const select = document.querySelector('.ad-activity select'); select.value = '30'; select.dispatchEvent(new Event('change', { bubbles: true }))")
  await wait("document.querySelectorAll('.ad-day').length === 30")
  await evaluate("document.querySelector('.ad-day:last-child').focus()")
  assert.ok(await evaluate("(() => { const r = document.querySelector('.ad-day:last-child .ad-chart-tooltip').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth })()"), 'Mobile tooltip stays within screen')
  await evaluate("document.activeElement.blur()")
  await evaluate("{ const select = document.querySelector('.ad-revenue .ad-financial-filters select:last-child'); select.value = '30'; select.dispatchEvent(new Event('change', { bubbles: true })) }")
  await wait("document.querySelectorAll('.ad-value-day').length === 30")
  await evaluate("document.querySelector('.ad-value-day:last-child').focus()")
  await wait("getComputedStyle(document.querySelector('.ad-value-day:last-child .ad-chart-tooltip')).visibility === 'visible'")
  assert.ok(await evaluate("(() => { const r = document.querySelector('.ad-value-day:last-child .ad-chart-tooltip').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth })()"), 'Revenue tooltip stays within mobile screen')
  await evaluate("document.activeElement.blur(); document.querySelector('.ad-seller-ranking li').focus()")
  await wait("getComputedStyle(document.querySelector('.ad-seller-tooltip')).visibility === 'visible'")
  await evaluate("document.activeElement.blur()")
  await capture(390, 'admin-dashboard-mobile-30-days')
  await evaluate("sessionStorage.setItem('cashFail', '1'); document.querySelector('.ad-refresh').click()")
  await wait("!!document.querySelector('.ad-error') && !document.querySelector('.ad-refresh').disabled")
  assert.equal(await evaluate("document.querySelector('.ad-cash-total > strong').textContent"), '—')
  assert.equal(await evaluate("document.querySelector('.ad-stat > strong').textContent"), '27')
  await evaluate("sessionStorage.removeItem('cashFail'); document.querySelector('.ad-refresh').click()")
  await wait("document.querySelector('.ad-cash-total > strong').textContent.includes('3.500.000')")
  await evaluate("sessionStorage.setItem('queueFail','1');document.querySelector('.ad-refresh').click()")
  await wait("!document.querySelector('.ad-refresh').disabled")
  assert.equal(await evaluate("document.querySelectorAll('.ad-stat').length"), 4)
  assert.equal(await evaluate("document.querySelectorAll('.toast-notice--error').length"), 0)
  await evaluate("sessionStorage.removeItem('queueFail')")
  await evaluate("sessionStorage.setItem('empty','1');document.querySelector('.ad-refresh').click()")
  await wait("document.querySelector('.ad-stat > strong')?.textContent === '0'")
  assert.ok(await evaluate("document.querySelector('.ad-chart-empty').textContent.includes('Chưa có')"))
  await evaluate("sessionStorage.setItem('fail','1');document.querySelector('.ad-refresh').click()")
  await wait("!!document.querySelector('.ad-error')")
  assert.equal(await evaluate("document.querySelector('.ad-stat > strong').textContent"), '—')
  assert.equal(await evaluate("document.querySelectorAll('.ad-stat > strong')[3].textContent"), '0')
  await evaluate("sessionStorage.removeItem('empty');sessionStorage.removeItem('fail');document.querySelector('.ad-error button').click()")
  await wait("document.querySelector('.ad-stat > strong')?.textContent === '27'")
  await evaluate("localStorage.setItem('vygo.locale','en')")
  await navigate()
  await wait("document.querySelector('.ad-heading h1')?.textContent === 'Activity overview'")
  await wait("document.querySelector('.ad-stat > strong')?.textContent === '27'")
  assert.equal(errors.length, 0, JSON.stringify(errors))
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.ad-bar-pair > span')).animationName"), 'none')
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.ad-value-stem')).animationName"), 'none')
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.ad-cash-column')).animationName"), 'none')
  console.log('PASS: actual receipts all-time/7/30 days, currency separation, receipt API failure/retry, mobile receipt tooltip, transaction values, supplier ranking, chart animations, desktop/mobile, empty states, English. Mock API only.')
} finally { socket?.close(); chrome.kill() }
