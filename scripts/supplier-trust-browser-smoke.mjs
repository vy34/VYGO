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
await new Promise(resolve => server.listen(15206, '127.0.0.1', resolve))
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19486', `--user-data-dir=${root}/.local/chrome-supplier-trust`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let target
  for (let i = 0; i < 80; i++) { try { target = (await fetch('http://127.0.0.1:19486/json').then(r => r.json())).find(p => p.type === 'page'); if (target) break } catch {} await new Promise(r => setTimeout(r, 100)) }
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
    const user = { id: 'studio-smoke', displayName: 'Demo seller', companyName: profile.displayName, email: 'seller@example.test', roles: [sessionStorage.getItem('qa-buyer') ? 'Buyer' : 'Seller'] }
    window.fetch = async (input, options) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
      const path = url.pathname
      if (!path.startsWith('/api/')) return realFetch(input, options)
      let data = {}, status = 200
      if (path.endsWith('/auth/csrf')) data = { token: 'mock' }
      else if (path.endsWith('/auth/refresh')) data = { accessToken: 'mock', expiresAt: '2099-01-01', user }
      else if (path === '/api/v1/onboarding') data = [{ role: user.roles[0], completed: true, version: '1', draft: { completed: true } }]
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
      else if (path === '/api/v1/products' || path === '/api/v1/products/sample-rice') {
  const product = { id:'sample-rice', nameVi:'Gạo mẫu', nameEn:'Rice sample', descriptionVi:'Gạo chất lượng', descriptionEn:'Quality rice', category:profile.categories[0], unit:'kg', referencePrice:25000, currency:'VND', minQuantity:100, monthlyCapacity:1000, packaging:'Túi 5 kg', markets:profile.markets, hasImage:false, seller:{id:profile.id,displayName:profile.displayName,province:profile.province,trustLevel:1}, createdAt:profile.createdAt,updatedAt:profile.updatedAt,content:{samplesAvailable:true,samplePolicy:{vi:'Có phí vận chuyển',en:'Shipping fee applies'}} };
  data = path.endsWith('/sample-rice') ? product : {items:[product],totalCount:1,page:1,totalPages:1};
}
      else if (path === '/api/v1/seller/products') data = { items: [], totalCount: 0, page: 1, totalPages: 0, sellerStatus: 'Published' }
      else if (path === '/api/v1/rfqs/demo-rfq') data = rfq
      else if (path === '/api/v1/rfqs') {
        if (sessionStorage.getItem('rfqFail')) { status = 500; data = { errorCode: 'ERROR' } }
        else if (options?.method === 'POST') { const body=JSON.parse(options.body); sessionStorage.setItem('qa-request',JSON.stringify(body)); data={...rfq,...body,id:'demo-rfq'} } else data = { items: [rfq], totalCount: 1, page: 1, totalPages: 1 }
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
    await send('Page.navigate', { url: 'http://127.0.0.1:15206' + path }); await wait(`!!document.querySelector('${selector}')`)
  }
  async function fill(id, value) {
    await evaluate(`(() => { const input = document.getElementById(${JSON.stringify(id)}); Object.getOwnPropertyDescriptor(input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`)
  }
  async function panel(id) { await evaluate(`document.querySelector('[aria-controls="sp-panel-${id}"]').click()`); await wait(`!document.getElementById('sp-panel-${id}').hidden`) }
  async function capture(width, name) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 600 })
    await new Promise(r => setTimeout(r, 120))
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `${name}: horizontal overflow at ${width}: ${JSON.stringify(await evaluate("[...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && e.getBoundingClientRect().width).slice(0,12).map(e => ({tag:e.tagName,class:e.className,id:e.id,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right}))"))}`)
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
    await writeFile(`${root}/.local/${name}-${width}.png`, Buffer.from(shot.data, 'base64'))
  }
  await navigate('/seller/profile')
  await panel(3)
  await evaluate(`(async () => { const canvas=document.createElement('canvas');canvas.width=400;canvas.height=300;canvas.getContext('2d').fillRect(0,0,400,300);const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg'));const transfer=new DataTransfer();transfer.items.add(new File([blob],'factory.jpg',{type:'image/jpeg'}));const input=document.querySelector('.sp-gallery-upload input');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`)
  await wait(`!!document.getElementById('photo-location-0')`)
  await fill('photo-location-0','Nhà máy An Giang'); await fill('photo-date-0','2025-01-01')
  await panel(0)
  await fill('storefront-taxId','0123456789'); await fill('storefront-legalForm','Công ty cổ phần')
  await fill('storefront-contactTitle','Trưởng phòng kinh doanh'); await fill('storefront-languages','Tiếng Việt, English')
  await fill('storefront-address','An Giang, Việt Nam'); await fill('storefront-email','sales@example.test')
  await evaluate(`(() => {const e=document.getElementById('storefront-businessRole');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'producer');e.dispatchEvent(new Event('change',{bubbles:true}));})()`)
  await panel(4)
  await fill('storefront-growingRegions','An Giang'); await fill('storefront-facilities','Nhà máy xay xát tại An Giang, kho thành phẩm 500 tấn')
  await fill('storefront-leadTime','3 ngày')
  await evaluate(`document.querySelector('#sp-panel-4 .sp-evidence-editor > button').click()`)
  await fill('capacity-0-productGroup','Gạo'); await fill('capacity-0-monthlyTons','60'); await fill('capacity-0-season','Quanh năm')
  await panel(1)
  await fill('storefront-exportMarkets','Úc'); await fill('storefront-customerSegments','Nhà nhập khẩu')
  await evaluate(`document.querySelector('#sp-panel-1 .sp-evidence-editor > button').click()`)
  await fill('experience-0-title','Cung ứng gạo xuất khẩu'); await fill('experience-0-description','Đã giao 20 tấn gạo cho nhà nhập khẩu tại Úc.')
  await fill('experience-0-market','Úc'); await fill('experience-0-evidenceUrl','https://example.test/delivery')
  await panel(5)
  await evaluate(`document.querySelector('#sp-panel-5 .sp-evidence-editor > button').click()`)
  await fill('quality-0-name','LAB-001'); await fill('quality-0-laboratory','Phòng kiểm nghiệm')
  await fill('quality-0-scope','Lô gạo A, chỉ tiêu dư lượng'); await fill('quality-0-reportUrl','javascript:alert(1)')
  await evaluate(`document.querySelector('#storefront-form').requestSubmit()`)
  await wait(`!!document.querySelector('.error-banner')`)
  assert.equal(await evaluate('!!window.qaSaved'),false,'unsafe report URL rejected before save')
  await fill('quality-0-reportUrl','https://example.test/report.pdf')
  await panel(2)
  await fill('storefront-minimumOrder','5 tấn gạo/đơn'); await fill('storefront-payment','Theo hợp đồng'); await fill('storefront-delivery','Giao theo thỏa thuận'); await fill('storefront-samples','Gửi mẫu theo sản phẩm, phí theo thỏa thuận')
  for(const width of [1440,768,390,320]) for(const id of [0,1,4,5,2]) { await panel(id); await capture(width,'supplier-trust-editor-'+id) }
  await evaluate(`document.querySelector('#storefront-form').requestSubmit()`)
  await wait('!!window.qaSaved')
  assert.equal(await evaluate('window.qaSaved.storefront.capacities[0].monthlyTons'),60)
  assert.equal(await evaluate('window.qaSaved.storefront.gallery[0].location'),'Nhà máy An Giang')
  assert.equal(await evaluate('window.qaSaved.storefront.gallery[0].takenOn'),'2025-01-01')
  assert.equal(await evaluate('window.qaSaved.storefront.experiences[0].evidenceUrl'),'https://example.test/delivery')
  await navigate('/seller/profile')
  assert.equal(await evaluate(`document.getElementById('storefront-taxId').value`),'0123456789')
  assert.equal(await evaluate(`document.getElementById('quality-0-reportUrl').value`),'https://example.test/report.pdf')
  await navigate('/suppliers/demo-supplier','.supplier-showcase')
  assert.ok(await evaluate(`document.querySelector('.sd-company-profile').innerText.includes('0123456789')`))
  assert.ok(await evaluate(`document.querySelector('.sd-buying-summary').innerText.includes('5 tấn')`))
  assert.ok(await evaluate(`document.querySelector('#supplier-story').innerText.includes('60') && document.querySelector('#supplier-story').innerText.includes('Úc')`))
  assert.ok(await evaluate(`document.querySelector('.storefront-public-gallery figcaption').innerText.includes('Nhà máy An Giang')`))
  await evaluate(`document.getElementById('tab-verification').click()`)
  assert.ok(await evaluate(`document.getElementById('verification').innerText.includes('chưa được VYGO xác minh')`))
  assert.equal(await evaluate(`document.querySelector('#verification a[href="https://example.test/report.pdf"]').rel`),'noopener noreferrer')
  await evaluate(`document.getElementById('tab-supplier-contact').click()`)
  assert.ok(await evaluate(`document.getElementById('supplier-contact').innerText.includes('Trưởng phòng kinh doanh')`))
  for(const width of [1440,768,390,320]) {
    for(const tab of ['supplier-story','verification','supplier-contact']) {await evaluate(`document.getElementById('tab-${tab}').click()`);await capture(width,'supplier-trust-public-'+tab)}
  }
  await evaluate(`sessionStorage.setItem('qa-buyer','1')`)
  await navigate('/suppliers/demo-supplier','.supplier-showcase')
  assert.equal(await evaluate(`document.querySelectorAll('.sd-hero-actions a').length`),4)
  await navigate('/buyer/rfqs/new?seller=demo-supplier&kind=Sample','.trade-page')
  await wait(`!!document.querySelector('.trade-card .button')`)
  await evaluate(`document.querySelector('.trade-card .button').click()`)
  await wait(`!!document.querySelector('.trade-form')`)
  assert.ok(await evaluate(`document.querySelector('h1').innerText.includes('Yêu cầu mẫu')`))
  assert.equal(await evaluate(`document.querySelector('.trade-form fieldset fieldset input').value`),'Gạo mẫu')
  for(const width of [1440,390,320]) await capture(width,'supplier-trust-sample')
  await evaluate(`(() => {const inputs=document.querySelectorAll('.trade-form > fieldset > label input');const e=inputs[1];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Cảng Cát Lái, Việt Nam');e.dispatchEvent(new Event('input',{bubbles:true}));})()`)
  await evaluate(`document.querySelector('.trade-form').requestSubmit()`)
  await wait(`!!sessionStorage.getItem('qa-request')`)
  assert.equal(await evaluate(`JSON.parse(sessionStorage.getItem('qa-request')).kind`),'Sample')
  assert.equal(await evaluate(`JSON.parse(sessionStorage.getItem('qa-request')).items[0].productId`),'sample-rice')
  assert.ok(await evaluate(`JSON.parse(sessionStorage.getItem('qa-request')).message.includes('Cảng Cát Lái')`))
  await navigate('/buyer/rfqs/new?seller=demo-supplier','.trade-form')
  await evaluate(`(() => {const set=(e,v)=>{Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));};const inputs=document.querySelectorAll('.trade-form > fieldset > label input');set(inputs[0],'Báo giá 5 tấn gạo');set(inputs[1],'Melbourne, Australia');set(inputs[2],'2099-01-01');set(document.querySelector('.trade-form > fieldset > label textarea'),'Vui lòng báo giá và xác nhận thời gian giao hàng.');set(document.querySelector('.trade-form fieldset fieldset input'),'Gạo ST25');})()`)
  await evaluate(`sessionStorage.removeItem('qa-request');document.querySelector('.trade-form').requestSubmit()`)
  await wait(`!!sessionStorage.getItem('qa-request')`)
  assert.equal(await evaluate(`JSON.parse(sessionStorage.getItem('qa-request')).kind`),'Quotation')
  assert.ok(await evaluate(`JSON.parse(sessionStorage.getItem('qa-request')).message.includes('Melbourne, Australia') && JSON.parse(sessionStorage.getItem('qa-request')).message.includes('2099-01-01')`))
  await evaluate(`localStorage.setItem('vygo.locale','en')`)
  await navigate('/suppliers/demo-supplier','.supplier-showcase')
  await wait(`document.querySelector('#sd-company-heading')?.textContent==='Business profile'`)
  assert.ok(await evaluate(`document.querySelector('.sd-company-profile').innerText.includes('Producer')`))
  await capture(320,'supplier-trust-en')
  assert.equal(errors.length,0,JSON.stringify(errors))
  console.log('PASS: expanded editor save/reload, unsafe URL rejection, public identity/capacity/experience/quality/contact, accurate source labels, sample picker/send with destination, VI/EN, 320/390/768/1440px; no browser exceptions or horizontal overflow. Isolated fixtures only.')
} finally { socket?.close(); chrome.kill(); server.close() }
