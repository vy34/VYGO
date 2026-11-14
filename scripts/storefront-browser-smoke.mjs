// Isolated browser fixtures: no application database is read or written.
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../', import.meta.url))
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0]; const asset = path.startsWith('/assets/') || path.startsWith('/fonts/') || path.startsWith('/images/')
  if (path.startsWith('/api/v1/products/rice/assets/')) {
    res.setHeader('Content-Type', 'image/png'); res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAFElEQVR4nGMUybNhwAaYsIrSSQIAccoAytwzRwEAAAAASUVORK5CYII=', 'base64')); return
  }
  try {
    const bytes = await readFile(new URL(`../VYGO_FE/dist${asset ? path : '/index.html'}`, import.meta.url))
    res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.ttf') ? 'font/ttf' : path.endsWith('.webp') ? 'image/webp' : 'text/html'); res.end(bytes)
  } catch { res.writeHead(404); res.end() }
})
await new Promise(resolve => server.listen(15196, '127.0.0.1', resolve))
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19476', `--user-data-dir=${root}/.local/chrome-storefront`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let target
  for (let i = 0; i < 80; i++) { try { target = (await fetch('http://127.0.0.1:19476/json').then(r => r.json())).find(p => p.type === 'page'); if (target) break } catch {} await new Promise(r => setTimeout(r, 100)) }
  assert.ok(target, 'Chrome started'); socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0; const pending = new Map(); const errors = []
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params)
    const entry = pending.get(message.id); if (!entry) return
    pending.delete(message.id); clearTimeout(entry.timer)
    message.error ? entry.reject(Error(JSON.stringify(message.error))) : entry.resolve(message.result)
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; const timer = setTimeout(() => { pending.delete(id); reject(Error(method)) }, 15000)
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }))
  })
  async function evaluate(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); assert.ok(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value }
  async function wait(expression) { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await new Promise(r => setTimeout(r, 100)) } throw Error(`Failed ${expression}: ${await evaluate('document.body.innerText.slice(-1800)')}`) }
  function fixtures() {
    const realFetch = window.fetch.bind(window)
    const profile = { id: 'demo-supplier', displayName: 'Nong San Viet', sellerType: 'Company', province: 'An Giang', descriptionVi: 'Nguon cung nong san va gao chat luong tu Viet Nam.', descriptionEn: '', monthlyCapacityTons: 25, trustLevel: 1, categories: [{ code: 'rice', nameVi: 'Gạo', nameEn: 'Rice' }], markets: [{ code: 'VN', nameVi: 'Việt Nam', nameEn: 'Vietnam' }], createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z' }
    profile.storefront = JSON.parse(sessionStorage.getItem('qa-storefront') ?? 'null');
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
        else {
          if (options?.method === 'PUT' || options?.method === 'POST') {
            const body = JSON.parse(options.body); Object.assign(profile, body); sessionStorage.setItem('qa-storefront', JSON.stringify(body.storefront)); window.qaSaved = body;
          }
          data = { profile, status: 'Published', version: '1' };
        }
      }
      else if (path === '/api/v1/suppliers/demo-supplier') data = profile
      else if (path === '/api/v1/products') data = { items: [], totalCount: 0, page: 1, totalPages: 0 }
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
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${fixtures.toString()})()` })
  async function navigate(path, selector = '.sp-editor') {
    await send('Page.navigate', { url: 'http://127.0.0.1:15196' + path }); await wait(`!!document.querySelector('${selector}')`)
  }
  async function fill(id, value) {
    await evaluate(`(() => { const input = document.getElementById(${JSON.stringify(id)}); Object.getOwnPropertyDescriptor(input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`)
  }
  async function panel(id) { await evaluate(`document.querySelector('[aria-controls="sp-panel-${id}"]').click()`); await wait(`!document.getElementById('sp-panel-${id}').hidden`) }
  async function capture(width, name) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 600 })
    await new Promise(r => setTimeout(r, 120))
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `${name}: horizontal overflow at ${width}`)
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
    await writeFile(`${root}/.local/${name}-${width}.png`, Buffer.from(shot.data, 'base64'))
  }
  await navigate('/seller/profile')
  await wait("document.querySelector('.sp-storefront-cover img')?.naturalWidth > 0")
  for (const width of [1440, 768, 390, 320]) await capture(width, 'storefront-editorial-cover')
  assert.equal(await evaluate("document.querySelectorAll('.sp-panel-navigation button').length"), 6)
  await wait("!document.getElementById('sp-panel-3').hidden")
  await fill('storefront-tagline', 'Từ vùng đất lành, đến kết nối bền lâu.')
  await wait("document.querySelector('.sp-preview-tagline')?.textContent.includes('Từ vùng đất lành')")
  await evaluate("document.querySelector('.sp-swatch.sp-theme-harvest input').click()")
  assert.ok(await evaluate("document.querySelector('.sp-editor').classList.contains('sp-theme-harvest')"))
  // Exercise real image decoding/resizing and gallery captions without touching the application database.
  await evaluate(`(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 1000; canvas.height = 300;
    const context = canvas.getContext('2d'); context.fillStyle = '#59765a'; context.fillRect(0,0,1000,300);
    context.fillStyle = '#e8bf5b'; context.fillRect(650,0,350,300);
    const blob = await new Promise(r => canvas.toBlob(r,'image/jpeg'));
    window.qaFile = new File([blob], 'farm.jpg', { type:'image/jpeg' });
    const transfer = new DataTransfer(); transfer.items.add(window.qaFile);
    const input = document.querySelector('.sp-cover-upload input'); input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles:true }));
  })()`)
  await wait("!!document.querySelector('.sp-cover-upload img') && !document.querySelector('.sp-cover-upload input').disabled")
  await evaluate("(() => { const transfer = new DataTransfer(); transfer.items.add(window.qaFile); const input = document.querySelector('.sp-gallery-upload input'); input.files = transfer.files; input.dispatchEvent(new Event('change',{bubbles:true})); })()")
  await wait("document.querySelectorAll('.sp-photo-item').length === 1")
  await evaluate("(() => { const input = document.querySelector('.sp-photo-item > input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Vùng trồng thực tế'); input.dispatchEvent(new Event('input',{bubbles:true})); })()")
  for (const width of [1440, 768, 390, 320]) {
    for (const id of [3, 0, 1, 4, 5, 2]) { await panel(id); await capture(width, 'storefront-panel-' + id) }
  }
  await panel(0)
  await fill('storefront-address', 'An Giang, Việt Nam'); await fill('storefront-email', 'sales@example.test')
  await panel(4)
  await fill('storefront-growingRegions', 'Vùng nguyên liệu An Giang'); await fill('storefront-leadTime', '3 ngày')
  await panel(2)
  await fill('storefront-payment', 'Theo hợp đồng'); await fill('storefront-delivery', 'Giao theo thỏa thuận')
  await evaluate("document.querySelector('#storefront-form').requestSubmit()")
  await wait('!!window.qaSaved')
  assert.equal(await evaluate('window.qaSaved.storefront.gallery[0].caption'), 'Vùng trồng thực tế')
  assert.equal(await evaluate('window.qaSaved.storefront.theme'), 'harvest')
  assert.ok(await evaluate("window.qaSaved.storefront.coverDataUrl.startsWith('data:image/jpeg;base64,')"))
  await navigate('/seller/profile')
  assert.equal(await evaluate("document.getElementById('storefront-tagline').value"), 'Từ vùng đất lành, đến kết nối bền lâu.')
  await navigate('/suppliers/demo-supplier', '.storefront-public')
  await wait("!!document.querySelector('.storefront-public-gallery img')")
  for (const width of [1440, 390, 320]) await capture(width, 'storefront-public')
  assert.ok(await evaluate("document.body.innerText.includes('Vùng nguyên liệu An Giang') && document.body.innerText.includes('sales@example.test')"))
  await evaluate("localStorage.setItem('vygo.locale','en')")
  await navigate('/seller/profile')
  await wait("document.querySelector('.sp-panel-navigation button')?.textContent === 'Design'")
  await panel(5); await capture(390, 'storefront-english-certificates')
  assert.equal(errors.length, 0, JSON.stringify(errors))
  console.log('PASS: six sections at 1440/768/390/320px, cover/gallery upload, captions, theme/live preview, save/reload payload, public content, English, no overflow or browser exceptions. Isolated API fixtures.')
} finally { socket?.close(); chrome.kill(); server.close() }
