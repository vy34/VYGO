import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5175'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19459', `--user-data-dir=${root}/.local/chrome-order-guidance-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19459/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  const target = pages?.find(p => p.type === 'page')
  assert.ok(target, 'Chrome is available')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0
  const pending = new Map(), exceptions = []
  socket.addEventListener('message', event => {
    const response = JSON.parse(event.data)
    if (response.method === 'Runtime.exceptionThrown') exceptions.push(response.params)
    const entry = pending.get(response.id)
    if (!entry) return
    clearTimeout(entry.timer); pending.delete(response.id)
    response.error ? entry.reject(new Error(JSON.stringify(response.error))) : entry.resolve(response.result)
  })
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)) }, 15000)
      pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }))
    })
  }
  async function evaluate(expression) {
    const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails))
    return response.result.value
  }
  async function waitFor(expression) {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(`Boolean(${expression})`)) return
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new Error(`Condition failed: ${expression}; URL: ${await evaluate('location.href')}; text: ${await evaluate('document.body.innerText.slice(-1200)')}`)
  }
  async function input(id, value) {
    await evaluate(`(() => {const e=document.getElementById(${JSON.stringify(id)});if(!e)throw new Error('Missing '+${JSON.stringify(id)});const prototype=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`)
  }
  async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); await new Promise(resolve => setTimeout(resolve, 90)) }
  async function navigate(path) {
    const previous = await evaluate('performance.timeOrigin')
    await send('Page.navigate', { url: origin + path })
    await waitFor(`performance.timeOrigin !== ${previous} && document.readyState === 'complete'`)
  }
  async function reload() {
    const previous = await evaluate('performance.timeOrigin')
    await send('Page.reload')
    await waitFor(`performance.timeOrigin !== ${previous} && document.readyState === 'complete'`)
  }
  async function step(index) { await waitFor(`document.querySelector('.seller-step-badge')?.textContent.includes('${index} / 4')`) }
  async function next(index) { await click('.seller-actions .seller-primary'); await step(index) }
  async function screenshot(width, name) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await evaluate('scrollTo(0,0);document.querySelector("dialog[open]")?.scrollTo(0,0)')
    await new Promise(resolve => setTimeout(resolve, 130))
    const size = await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth,dialog:document.querySelector("dialog[open]")?{width:document.querySelector("dialog").clientWidth,scroll:document.querySelector("dialog").scrollWidth}:null})')
    assert.equal(size.width, width)
    assert.ok(size.scroll <= width, JSON.stringify(size))
    if (size.dialog) assert.ok(size.dialog.scroll <= size.dialog.width, JSON.stringify(size))
    const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
    await writeFile(`${root}/.local/${name}.png`, Buffer.from(image.data, 'base64'))
  }
  async function chooseFile(selector, name = 'ERC.pdf', type = 'application/pdf', large = false) {
    const photo = type.startsWith('image/') ? await readFile(`${root}/VYGO_FE/public/images/connection/rice.jpg`, 'base64') : ''
    await evaluate(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); const transfer=new DataTransfer(); transfer.items.add(new File([${large ? 'new Uint8Array(16*1024*1024)' : photo ? `Uint8Array.from(atob(${JSON.stringify(photo)}),c=>c.charCodeAt(0))` : "'%PDF-1.4 QA file'"}],${JSON.stringify(name)},{type:${JSON.stringify(type)}}));e.files=transfer.files;e.dispatchEvent(new Event('change',{bubbles:true})); })()`)
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  await send('Page.enable'); await send('Runtime.enable')

  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const original = fetch.bind(window), json = data => new Response(JSON.stringify(data), {headers:{'Content-Type':'application/json'}});
    const now = new Date().toISOString(), seller = () => sessionStorage.getItem('qa.role') === 'Seller';
    const line = {id:'line',name:'Coffee',unit:'tons',quantity:10,unitPrice:1000,total:10000,net:10000,tax:0,discount:0,discountRate:0,taxRate:0,taxTreatment:'NotDeclared',specifications:'',accepted:0,delivered:4,issued:0,received:0,invoiced:0,reserved:0,closedQuantity:0};
    const task = (code,party,action,canAct,extra={}) => ({code,responsibleParty:party,action,canAct,documentId:'order',documentNumber:'ORD-QA',amount:null,item:null,quantity:null,unit:null,...extra});
    const documents = () => {
      const shipping=task('UNFULFILLED_QUANTITY','Seller','Create:Delivery',seller(),{item:'Coffee',quantity:6,unit:'tons'});
      const payment=task('PAYMENT_CONFIRMATION','Seller','ViewDocument',seller(),{documentId:'payment',documentNumber:'PAY-QA',amount:4000});
      const balance=task('OUTSTANDING_BALANCE','Buyer','ViewProgress',false,{amount:10000});
      const base={organizationId:'seller',buyerId:'buyer',rfqId:'rfq',rootId:'order',sourceId:null,revision:1,version:'1',state:'Accepted',isBuyer:!seller(),buyerName:'QA Buyer',sellerName:'QA Seller',market:'Domestic',currency:'VND',validUntil:'2099-01-01',destination:'Warehouse',paymentTerms:'On receipt',packaging:'',notes:'',internalNotes:'',externalReference:'',issuer:'',fee:0,feeTaxRate:0,documentDiscount:0,paidAmount:0,paid:0,total:10000,neededOn:null,incoterm:'',incotermPlace:'',createdAt:now,updatedAt:now,lines:[line],events:[],approvals:[],holds:[],files:[],sources:[]};
      return [{...base,id:'order',number:'ORD-QA',kind:'Order',workflowStatus:'AwaitingPaymentConfirmation',allowedActions:seller()?['Create:Delivery','Finalize']:['Create:Payment','Finalize'],guidance:{stage:'Payment',tasks:[payment,shipping,balance],completionBlockers:[payment,shipping,balance]},money:{expected:10000,declaredPending:4000,received:0,refunded:0,netReceived:0,outstanding:10000,overpaid:0,invoiceApplied:0}},
        {...base,id:'payment',number:'PAY-QA',kind:'Payment',sourceId:'order',state:'Approved',paidAmount:4000,paymentSource:'UserRecorded',allowedActions:seller()?['Confirm']:[],lines:[],files:[{id:'proof',name:'proof.pdf',shared:true}]}];
    };
    window.fetch=async(input,init={})=>{
      const u=new URL(typeof input==='string'?input:input.url,location.origin),p=u.pathname;
      if(!p.startsWith('/api/'))return original(input,init);
      if(p.endsWith('/csrf'))return json({token:'qa'});
      if(p.endsWith('/refresh'))return json({accessToken:'qa',expiresAt:'2099-01-01',user:{id:seller()?'seller':'buyer',displayName:'QA',email:'qa@test.test',roles:[seller()?'Seller':'Buyer']}});
      if(p==='/api/v1/onboarding')return json([{role:seller()?'Seller':'Buyer',completed:true,version:'1',draft:{step:3,company:{companyName:'QA'},products:[],certificates:[],profile:{companyName:'QA'}}}]);
      if(p.includes('/workspaces/'))return json({});
      if(p.endsWith('/flow'))return json({orderId:'order',completedAt:null,canManageCases:true,documents:documents(),lines:[{lineId:'line',name:'Coffee',unit:'tons',ordered:10,shipped:4,received:0,accepted:0,returned:0,closed:0,invoiced:0}],completionBlockers:['UNFULFILLED_QUANTITY','OUTSTANDING_BALANCE','PENDING_DOCUMENTS'],cases:[],invoiced:0,credited:0,paid:0,outstanding:10000,unallocated:0});
      if(p==='/api/v1/sales/documents')return json({items:[documents()[0]],totalCount:1,totalPages:1,page:1});
      if(p.endsWith('/order'))return json(documents()[0]);
      if(p.endsWith('/payment'))return json(documents()[1]);
      return json([]);
    };
  })()` });
  await navigate('/');
  await evaluate(`localStorage.setItem('vygo.locale','en');sessionStorage.setItem('qa.role','Buyer')`);
  await navigate('/buyer/sales?kind=Order');
  await waitFor(`document.querySelector('.marketplace-next-step')`);
  assert.ok(await evaluate(`document.querySelector('.marketplace-next-step').textContent.includes('Seller')`));
  await navigate('/buyer/sales/order');
  await waitFor(`document.querySelector('.order-guidance')`);
  assert.ok(await evaluate(`document.querySelector('.order-guidance').textContent.includes('6 tons')`));
  assert.ok(await evaluate(`document.querySelector('.order-guidance').textContent.includes('4,000')`));
  assert.equal(await evaluate(`document.querySelectorAll('.order-guidance a[href="/buyer/sales/payment"]').length`),1);
  await click('.order-guidance summary');
  assert.ok(await evaluate(`document.querySelector('.order-guidance details').open`));
  for (const width of [1440,768,375,320]) await screenshot(width, 'order-guidance-en-'+width);
  await click('.order-guidance a[href="/buyer/sales/payment"]');
  await waitFor(`document.querySelector('.sales-header-fields').textContent.includes('User recorded')`);
  assert.ok(await evaluate(`document.querySelector('.sales-header-fields').textContent.includes('Awaiting seller confirmation')`));
  await evaluate(`sessionStorage.setItem('qa.role','Seller')`);
  await navigate('/seller/sales/order');
  await waitFor(`document.querySelector('.order-guidance')`);
  await click('.sales-document > .sales-toolbar button[data-tone="primary"]');
  await waitFor(`location.pathname==='/seller/sales/payment'`);
  await waitFor(`document.querySelector('.sales-header-fields').textContent.includes('User recorded')`);
  await navigate('/seller/sales/order');
  await waitFor(`document.querySelector('.order-guidance')`);
  await evaluate(`Array.from(document.querySelectorAll('.language-switch button')).find(b=>b.getAttribute('aria-label')!=='English').click()`);
  await waitFor(`document.documentElement.lang==='vi'`);
  assert.ok(await evaluate(`document.querySelector('.order-guidance').textContent.includes('Người bán')`));
  await screenshot(320,'order-guidance-vi-320');
  assert.ok(await evaluate(`(() => { const button=document.querySelector('.sales-document > .sales-toolbar button[data-tone="primary"]');const r=button.getBoundingClientRect();return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); })()`), 'Mobile primary action remains visible above sticky fields');
  assert.equal(exceptions.length,0,JSON.stringify(exceptions));
  console.log('PASS list/detail next steps, concrete blockers, payment evidence link, seller action, manual payment source, VI/EN and 320/375/768/1440px; zero JS exceptions');
  await send('Browser.close').catch(()=>{});
} finally { socket?.close(); if(browser.exitCode===null)browser.kill() }

