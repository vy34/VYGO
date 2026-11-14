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
await new Promise(resolve => server.listen(15208, '127.0.0.1', resolve))
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19488', `--user-data-dir=${root}/.local/chrome-matching-list`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let target
  for (let i = 0; i < 80; i++) { try { target = (await fetch('http://127.0.0.1:19488/json').then(r => r.json())).find(p => p.type === 'page'); if (target) break } catch {} await new Promise(r => setTimeout(r, 100)) }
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
    localStorage.setItem('vygo.locale', sessionStorage.getItem('qa-locale') || 'vi')
    const realFetch = window.fetch.bind(window)
    const user = { id: 'matching-list', displayName: 'Demo Buyer', email: 'buyer@example.test', roles: ['Buyer'] }
    window.fetch = async (input, options) => {
      const path = new URL(typeof input === 'string' ? input : input.url, location.origin).pathname
      if (!path.startsWith('/api/')) return realFetch(input, options)
      let data = {}
      if (path.endsWith('/auth/csrf')) data = { token: 'mock' }
      else if (path.endsWith('/auth/refresh')) data = { accessToken: 'mock', expiresAt: '2099-01-01', user }
      else if (path === '/api/v1/onboarding') data = [{ role: 'Buyer', completed: true, version: '1', draft: { completed: true, profile: { categories: ['coffee'] } } }]
      else if (path === '/api/v1/membership') data = { plan: 'MemberDemo', demo: true, rfqUsed: 0, rfqLimit: 30, period: '2026-11', matchingLimit: 20 }
      else if (path === '/api/v1/matching') {
        window.qaMatchingRequests = (window.qaMatchingRequests || 0) + 1
        data = { items: Array.from({length:12}, (_,i) => ({ sellerId: `supplier-${i+1}`, name: i === 0 ? 'CÔNG TY CP TẬP ĐOÀN LỘC TRỜI' : `DOANH NGHIỆP NÔNG SẢN ${i+1}`, province: i % 2 ? 'Đồng Tháp' : 'An Giang', trustLevel: 1, reasons: [{code:'Category',value:'coffee'},{code:'Category',value:'rice'},{code:'Category',value:'fruit'},{code:'Category',value:'cashew'},{code:'Trust',value:'L1'},{code:'MemberPriority',value:''},{code:'Market',value:'VN'},{code:'Quantity',value:'1 tons'}], warnings:['CategorySelfDeclared','NotExportEligibility'] })), totalCount:12, limit:20, advanced:true, categories:['coffee','rice','fruit','cashew'], minimumLevel:1 }
      }
      return new Response(JSON.stringify(data), { status:200, headers:{'Content-Type':'application/json'} })
    }
  }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', {source:`(${fixtures.toString()})()`})
  async function navigate() {
    await send('Page.navigate', {url:'http://127.0.0.1:15208/buyer/matching'})
    await wait(`document.querySelectorAll('.matching-card').length===5`)
    await evaluate('document.fonts.ready')
  }
  async function search(value) {
    await evaluate(`(() => {const e=document.querySelector('.matching-search input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)}); e.dispatchEvent(new Event('input',{bubbles:true}));})()`)
  }
  await navigate()
  assert.equal(await evaluate(`document.querySelectorAll('.matching-reason-details[open]').length`),0)
  assert.ok(await evaluate(`document.querySelector('.matching-pagination').textContent.includes('1–5')`))
  await evaluate(`document.querySelector('.matching-pagination button[aria-label="Trang 3"]').click()`)
  await wait(`document.querySelectorAll('.matching-card').length===2`)
  assert.ok(await evaluate(`document.querySelector('.matching-pagination').textContent.includes('11–12')`))
  assert.ok(await evaluate(`document.querySelector('.matching-card h3 a').getAttribute('href').endsWith('supplier-11')`))
  await search('dong thap')
  await wait(`document.querySelectorAll('.matching-card').length===5 && document.querySelector('.matching-pagination').textContent.includes('1–5')`)
  assert.ok(await evaluate(`[...document.querySelectorAll('.matching-supplier-meta')].every(e=>e.textContent.includes('Đồng Tháp'))`))
  await search('loc troi')
  await wait(`document.querySelectorAll('.matching-card').length===1`)
  await evaluate(`document.querySelector('.matching-reason-details summary').click();document.querySelector('.matching-notes summary').click()`)
  assert.ok(await evaluate(`document.querySelector('.matching-reason-details').open && document.querySelector('.matching-notes').open`))
  assert.equal(await evaluate(`document.querySelectorAll('.matching-reasons li').length`),8)
  assert.equal(await evaluate(`document.querySelector('.matching-card-actions .matching-primary').getAttribute('href')`),'/buyer/rfqs/new?seller=supplier-1')
  for (const width of [1440,768,390,320]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width<600})
    await new Promise(r=>setTimeout(r,120))
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`Expanded overflow at ${width}`)
  }
  await search('no-such-supplier')
  await wait(`!!document.querySelector('.matching-feedback')`)
  await evaluate(`document.querySelector('.matching-feedback button').click()`)
  await wait(`document.querySelectorAll('.matching-card').length===5`)
  for (const width of [1440,768,390,320]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width<600})
    await new Promise(r=>setTimeout(r,120))
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`List overflow at ${width}`)
    const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})
    await writeFile(`${root}/.local/matching-list-${width}.png`,Buffer.from(shot.data,'base64'))
  }
  await evaluate(`document.querySelector('.matching-pagination button[aria-label="Trang 2"]').click()`)
  await wait(`document.querySelector('.matching-pagination').textContent.includes('6–10')`)
  await evaluate(`document.querySelector('.matching-toolbar button').click()`)
  await wait(`window.qaMatchingRequests===2 && document.querySelector('.matching-pagination')?.textContent.includes('1–5')`)
  await evaluate(`sessionStorage.setItem('qa-locale','en')`)
  await navigate()
  assert.equal(await evaluate(`document.querySelector('.matching-heading h1').textContent`),'Supplier matches')
  assert.equal(errors.length,0,JSON.stringify(errors))
  console.log('PASS: 12 suppliers / 3 pages, last page, accent-insensitive name/location search, no-results reset, collapsed/expanded reasons and warnings, RFQ link, refresh resets pagination, VI/EN, 320/390/768/1440px without overflow or runtime exceptions. Isolated fixtures only.')
} finally {socket?.close();chrome.kill();server.close()}