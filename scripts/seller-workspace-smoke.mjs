import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const root = new URL('../', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')
await mkdir(new URL('../.local/', import.meta.url), { recursive: true })
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19457', `--user-data-dir=${root}/.local/chrome-seller-studio`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let target
  for (let i = 0; i < 70; i++) {
    try { target = (await fetch('http://127.0.0.1:19457/json').then(r => r.json())).find(p => p.type === 'page'); if (target) break } catch {}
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
  // All API requests are intercepted in this isolated browser: no production data is read or written.
  function mockApi() {
    const realFetch = window.fetch.bind(window)
    const profile = { id: 'demo-supplier', displayName: 'Nong San Viet', sellerType: 'Company', province: 'An Giang', descriptionVi: 'Nguon cung nong san va gao chat luong tu Viet Nam.', descriptionEn: '', monthlyCapacityTons: 25, trustLevel: 1, categories: [{ code: 'rice', nameVi: 'Gạo', nameEn: 'Rice' }], markets: [{ code: 'VN', nameVi: 'Việt Nam', nameEn: 'Vietnam' }], createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z' }
    const rfq = { id: 'demo-rfq', sellerId: profile.id, buyerName: 'Demo buyer', sellerName: profile.displayName, subject: 'Yêu cầu nguồn cung gạo', message: 'Cần trao đổi nguồn cung gạo.', items: [], status: 'Submitted', version: '1', createdAt: profile.createdAt, updatedAt: profile.updatedAt, isBuyer: false, events: [] }
    const user = { id: 'studio-smoke', displayName: 'Demo seller', companyName: profile.displayName, email: 'seller@example.test', roles: ['Seller'] }
    window.fetch = async (input, options) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
      const path = url.pathname
      if (!path.startsWith('/api/')) return realFetch(input, options)
      let data = {}, status = 200
      if (path.endsWith('/auth/csrf')) data = { token: 'mock' }
      else if (path.endsWith('/auth/refresh')) data = { accessToken: 'mock', expiresAt: '2099-01-01', user }
      else if (path === '/api/v1/onboarding') data = [{ role: 'Seller', completed: true, version: '1', draft: { completed: true } }]
      else if (path === '/api/v1/seller/profile') {
        if (sessionStorage.getItem('profileMissing')) { status = 404; data = { errorCode: 'NOT_FOUND' } }
        else data = { profile, status: 'Published', version: '1' }
      }
      else if (path === '/api/v1/seller/products') data = { items: [], totalCount: 0, page: 1, totalPages: 0, sellerStatus: 'Published' }
      else if (path === '/api/v1/rfqs/demo-rfq') data = rfq
      else if (path === '/api/v1/rfqs') {
        if (sessionStorage.getItem('rfqFail')) { status = 500; data = { errorCode: 'ERROR' } }
        else data = { items: [rfq], totalCount: 1, page: 1, totalPages: 1 }
      }
      else if (path === '/api/v1/suppliers/filters') data = { categories: profile.categories, markets: profile.markets, provinces: [], sellerTypes: [], trustLevels: [] }
      else if (path === '/api/v1/onboarding/verification') data = []
      else if (path === '/api/v1/membership') data = { plan: 'Free', demo: false, validUntil: null }
      else if (path !== '/api/v1/workspaces/seller') { status = 404; data = { errorCode: 'UNEXPECTED_MOCK_ROUTE' } }
      return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
    }
  }
  await send('Runtime.enable'); await send('Page.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${mockApi.toString()})()` })
  async function navigate(path) {
    await send('Page.navigate', { url: 'http://127.0.0.1:15183' + path })
    await wait("!!document.querySelector('.seller-studio')")
  }
  async function capture(width, name) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 960, deviceScaleFactor: 1, mobile: width < 600 })
    await new Promise(r => setTimeout(r, 150))
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `${name} horizontal overflow`)
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
    await writeFile(new URL(`../.local/${name}.png`, import.meta.url), Buffer.from(shot.data, 'base64'))
  }
  await navigate('/seller')
  await wait("document.querySelectorAll('.ss-metric strong')[1]?.textContent === '1'")
  assert.equal(await evaluate("document.querySelectorAll('.ss-tabs a').length"), 6)
  assert.equal(await evaluate("document.querySelectorAll('.verification-workspace,.trade-member').length"), 0)
  await capture(1440, 'seller-studio-desktop')
  await capture(390, 'seller-studio-mobile')
  for (const path of ['/seller/products', '/seller/profile', '/seller/verification', '/seller/requests', '/seller/account']) {
    await evaluate(`document.querySelector('.ss-tabs a[href="${path}"]').click()`)
    await wait(`location.pathname === '${path}' && !!document.querySelector('.ss-tabs a[aria-current="page"][href="${path}"]')`)
    await new Promise(r => setTimeout(r, 250))
    await capture(390, 'seller-studio-' + path.split('/').pop())
  }
  await navigate('/seller/requests/demo-rfq')
  await wait("!!document.querySelector('.trade-card h1')")
  assert.equal(await evaluate("document.querySelector('.ss-tabs a[aria-current=page]').getAttribute('href')"), '/seller/requests')
  assert.equal(await evaluate("document.querySelector('.trade-page > a').getAttribute('href')"), '/seller/requests')
  await evaluate("sessionStorage.setItem('rfqFail','1')")
  await navigate('/seller')
  await wait("!!document.querySelector('.ss-load-error')")
  assert.equal(await evaluate("document.querySelectorAll('.ss-metric strong')[1].textContent"), '—')
  await evaluate("sessionStorage.removeItem('rfqFail');document.querySelector('.ss-load-error button').click()")
  await wait("document.querySelectorAll('.ss-metric strong')[1]?.textContent === '1'")
  await evaluate("sessionStorage.setItem('profileMissing','1')")
  await navigate('/seller')
  await wait("document.querySelectorAll('.ss-metric strong')[2]?.textContent === 'Chưa mở'")
  assert.equal(await evaluate("document.querySelector('.ss-next > a').getAttribute('href')"), '/seller/profile')
  await evaluate("sessionStorage.removeItem('profileMissing');localStorage.setItem('vygo.locale','en')")
  await navigate('/seller')
  await wait("document.querySelector('.ss-tabs a[aria-current=page]')?.textContent.includes('Overview')")
  assert.equal(errors.length, 0, JSON.stringify(errors))
  console.log('PASS: six routes, desktop/mobile overflow, RFQ detail and reload, partial failure/retry, missing profile, English, zero browser exceptions. API fixtures only.')
} finally { socket?.close(); chrome.kill() }
