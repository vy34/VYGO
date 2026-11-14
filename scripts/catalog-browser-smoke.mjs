import { spawn } from 'node:child_process'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

// Run only against the dedicated Catalog QA API/database, never the main database.
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
const origin = process.env.VYGO_CATALOG_QA_ORIGIN || 'http://127.0.0.1:15173'
const database = (await readFile(`${root}/.local/catalog-ui-database.txt`, 'utf8')).trim()
assert.match(database, /^VYGO_CatalogUiTests_[a-f0-9]{32}$/)
await mkdir(`${root}/.local`, { recursive: true })
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19443',
  `--user-data-dir=${root}/.local/chrome-catalog-qa`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let target
  for (let i = 0; i < 80; i++) {
    try { target = (await fetch('http://127.0.0.1:19443/json').then(r => r.json())).find(p => p.type === 'page'); if (target) break } catch {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(target)
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0
  const pending = new Map(), exceptions = []
  socket.addEventListener('message', event => {
    const result = JSON.parse(event.data)
    if (result.method === 'Runtime.exceptionThrown') exceptions.push(result.params)
    const entry = pending.get(result.id)
    if (!entry) return
    pending.delete(result.id); clearTimeout(entry.timer)
    result.error ? entry.reject(new Error(JSON.stringify(result.error))) : entry.resolve(result.result)
  })
  function send(method, params = {}) { return new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout ${method}`)) }, 20000)
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }))
  }) }
  async function evaluate(expression) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails))
    return r.result.value
  }
  async function waitFor(expression) {
    for (let i = 0; i < 140; i++) {
      if (await evaluate(`Boolean(${expression})`)) return
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new Error(`Condition failed: ${expression}; ${await evaluate('document.body.innerText.slice(-1500)')}`)
  }
  async function navigate(path) {
    const previous = await evaluate('performance.timeOrigin')
    await send('Page.navigate', { url: origin + path })
    await waitFor(`performance.timeOrigin !== ${previous} && document.readyState === 'complete'`)
  }
  async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); await new Promise(resolve => setTimeout(resolve, 100)) }
  async function input(id, value) {
    await evaluate(`(() => {const e=document.getElementById(${JSON.stringify(id)});if(!e)throw Error('Missing input');const p=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`)
  }
  async function screenshot(width, name) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 950, deviceScaleFactor: 1, mobile: width < 600 })
    await evaluate('scrollTo(0,0);document.querySelector("dialog[open]")?.scrollTo(0,0)')
    await new Promise(resolve => setTimeout(resolve, 200))
    const metrics = await evaluate(`({width:innerWidth,scroll:document.documentElement.scrollWidth,dialog:(()=>{const d=document.querySelector('dialog[open]');return d?{width:d.clientWidth,scroll:d.scrollWidth}:null})()})`)
    assert.equal(metrics.width, width)
    assert.ok(metrics.scroll <= width, `Page overflow ${JSON.stringify(metrics)}`)
    if (metrics.dialog) assert.ok(metrics.dialog.scroll <= metrics.dialog.width, `Dialog overflow ${JSON.stringify(metrics)}`)
    const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
    await writeFile(`${root}/.local/${name}.png`, Buffer.from(result.data, 'base64'))
  }
  await send('Runtime.enable'); await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false })
  await navigate('/products')
  await waitFor("document.querySelector('.directory-empty')")
  assert.ok(await evaluate("document.body.innerText.includes('Chưa có sản phẩm phù hợp')"))
  // Create an isolated Seller and complete the existing onboarding API using real SQL.
  const ids = await evaluate(`(async()=>{
    const csrf=await fetch('/api/v1/auth/csrf').then(r=>r.json());
    const authResponse=await fetch('/api/v1/auth/register',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-TOKEN':csrf.token},body:JSON.stringify({displayName:'Catalog QA',companyName:'DEMO · Nông sản Việt',email:crypto.randomUUID()+'@example.test',password:'Vygo_CatalogTest!2026',role:'Seller'})});
    if(!authResponse.ok)throw Error('Registration failed '+authResponse.status);
    const auth=await authResponse.json();
    window.catalogQaRequest=async(path,method='GET',body)=>{const r=await fetch(path,{method,headers:{'Content-Type':'application/json','X-CSRF-TOKEN':csrf.token,Authorization:'Bearer '+auth.accessToken},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok)throw Error(path+' '+r.status+' '+await r.text());return r.json()};
    const draft={company:{companyName:'DEMO · Nông sản Việt',taxId:'0312345678',businessType:'limited',foundedYear:'2020',province:'Đồng Tháp',address:'Địa chỉ dữ liệu QA',website:'',contactEmail:'qa@example.test'},products:[{id:'qa-source-rice',name:'DEMO · Gạo thơm vùng Đồng Tháp',category:'rice',moq:'25',capacity:'1000',packaging:'Bao 25 kg',description:'Gạo thơm từ vùng nguyên liệu Đồng Tháp. Dữ liệu minh họa kiểm thử Catalog.',markets:['VN','EU'],image:null,primary:true}],license:null,certificates:[],declaration:false,requestedLevel:'0',step:3};
    await catalogQaRequest('/api/v1/onboarding/Seller/complete','POST',{draft,confirmed:true});
    const own=await catalogQaRequest('/api/v1/seller/profile');
    const p=own.profile;
    await catalogQaRequest('/api/v1/seller/profile','PUT',{displayName:p.displayName,sellerType:p.sellerType,province:p.province,descriptionVi:'DEMO · Gian hàng thử nghiệm nguồn nông sản Việt Nam, dùng cho QA Catalog.',categories:['rice'],markets:['VN','EU'],isPublished:true,expectedVersion:own.version});
    return {seller:p.id};
  })()`)
  await navigate('/seller/products')
  await waitFor("document.querySelector('.catalog-import-panel button:not(:disabled)')")
  await click('.catalog-import-panel button')
  await waitFor("document.querySelectorAll('.catalog-own-card').length===1")
  await click('.catalog-own-actions > button:first-child')
  await waitFor("document.querySelector('dialog[open]')")
  assert.equal(await evaluate("document.getElementById('catalog-edit-unit').value"), '')
  await input('catalog-edit-unit', 'kg')
  const photo = await readFile(`${root}/VYGO_FE/public/images/connection/rice.jpg`, 'base64')
  await evaluate(`(()=>{const input=document.getElementById('catalog-photo-input'),transfer=new DataTransfer();transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(photo)}),c=>c.charCodeAt(0))],'rice.jpg',{type:'image/jpeg'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`)
  await waitFor("document.querySelector('.catalog-photo-editor img')?.complete && !document.querySelector('.catalog-editor-actions button[type=submit]').disabled")
  await input('catalog-edit-referencePrice', '28000')
  for (const width of [1440, 768, 375, 320]) await screenshot(width, `catalog-editor-${width}-vi`)
  await click('.catalog-editor-actions button[type=submit]')
  await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.catalog-own-card')")
  await click('.catalog-own-actions > button:nth-child(2)')
  await waitFor("document.querySelector('.catalog-own-card .profile-status.published')")
  // Reimport is safe even after editing and publication.
  await click('.catalog-import-panel button')
  await waitFor("document.querySelector('.catalog-import-result')?.textContent.includes('0') && document.querySelectorAll('.catalog-own-card').length===1")
  const productId = await evaluate("document.querySelector('.catalog-own-actions a').getAttribute('href').split('/').pop()")
  // Dirty close confirmation and field validation.
  await click('.catalog-management-heading > button')
  await waitFor("document.querySelector('dialog[open]')")
  await click('.catalog-editor-actions button[type=submit]')
  await waitFor("document.querySelector('[aria-invalid=true]')")
  await input('catalog-edit-nameVi', 'DEMO · Sản phẩm chưa lưu')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await waitFor("document.querySelector('.catalog-close-confirm')")
  await click('.catalog-close-confirm .text-link')
  await waitFor("!document.querySelector('dialog[open]')")
  await click('.catalog-management-heading > button')
  await waitFor("document.querySelector('dialog[open]')")
  await input('catalog-edit-nameVi', 'DEMO · Gạo bản nháp mới')
  await input('catalog-edit-categoryCode', 'rice')
  await input('catalog-edit-unit', 'kg')
  await click('.catalog-editor-actions button[type=submit]')
  await waitFor("!document.querySelector('dialog[open]') && location.search.includes('Draft') && document.querySelector('.catalog-own-card h2')?.textContent.includes('bản nháp mới')")
  await click('.catalog-status-tabs > button:first-child')
  await waitFor("document.querySelectorAll('.catalog-own-card').length===2")
  for (const width of [1440, 1024, 768, 375, 320]) await screenshot(width, `catalog-seller-${width}-vi`)
  // Query, detail, supplier relationship and both languages through the real API.
  await navigate(`/products?sellerId=${ids.seller}&q=gao%20thom&category=rice&market=EU&sort=name-asc`)
  await waitFor("document.querySelectorAll('.catalog-card').length===1")
  assert.ok(await evaluate("document.querySelector('.catalog-card img')?.complete"))
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 950, deviceScaleFactor: 1, mobile: true })
  await click('.catalog-mobile-filter')
  await waitFor("document.querySelector('.catalog-filter-dialog[open]')")
  await screenshot(375, 'catalog-filter-375-vi')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await waitFor("!document.querySelector('dialog[open]')")
  for (const width of [1440, 1024, 768, 375, 320]) await screenshot(width, `catalog-public-${width}-vi`)
  await click('.language-switch button[aria-label="English"]')
  await waitFor("document.querySelector('.catalog-heading h1')?.textContent==='Discover Vietnamese produce.'")
  for (const width of [1440, 375, 320]) await screenshot(width, `catalog-public-${width}-en`)
  await navigate(`/products/${productId}`)
  await waitFor("document.querySelector('.catalog-detail-main h1')")
  assert.ok(await evaluate("document.body.innerText.includes('Original Vietnamese content')"))
  for (const width of [1440, 768, 375, 320]) await screenshot(width, `catalog-detail-${width}-en`)
  await navigate(`/suppliers/${ids.seller}`)
  await waitFor("document.querySelector('.catalog-supplier-products .catalog-card')")
  await screenshot(375, 'catalog-supplier-375-en')
  await navigate('/seller/products?status=Published')
  await waitFor("document.querySelector('.catalog-own-card')")
  await click('.catalog-own-actions > button:first-child')
  await waitFor("document.querySelector('.catalog-editor[open]')")
  for (const width of [1440, 375, 320]) await screenshot(width, `catalog-editor-${width}-en`)
  await click('.catalog-editor-actions > button:first-child')
  await waitFor("!document.querySelector('dialog[open]')")
  await click('.catalog-own-actions > button:nth-child(2)')
  await waitFor("!document.querySelector('.catalog-own-card .profile-status.published')")
  await navigate(`/products/${productId}`)
  await waitFor("document.body.innerText.includes('This product is unpublished')")
  assert.deepEqual(exceptions, [])
  console.log('Catalog browser smoke passed: real API/SQL, import/edit/image/publish/unpublish, supplier products, filters, dirty dialog, vi/en, 320–1440px.')
} finally {
  socket?.close(); browser.kill()
}
