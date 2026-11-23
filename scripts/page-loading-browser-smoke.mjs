import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'

// All API calls are mocked before React starts. No account or database changes.
const root = fileURLToPath(new URL('../', import.meta.url))
const origin = process.env.VYGO_LOADING_QA_ORIGIN || 'http://localhost:5174'
await mkdir(new URL('../.local/', import.meta.url), { recursive: true })
const chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19474',
  `--user-data-dir=${root}/.local/chrome-page-loading`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let target
  for (let i = 0; i < 80; i++) {
    try { target = (await fetch('http://127.0.0.1:19474/json').then(r => r.json())).find(p => p.type === 'page'); if (target) break } catch {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(target, 'Chrome started')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0
  const pending = new Map(), errors = []
  socket.addEventListener('message', ({ data }) => {
    const result = JSON.parse(data)
    if (result.method === 'Runtime.exceptionThrown') errors.push(result.params.exceptionDetails)
    const entry = pending.get(result.id)
    if (!entry) return
    pending.delete(result.id); clearTimeout(entry.timer)
    result.error ? entry.reject(Error(JSON.stringify(result.error))) : entry.resolve(result.result)
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(`Timeout ${method}`)) }, 20000)
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }))
  })
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  async function wait(expression) {
    for (let i = 0; i < 150; i++) {
      if (await evaluate(`Boolean(${expression})`)) return
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw Error(`Timed out: ${expression}; ${await evaluate('document.body.innerText.slice(0, 800)')}`)
  }
  function mockApi() {
    localStorage.setItem('vygo.locale', 'en')
    performance.setResourceTimingBufferSize(3000)
    const realFetch = window.fetch.bind(window)
    window.qa = { filters: 0, products: 0, mode: 'public' }
    window.fetch = async (input, options = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
      if (!url.pathname.startsWith('/api/')) return realFetch(input, options)
      const json = (body, status = 200) => Response.json(body, { status })
      if (url.pathname.endsWith('/auth/csrf')) return json({ token: 'mock' })
      if (url.pathname.endsWith('/auth/refresh')) {
        return window.qa.mode === 'admin'
          ? json({ accessToken: 'mock', user: { id: 'qa-admin', email: 'admin@example.test', displayName: 'Admin', roles: ['Admin'] } })
          : json({}, 401)
      }
      if (url.pathname === '/api/v1/suppliers/filters') {
        window.qa.filters++
        await new Promise(resolve => { window.qa.releaseFilters = resolve })
        return window.qa.failFilters ? json({}, 500) : json({ categories: [{ code: 'rice', nameVi: 'Rice', nameEn: 'Rice', count: 1 }], markets: [], provinces: [], sellerTypes: [], trustLevels: [] })
      }
      if (url.pathname === '/api/v1/products') {
        window.qa.products++
        const page = Number(url.searchParams.get('page') || 1)
        return json({ items: [{ id: 'product', nameVi: 'Rice', nameEn: 'Rice', category: { code: 'rice', nameVi: 'Rice', nameEn: 'Rice' }, unit: 'kg', referencePrice: null, minQuantity: 1, seller: { id: 'seller', displayName: 'Seller', province: 'An Giang', trustLevel: 1 } }], totalCount: 24, page, pageSize: 12, totalPages: 2 })
      }
      if (url.pathname === '/api/v1/admin/marketplace/revenue') {
        await new Promise(resolve => { window.qa.releaseRevenue = resolve })
        return window.qa.failRevenue ? json({}, 500) : json({ currencies: [], receipts: [] })
      }
      if (url.pathname === '/api/v1/admin/marketplace/orders') return json({ items: [], totalCount: 0, totalPages: 0 })
      if (url.pathname === '/api/v1/onboarding/admin/verification') return json([{ id: 'case', status: 'Submitted' }])
      if (url.pathname.endsWith('/commission-payments/pending')) return json({ pendingCount: 3, payments: [] })
      if (url.pathname === '/api/v1/onboarding' || url.pathname.endsWith('/notices')) return json([])
      if (url.pathname === '/api/v1/workspaces/admin') return json({ role: 'Admin' })
      return json({}, 404)
    }
  }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${mockApi.toString()})()` })
  await send('Page.navigate', { url: `${origin}/products` })
  await wait("document.querySelector('.catalog-card') && window.qa.releaseFilters")
  assert.equal(await evaluate("document.querySelector('.catalog-card h2').textContent"), 'Rice', 'Products render while filters remain pending')
  await wait("!document.getElementById('vygo-startup') && !document.getElementById('root').inert")
  assert.equal(await evaluate("performance.getEntriesByType('resource').some(r => /SalesPage|AdminWorkspace|SellerOnboardingPage/.test(r.name))"), false, 'Unvisited pages are not loaded')
  const filterCount = await evaluate('window.qa.filters')
  const productCount = await evaluate('window.qa.products')
  await evaluate("document.querySelector('.supplier-pagination button:last-child').click()")
  await wait(`window.qa.products > ${productCount} && document.querySelector('.catalog-card') && location.search.includes('page=2')`)
  assert.equal(await evaluate('window.qa.filters'), filterCount, 'Pagination does not reload filter metadata')
  await evaluate('window.qa.releaseFilters()')
  await wait("document.querySelector('input[name=category][value=rice]')")

  // Reload with a filter failure; the available product list must stay usable.
  await send('Page.navigate', { url: `${origin}/products` })
  await wait("window.qa.releaseFilters && document.querySelector('.catalog-card')")
  await evaluate('window.qa.failFilters = true; window.qa.releaseFilters()')
  await wait("document.querySelector('.catalog-filters [role=alert]')")
  assert.ok(await evaluate("document.querySelector('.catalog-card') !== null"), 'Filter failure does not hide products')
  await evaluate("window.qa.failFilters = false; document.querySelector('.catalog-filters [role=alert] button').click()")
  await wait(`window.qa.filters > ${filterCount}`)
  await evaluate('window.qa.releaseFilters()')
  await wait("document.querySelector('input[name=category][value=rice]') && !document.querySelector('.catalog-filters [role=alert]')")

  // Start a fresh document with a mocked administrator session.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "window.qa.mode = 'admin'" })
  await send('Page.navigate', { url: `${origin}/admin` })
  await wait("document.querySelectorAll('.ad-stat > strong')[4]?.textContent === '3' && window.qa.releaseRevenue")
  assert.equal(await evaluate("document.querySelectorAll('.ad-stat > strong')[3].textContent"), '1', 'Review count is visible while revenue is pending')
  assert.equal(await evaluate("document.querySelector('.ad-refresh').disabled"), true, 'Refresh stays disabled until all requests finish')
  await evaluate('window.qa.failRevenue = true; window.qa.releaseRevenue()')
  await wait("document.body.innerText.includes('Some data could not be loaded') && !document.querySelector('.ad-refresh').disabled")
  assert.equal(await evaluate("document.querySelectorAll('.ad-stat > strong')[4].textContent"), '3', 'Failed revenue does not erase another successful result')
  assert.equal(errors.length, 0, JSON.stringify(errors))
  console.log('PASS: lazy routes, startup dismissal, products before slow filters, pagination without filter reload, filter failure/retry, dashboard before slow revenue, partial failure. Mock APIs only.')
} finally { socket?.close(); chrome.kill() }
