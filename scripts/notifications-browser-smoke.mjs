import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })
const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5176'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19461',
  `--user-data-dir=${root}/.local/chrome-notifications-qa`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19461/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
    await new Promise(r => setTimeout(r, 100))
  }
  const page = pages?.find(p => p.type === 'page'); assert.ok(page)
  socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0
  const pending = new Map(), exceptions = []
  socket.addEventListener('message', event => {
    const r = JSON.parse(event.data)
    if (r.method === 'Runtime.exceptionThrown') exceptions.push(r.params)
    const p = pending.get(r.id); if (!p) return
    clearTimeout(p.timer); pending.delete(r.id); r.error ? p.reject(new Error(JSON.stringify(r.error))) : p.resolve(r.result)
  })
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence, timer = setTimeout(() => reject(new Error(`Timeout ${method}`)), 15000)
      pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }))
    })
  }
  async function evaluate(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails))
    return r.result.value
  }
  async function waitFor(expression) {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(`Boolean(${expression})`)) return
      await new Promise(r => setTimeout(r, 100))
    }
    throw new Error(`Condition failed: ${expression}; ${await evaluate('document.body.innerText.slice(0,1400)')}`)
  }
  async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); await new Promise(r => setTimeout(r, 100)) }
  async function navigate(path) { await send('Page.navigate', { url: origin + path }); await waitFor(`location.pathname === ${JSON.stringify(path.split('?')[0])} && document.querySelector('.notification-bell')`) }
  async function screenshot(width, name) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await new Promise(r => setTimeout(r, 150))
    const size = await evaluate(`({width:innerWidth,scroll:document.documentElement.scrollWidth,panel:document.querySelector('.notification-popover').getBoundingClientRect().toJSON()})`)
    assert.ok(size.scroll <= width, `No page overflow: ${JSON.stringify(size)}`)
    assert.ok(size.panel.x >= 0 && size.panel.right <= width && size.panel.bottom <= 900, `Panel fits: ${JSON.stringify(size)}`)
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(`${root}/.local/${name}.png`, Buffer.from(shot.data, 'base64'))
  }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Storage.clearDataForOrigin', { origin, storageTypes: 'local_storage' })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const original=fetch.bind(window), json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}});
    const role=localStorage.getItem('notification.role')||'Seller';
    const user={id:role.toLowerCase(),displayName:'VYGO QA',email:'qa@vygo.test',roles:[role]};
    const rows=()=>JSON.parse(localStorage.getItem('notification.rows.'+role)||JSON.stringify([
      {id:'one',rfqId:'rfq-one',documentId:null,title:'RFQ Submit · 3',isBuyer:role==='Buyer',createdAt:new Date().toISOString(),readAt:null},
      {id:'two',rfqId:null,documentId:'quote-two',title:'Quotation SendQuote · 2',isBuyer:role==='Buyer',createdAt:new Date().toISOString(),readAt:null},
      {id:'three',rfqId:null,documentId:null,title:'Chính sách phí sàn / Commission policy · 5%',isBuyer:false,createdAt:new Date().toISOString(),readAt:new Date().toISOString()}
    ]));
    const save=r=>localStorage.setItem('notification.rows.'+role,JSON.stringify(r));
    window.fetch=async(input,init={})=>{
      const p=new URL(typeof input==='string'?input:input.url,location.origin).pathname;
      if(!p.startsWith('/api/'))return original(input,init);
      if(p.endsWith('/csrf'))return json({token:'qa'});
      if(p.endsWith('/refresh'))return json({accessToken:'qa',expiresAt:'2099-01-01',user});
      if(p==='/api/v1/onboarding')return json([{role,completed:true,version:'1',draft:{step:3,profile:{companyName:'QA'},company:{companyName:'QA'},products:[],certificates:[]}}]);
      if(p.includes('/operations/notices')){
        if(window.notificationFail)return json({},503);
        let r=rows();
        if(init.method==='DELETE')r=r.filter(n=>!p.endsWith('/'+n.id));
        if(init.method==='POST')r=r.map(n=>p.endsWith('/read-all')||p.endsWith('/'+n.id+'/read')?{...n,readAt:n.readAt||new Date().toISOString()}:n);
        save(r);return json(r);
      }
      if(p.startsWith('/api/v1/rfqs/'))return json({},404);
      if(p.startsWith('/api/v1/admin/marketplace/orders/'))return json({},404);
      if(p==='/api/v1/rfqs')return json({items:[],totalCount:0,totalPages:1});
      if(p.includes('/operations/settings/'))return json({requireApproval:false});
      if(p.includes('/commission-policies')||p.includes('/statements/'))return json([]);
      if(p==='/api/v1/marketplace/commission-payments')return json([]);
      return json({});
    };
  })()` })
  await navigate('/seller/requests')
  await waitFor(`document.querySelector('.notification-badge')?.textContent === '2'`)
  await click('.notification-bell')
  await waitFor(`document.querySelector('.notification-popover:popover-open')`)
  await waitFor(`document.querySelectorAll('.notification-item').length === 3`)
  assert.match(await evaluate(`document.querySelector('.notification-message').textContent`), /Yêu cầu báo giá/)
  await screenshot(1440, 'notifications-seller-desktop')
  await screenshot(390, 'notifications-seller-mobile')
  assert.equal(await evaluate(`document.querySelectorAll('.notification-read').length`), 0)
  await click('.notification-message')
  await waitFor(`location.pathname === '/seller/requests/rfq-one'`)
  await navigate('/seller/requests')
  await click('.notification-bell')
  await waitFor(`document.querySelector('.notification-badge')?.textContent === '1'`)
  await click('.notification-item .notification-icon')
  await waitFor(`document.querySelectorAll('.notification-item').length === 2`)
  await click('.notification-tools > button')
  await waitFor(`!document.querySelector('.notification-badge')`)
  await click('.notification-tools > div button:nth-child(2)')
  await waitFor(`document.querySelectorAll('.notification-item').length === 0`)
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await waitFor(`!document.querySelector('.notification-popover:popover-open')`)
  await navigate('/seller/commissions')
  assert.ok(!await evaluate(`document.querySelector('.sales-page').textContent.includes('Thông báo trên sàn')`))
  await evaluate(`localStorage.setItem('notification.role','Buyer')`)
  await navigate('/buyer/requests')
  await waitFor(`document.querySelector('.notification-badge')?.textContent === '2'`)
  await click('.notification-bell')
  await screenshot(1440, 'notifications-buyer-desktop')
  await click('.notification-message')
  await waitFor(`location.pathname === '/buyer/requests/rfq-one'`)
  await click('.notification-bell')
  await waitFor(`document.querySelector('.notification-badge')?.textContent === '1'`)
  await evaluate(`window.notificationFail=true`)
  await click('.notification-item.is-unread .notification-message')
  await waitFor(`document.querySelector('.notification-error')`)
  assert.equal(await evaluate(`document.querySelector('.notification-badge').textContent`), '1')
  await evaluate(`window.notificationFail=false`)
  await click('.notification-error button')
  await waitFor(`!document.querySelector('.notification-error')`)
  await click('.notification-item .notification-icon')
  await waitFor(`document.querySelectorAll('.notification-item').length === 2`)
  await navigate('/buyer/requests')
  await click('.notification-bell')
  await waitFor(`document.querySelectorAll('.notification-item').length === 2`)
  await screenshot(360, 'notifications-buyer-mobile')
  assert.deepEqual(exceptions, [])
  await evaluate(`localStorage.setItem('notification.role','Admin');localStorage.setItem('notification.rows.Admin',JSON.stringify([{id:'commission-notice',documentId:'commission-order',title:'Yêu cầu xác nhận thanh toán hoa hồng / Commission payment awaiting confirmation · ORD-001',isBuyer:false,createdAt:new Date().toISOString(),readAt:null}]))`)
  await navigate('/admin/account')
  await click('.notification-bell')
  await waitFor(`document.querySelector('.notification-message')?.textContent.includes('hoa hồng')`)
  await click('.notification-message')
  await waitFor(`location.pathname === '/admin/orders/commission-order'`)
  console.log('PASS: seller/buyer/admin header, commission review notification route, read, read all, delete, persistence, navigation, errors, Escape and desktop/mobile layout')
} finally { socket?.close(); browser.kill() }
