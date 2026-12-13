// Isolated browser fixtures: no application database is read or written.
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../', import.meta.url))
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0]; const asset = path.startsWith('/assets/') || path.startsWith('/fonts/')
  if (path.startsWith('/api/v1/products/rice/assets/')) {
    res.setHeader('Content-Type', 'image/png'); res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAFElEQVR4nGMUybNhwAaYsIrSSQIAccoAytwzRwEAAAAASUVORK5CYII=', 'base64')); return
  }
  try {
    const bytes = await readFile(new URL(`../VYGO_FE/dist${asset ? path : '/index.html'}`, import.meta.url))
    res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.ttf') ? 'font/ttf' : 'text/html'); res.end(bytes)
  } catch { res.writeHead(404); res.end() }
})
await new Promise(resolve => server.listen(15193, '127.0.0.1', resolve))
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19473', `--user-data-dir=${root}/.local/chrome-product-experience`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let target
  for (let i = 0; i < 80; i++) { try { target = (await fetch('http://127.0.0.1:19473/json').then(r => r.json())).find(p => p.type === 'page'); if (target) break } catch {} await new Promise(r => setTimeout(r, 100)) }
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
    const nativeFetch = window.fetch.bind(window)
    const emptyText = { vi: '', en: '' }
    const content = {
      highlights: [{ vi: 'Hạt dài, thơm tự nhiên', en: 'Long grain, naturally fragrant' }, { vi: 'Đóng gói theo quy cách đặt hàng', en: 'Packaging to order' }],
      specifications: [{ nameVi: 'Độ ẩm', nameEn: 'Moisture', valueVi: '14%', valueEn: '14%' }],
      media: [{ assetId: 'photo-1', kind: 'image', captionVi: 'Ảnh hạt gạo thực tế', captionEn: 'Actual rice grains', lotCode: 'LOT-01' }, { assetId: 'photo-2', kind: 'image', captionVi: 'Bao bì sản phẩm', captionEn: 'Product packaging', lotCode: '' }],
      certificates: [{ assetId: 'document', name: 'Phiếu kiểm nghiệm lô gạo', issuer: 'Phòng kiểm nghiệm mẫu', number: 'QA-01', issuedOn: '2026-01-01', expiresOn: '2027-01-01', scope: 'Lô LOT-01' }],
      leadTime: { vi: '3–5 ngày sau xác nhận', en: '3–5 days after confirmation' }, delivery: { vi: 'Giao tại kho An Giang', en: 'An Giang warehouse' }, shippingFee: { vi: 'Theo điểm giao hàng', en: 'Depends on destination' }, payment: { vi: 'Thống nhất trong hợp đồng', en: 'As agreed in contract' }, claims: { vi: 'Đối chiếu mẫu và biên bản giao nhận', en: 'Compare with sample and delivery record' }, samplesAvailable: true, samplePolicy: { vi: 'Mẫu 500 g; phí vận chuyển theo thỏa thuận.', en: '500 g sample; shipping by agreement.' },
    }
    const role = sessionStorage.getItem('qa-role') || 'guest'
    const seller = { id: 'supplier', displayName: 'CÔNG TY NÔNG SẢN VIỆT', province: 'An Giang', trustLevel: 1, sellerType: 'Company', descriptionVi: 'Nhà cung cấp nông sản Việt Nam.', categories: [{ code: 'rice', nameVi: 'Gạo', nameEn: 'Rice' }], markets: [{ code: 'VN', nameVi: 'Việt Nam', nameEn: 'Vietnam' }], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
    const product = { id: 'rice', nameVi: 'Gạo ST25', nameEn: 'ST25 Rice', descriptionVi: 'Gạo thơm hạt dài, cung ứng theo quy cách đã thỏa thuận.\nThông tin thực tế từ nhà cung cấp.', descriptionEn: 'Long-grain rice supplied to agreed specifications.', category: seller.categories[0], unit: 'kg', referencePrice: 28000, currency: 'VND', minQuantity: 25, monthlyCapacity: 2000, packaging: '1 túi 5 kg', markets: seller.markets, hasImage: false, seller, createdAt: seller.createdAt, updatedAt: seller.updatedAt, content }
    const review = { id: 'review', buyerName: 'Doanh nghiệp mua hàng', quality: 5, delivery: 4, communication: 5, comment: 'Gạo đúng quy cách, đóng gói cẩn thận. Giao hàng đầy đủ theo thỏa thuận.', photos: ['review-photo'], createdAt: seller.createdAt, sellerReply: null, repliedAt: null }
    const rfq = { id: 'rfq', sellerId: seller.id, buyerName: 'Buyer', sellerName: seller.displayName, subject: 'Yêu cầu mua gạo', message: 'Mua gạo theo thỏa thuận.', items: [{ productId: 'rice', name: 'Gạo ST25', quantity: 25, unit: 'kg', specifications: '' }], status: 'Responded', version: '1', kind: 'Quotation', createdAt: seller.createdAt, updatedAt: seller.updatedAt, isBuyer: role === 'Buyer', events: [] }
    window.qaProduct = product; window.qaCalls = []
    window.fetch = async (input, options = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.origin); const path = url.pathname
      if (!path.startsWith('/api/')) return nativeFetch(input, options)
      window.qaCalls.push({ path, method: options.method || 'GET', body: options.body instanceof FormData ? 'file' : options.body })
      if ((path.includes('/assets/') || path.startsWith('/api/v1/seller/product-assets/')) && !path.endsWith('/document')) {
        const png = atob('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAFElEQVR4nGMUybNhwAaYsIrSSQIAccoAytwzRwEAAAAASUVORK5CYII=')
        return new Response(Uint8Array.from(png, c => c.charCodeAt(0)), { headers: { 'Content-Type': 'image/png' } })
      }
      let data = {}; let status = 200
      if (path.endsWith('/auth/csrf')) data = { token: 'mock' }
      else if (path.endsWith('/auth/refresh')) { if (role === 'guest') status = 401; else data = { accessToken: 'mock', expiresAt: '2099-01-01', user: { id: role, displayName: 'QA', companyName: seller.displayName, email: 'qa@example.test', roles: [role] } } }
      else if (path === '/api/v1/onboarding') data = [{ role, completed: true, version: '1', draft: { completed: true } }]
      else if (path === '/api/v1/seller/profile') data = { profile: seller, status: 'Published', version: '1' }
      else if (path === '/api/v1/products/rice') data = sessionStorage.getItem('qa-empty') ? { ...product, content: undefined } : product
      else if (path === '/api/v1/suppliers/supplier') data = seller
      else if (path === '/api/v1/suppliers/filters') data = { categories: seller.categories, markets: seller.markets, provinces: ['An Giang'], sellerTypes: [], trustLevels: [] }
      else if (path === '/api/v1/seller/products/rice') { window.qaSaved = JSON.parse(options.body); data = { product: { ...product, ...window.qaSaved }, status: 'Published', visibility: 'Public', imageId: null, version: '2' } }
      else if (path === '/api/v1/seller/products') {
        const items = [
          { product, status: 'Published', visibility: 'Public', imageId: null, version: '1' },
          { product: { ...product, id: 'hidden', nameVi: 'Gạo đã ẩn' }, status: 'Draft', visibility: 'Hidden', imageId: null, version: '1' },
          { product: { ...product, id: 'draft', nameVi: 'Gạo bản nháp' }, status: 'Draft', visibility: 'Unpublished', imageId: null, version: '1' },
        ].filter(item => !url.searchParams.has('status') || item.visibility === url.searchParams.get('status'))
        data = { items, page: 1, totalCount: items.length, totalPages: 1, sellerStatus: 'Published' }
      }
      else if (path === '/api/v1/products/rice/reviews' && options.method === 'POST') { window.qaReview = JSON.parse(options.body); data = review }
      else if (path.endsWith('/review/reply')) { window.qaReply = JSON.parse(options.body); data = { ...review, sellerReply: window.qaReply.message } }
      else if (path === '/api/v1/products/rice/reviews') data = sessionStorage.getItem('qa-empty') ? { items: [], totalCount: 0, totalPages: 0, page: 1, average: null, quality: null, delivery: null, communication: null } : { items: [review], totalCount: 1, totalPages: 1, page: 1, average: 4.7, quality: 5, delivery: 4, communication: 5 }
      else if (path.endsWith('/review-eligibility')) data = [{ rfqId: 'rfq', subject: 'Giao dịch đã hoàn tất' }]
      else if (path.endsWith('/review-permission')) data = true
      else if (path === '/api/v1/rfqs' && options.method === 'POST') { window.qaRfq = JSON.parse(options.body); data = rfq }
      else if (path === '/api/v1/rfqs/rfq/actions') { window.qaAction = JSON.parse(options.body); data = { ...rfq, status: 'Completed', version: '2' } }
      else if (path === '/api/v1/rfqs/rfq') data = rfq
      else if (path === '/api/v1/rfqs') data = { items: [rfq], totalCount: 1, totalPages: 1, page: 1 }
      else if (path.endsWith('/membership')) data = { plan: 'Free', demo: false, rfqUsed: 0, rfqLimit: 3, matchingLimit: 5 }
      else if (path.endsWith('/onboarding/verification')) data = []
      else if (path === '/api/v1/marketplace/operations/notices' || path.endsWith('/onboarding/review-notices')) data = []
      return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
    }
  }
  await send('Runtime.enable'); await send('Page.enable')
  const visibilityOnly = process.argv.includes('--seller-visibility-only')
  const initialSession = visibilityOnly ? "sessionStorage.setItem('qa-role', 'Seller');" : ''
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `${initialSession}(${fixtures.toString()})()` })
  let navigation = 0
  const navigate = async path => { const url = new URL(path, 'http://127.0.0.1:15193'); url.searchParams.set('_qa', String(++navigation)); await send('Page.navigate', { url: url.href }) }
  async function checkSellerVisibility() {
    await navigate('/seller/products')
    await wait("document.querySelectorAll('.seller-products-visibility').length === 3")
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.seller-products-table thead tr:first-child th')].slice(-2).map(heading => heading.textContent.trim())"), ['Ngày cập nhật', 'Trạng thái'])
    assert.ok(await evaluate("[...document.querySelectorAll('.seller-products-visibility')].every(badge => badge.closest('td') === badge.closest('tr').lastElementChild && getComputedStyle(badge, '::before').width === '5px' && getComputedStyle(badge).borderTopWidth === '0px')"))
    await evaluate(`(() => { const select = document.querySelector('.seller-products-column-filters select[aria-label="Tìm: Trạng thái"]'); select.value = 'Hidden'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`)
    await wait("document.querySelectorAll('.seller-products-visibility').length === 1 && document.querySelector('.seller-products-visibility').dataset.visibility === 'Hidden'")
    await navigate('/seller/products')
    await wait("document.querySelectorAll('.seller-products-visibility').length === 3")
    for (const width of [1440, 375, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 960, deviceScaleFactor: 1, mobile: width < 600 })
      assert.deepEqual(await evaluate("[...document.querySelectorAll('.seller-products-visibility')].filter(badge => badge.offsetWidth > 0).map(badge => badge.dataset.visibility)"), ['Public', 'Hidden', 'Unpublished'])
      assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'))
    }
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.seller-products-visibility')].map(badge => badge.textContent.trim())"), ['Đang công khai', 'Đang ẩn', 'Chưa công khai'])
    await evaluate("document.querySelector('.seller-products-toolbar button[aria-haspopup=dialog]').click()")
    await evaluate(`(() => { const select = document.querySelector('#seller-products-search-status'); select.value = 'Hidden'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`)
    await evaluate("document.querySelector('.seller-products-search-dialog form').requestSubmit()")
    await wait("document.querySelectorAll('.seller-products-visibility').length === 1 && document.querySelector('.seller-products-visibility').textContent.trim() === 'Đang ẩn'")
    console.log('PASS Seller product visibility labels at 1440/375/320px and Hidden filter')
  }
  if (visibilityOnly) {
    await checkSellerVisibility()
    assert.equal(errors.length, 0, JSON.stringify(errors))
  } else {
  await navigate('/products/rice'); await wait("!!document.querySelector('.product-certificates') && !!document.querySelector('.product-review')")
  await wait("document.querySelector('.product-gallery-frame img')?.naturalWidth > 0")
  assert.equal(await evaluate("document.querySelectorAll('.product-section-nav [role=tab]').length"), 4)
  assert.equal(await evaluate("document.querySelectorAll('.product-information-main > [role=tabpanel]:not([hidden])').length"), 1)
  await evaluate('document.fonts.ready')
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false })
  await new Promise(resolve => setTimeout(resolve, 150))
  await evaluate("document.querySelector('#product-tabs').scrollIntoView({ block: 'start', behavior: 'instant' })")
  for (const section of ['product-quality', 'product-ordering', 'product-reviews', 'product-about']) {
    const before = await evaluate('scrollY')
    await evaluate(`document.querySelector('#tab-${section}').click()`)
    await wait(`document.querySelector('#panel-${section}').hidden === false`)
    assert.equal(await evaluate("document.querySelectorAll('.product-information-main > [role=tabpanel]:not([hidden])').length"), 1)
    assert.equal(await evaluate('scrollY'), before, `tab ${section} must not jump down the page`)
  }
  await evaluate("document.querySelector('#tab-product-about').focus()")
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 })
  await wait("document.querySelector('#tab-product-quality').getAttribute('aria-selected') === 'true'")
  assert.equal(await evaluate('document.activeElement.id'), 'tab-product-quality')
  assert.equal(await evaluate("document.querySelectorAll('.product-highlights li').length"), 2)
  assert.ok(await evaluate("document.querySelector('.product-sample-button').href.endsWith('&kind=Sample')"))
  await evaluate("document.querySelector('.product-gallery-thumbnails button:last-child').click()")
  await wait("document.querySelector('.product-gallery-caption').textContent.includes('2 / 2')")
  await evaluate("document.querySelector('.product-zoom').click()")
  assert.ok(await evaluate("document.querySelector('.product-photo-dialog').open"))
  await evaluate("document.querySelector('.product-photo-dialog').close()")
  for (const locale of ['vi', 'en']) {
    await evaluate(`localStorage.setItem('vygo.locale', '${locale}')`); await navigate('/products/rice'); await wait("!!document.querySelector('.product-certificates')")
    for (const width of [1440, 768, 375, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 960, deviceScaleFactor: 1, mobile: width < 600 })
      await evaluate('document.fonts.ready'); await new Promise(r => setTimeout(r, 100))
      assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `${locale} public overflow ${width}`)
      for (const section of ['product-about', 'product-quality', 'product-ordering', 'product-reviews']) {
        await evaluate(`document.querySelector('#tab-${section}').click()`)
        await wait(`document.querySelector('#panel-${section}').hidden === false`)
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `${locale} ${section} overflow ${width}`)
      }
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); await writeFile(`${root}/.local/product-experience-${locale}-${width}.png`, Buffer.from(shot.data, 'base64'))
    }
  }
  await evaluate("sessionStorage.setItem('qa-empty', 'true')"); await navigate('/products/rice#product-reviews'); await wait("!!document.querySelector('.product-empty-state')")
  assert.ok(await evaluate("!document.querySelector('#panel-product-reviews').hidden"))
  assert.ok(await evaluate("!document.querySelector('.product-sample-button') && !document.querySelector('.product-rating-summary')"))
  await evaluate("sessionStorage.removeItem('qa-empty'); sessionStorage.setItem('qa-role', 'Buyer'); localStorage.setItem('vygo.locale', 'vi')")
  await navigate('/products/rice#product-reviews'); await wait("!!document.querySelector('#review-comment')")
  await evaluate(`(() => { const text = document.querySelector('#review-comment'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(text, 'Hàng đúng quy cách, giao nhận đầy đủ.'); text.dispatchEvent(new Event('input', { bubbles: true })); for (const select of document.querySelectorAll('.review-score-input select')) { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(select, '5'); select.dispatchEvent(new Event('change', { bubbles: true })); } })()`)
  await evaluate("document.querySelector('#tab-product-about').click()")
  await wait("document.querySelector('#panel-product-reviews').hidden === true")
  await evaluate("document.querySelector('#tab-product-reviews').click()")
  await wait("document.querySelector('#panel-product-reviews').hidden === false")
  assert.equal(await evaluate("document.querySelector('#review-comment').value"), 'Hàng đúng quy cách, giao nhận đầy đủ.')
  await evaluate("document.querySelector('.product-review-form').requestSubmit()")
  await wait('!!window.qaReview'); assert.equal(await evaluate('window.qaReview.quality'), 5)
  await navigate('/buyer/rfqs/new?seller=supplier&product=rice&kind=Sample'); await wait("!!document.querySelector('.trade-form')")
  await evaluate("document.querySelector('.trade-form').requestSubmit()")
  await wait('!!window.qaRfq'); assert.equal(await evaluate('window.qaRfq.kind'), 'Sample')
  await navigate('/rfqs/rfq'); await wait("!!document.querySelector('.trade-completion')")
  await evaluate("document.querySelector('.trade-completion input').click()")
  await evaluate("document.querySelector('.trade-completion form').requestSubmit()")
  await wait('!!window.qaAction'); assert.equal(await evaluate('window.qaAction.action'), 'ConfirmFulfillment')
  await evaluate("sessionStorage.setItem('qa-role', 'Seller')"); await navigate('/seller/products'); await wait("!!document.querySelector('.seller-products-table tbody tr')")
  await evaluate("document.querySelector('.seller-products-table tbody tr').click()")
  await evaluate("document.querySelector('.seller-products-toolbar button:nth-child(2)').click()")
  await wait("!!document.querySelector('.product-content-editor')")
  await wait("document.querySelector('.content-media-preview img')?.naturalWidth > 0")
  assert.ok(await evaluate("document.querySelector('#content-media-upload').hidden"))
  assert.equal(await evaluate("document.querySelectorAll('.product-content-editor input[id$=\"-en\"]').length"), 0)
  for (const width of [1440, 375, 320]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 960, deviceScaleFactor: 1, mobile: width < 600 })
    await evaluate("document.querySelectorAll('.product-content-editor details').forEach(d => d.open = true)")
    if (width === 1440) assert.equal(await evaluate("document.querySelector('#content-highlight-0-vi').getBoundingClientRect().width"), 480)
    assert.ok(await evaluate("document.querySelector('.catalog-editor-scroll').scrollWidth <= document.querySelector('.catalog-editor-scroll').clientWidth + 1"), `editor overflow ${width}`)
    await evaluate("document.querySelector('#content-highlight-0-vi').scrollIntoView({ block: 'center' })")
    const shot = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(`${root}/.local/product-content-editor-${width}.png`, Buffer.from(shot.data, 'base64'))
  }
  await evaluate(`(() => { const input = document.querySelector('#content-highlight-0-vi'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Đặc điểm đã chỉnh sửa'); input.dispatchEvent(new Event('input', { bubbles: true })); })()`)
  await evaluate("document.querySelector('.catalog-editor > form').requestSubmit()")
  await wait('!!window.qaSaved'); assert.equal(await evaluate('window.qaSaved.content.highlights[0].vi'), 'Đặc điểm đã chỉnh sửa')
  assert.equal(await evaluate('window.qaSaved.content.certificates[0].scope'), 'Lô LOT-01')
  assert.equal(errors.length, 0, JSON.stringify(errors))
  console.log('PASS: one visible tab panel, no scroll jumps, keyboard navigation, review deep links and preserved review drafts; all tabs in VI/EN at 1440/768/375/320px; gallery and zoom; review submission; sample RFQ; completion action; seller editor layout and save payload.')
  }
} finally { socket?.close(); chrome.kill(); server.close() }
