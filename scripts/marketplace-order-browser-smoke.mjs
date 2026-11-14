import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5175'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19451', `--user-data-dir=${root}/.local/chrome-marketplace-v2-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19451/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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

  await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
    const original=fetch.bind(window),json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}}),now=()=>new Date().toISOString(),user=()=>JSON.parse(sessionStorage.getItem('v2.user')||'null');
    const line={id:'ql',sourceLineId:null,productId:null,name:'Coffee',unit:'tons',quantity:10,unitPrice:1000,discountRate:0,taxTreatment:'NotDeclared',taxRate:0,acceptedQuantity:0,rejectedQuantity:0,specifications:'Grade A',lot:'',warehouse:'',discount:0,net:10000,tax:0,total:10000,delivered:0,issued:0,received:0,accepted:0,invoiced:0,reserved:0};
    const base={id:'quote',kind:'Quotation',number:'QUO-001',organizationId:'seller',buyerId:'buyer',rfqId:'rfq',rootId:'quote',revision:1,version:'1',state:'Published',isBuyer:true,buyerName:'QA Buyer',sellerName:'QA Seller',market:'Domestic',currency:'VND',validUntil:'2099-01-01',destination:'Warehouse',paymentTerms:'On receipt',packaging:'Bags',notes:'',internalNotes:'',externalReference:'',issuer:'',fee:0,feeTaxRate:0,documentDiscount:0,paidAmount:0,paid:0,total:10000,neededOn:null,incoterm:'',incotermPlace:'',createdAt:now(),updatedAt:now(),lines:[line],events:[],approvals:[],holds:[],files:[],sources:[]};
    const docs=()=>JSON.parse(localStorage.getItem('v2.docs')||JSON.stringify([base])),save=rows=>localStorage.setItem('v2.docs',JSON.stringify(rows));
    const money=rows=>{const order=rows.find(d=>d.kind==='Order');if(!order)return null;const payments=rows.filter(d=>d.kind==='Payment'&&d.state==='Confirmed').reduce((n,d)=>n+d.paidAmount,0);return{expected:order.total,declaredPending:rows.filter(d=>d.kind==='Payment'&&d.state==='Draft').reduce((n,d)=>n+d.paidAmount,0),received:payments,refunded:0,netReceived:payments,outstanding:order.total-payments,overpaid:0,invoiceApplied:0}};
    const view=d=>{const seller=user()?.roles.includes('Seller');let actions=['Message'];if(d.kind==='Quotation')actions.push('Create:Order');else if(d.state==='Draft')actions.push('Edit',...(d.kind==='Order'?['PlaceOrder']:d.kind==='Receipt'?!seller?['Confirm']:[]:seller?['Confirm']:[]));else if(d.kind==='Order'&&d.state==='AwaitingSeller')actions.push(...seller?['ConfirmOrder','ProposeChange']:['Cancel']);else if(d.kind==='Order'&&d.state==='Accepted')actions.push('Create:Payment','Finalize',...seller?['Create:Delivery']:[]);else if(d.kind==='Delivery'&&d.state==='Confirmed'&&!seller)actions.push('Create:Receipt');return{...d,isBuyer:!seller,allowedActions:actions,money:d.kind==='Order'?money(docs()):null}};
    window.fetch=async(input,init={})=>{
      const url=new URL(typeof input==='string'?input:input.url,location.origin),p=url.pathname;if(!p.startsWith('/api/'))return original(input,init);
      if(p.endsWith('/csrf'))return json({token:'qa'});if(p.endsWith('/refresh'))return json({accessToken:'qa',expiresAt:'2099-01-01',user:user()});if(p.includes('/workspaces/'))return json({});
      if(p==='/api/v1/onboarding')return json([{role:user()?.roles[0],completed:true,version:'1',draft:{step:3,company:{companyName:'QA Seller'},products:[],certificates:[],profile:{companyName:'QA Buyer'}}}]);
      if(p==='/api/v1/sales/team')return json([]);
      if(p.includes('/operations/notices'))return json([{id:'notice',documentId:null,title:'Đối soát phí sàn / Commission statement',createdAt:now(),readAt:init.method==='POST'?now():null}]);
      if(p.includes('/operations/settings/')){if(init.method==='PUT')localStorage.setItem('v2.settings',init.body);return json({requireApproval:false})}
      if(p==='/api/v1/marketplace/operations/sellers')return json([{id:'seller',name:'QA Seller'}]);
      if(p.includes('/operations/statements')){
        let list=JSON.parse(localStorage.getItem('v2.statements')||'[]');
        if(init.method==='POST'&&!p.endsWith('/remind')){const b=JSON.parse(init.body);const r={...b,id:'statement',createdAt:now(),remindedAt:null,outstandingSnapshot:200,outstandingNow:200,lines:[{orderId:'new-Order',number:'ORD-001',openingCharge:0,periodCharge:200,totalCharge:200,paidToDate:0,due:200,credit:0}]};list=[r];localStorage.setItem('v2.statements',JSON.stringify(list));return json(r)}
        if(p.endsWith('/remind')){list[0].remindedAt=now();localStorage.setItem('v2.statements',JSON.stringify(list));return json(list[0])}return json(list);
      }
      if(p.endsWith('/commission-policies'))return json([{id:'policy',rate:5,terms:'Five percent of actual seller receipts net of refunds',acceptedAt:now()}]);
      if(p.endsWith('/commission'))return json({currency:'VND',rate:5,actualCollected:money(docs())?.netReceived||0,charge:(money(docs())?.netReceived||0)*.05,paid:0,outstanding:(money(docs())?.netReceived||0)*.05,sellerCredit:0,entries:[],receipts:[]});
      if(p==='/api/v1/sales/documents'&&init.method==='POST'){
        const b=JSON.parse(init.body),all=docs(),d={...base,...b,id:'new-'+b.kind,number:b.kind==='Order'?'ORD-001':b.kind+'-001',rootId:'new-'+b.kind,state:'Draft',version:'1',buyerPlacedOrder:b.kind==='Order',total:b.lines.reduce((n,l)=>n+l.quantity*l.unitPrice,0),lines:b.lines.map((l,i)=>({...line,...l,id:b.kind+'-line-'+i,total:l.quantity*l.unitPrice})),events:[]};all.push(d);save(all);return json(view(d));
      }
      if(p==='/api/v1/sales/documents')return json({items:docs().filter(d=>d.kind===url.searchParams.get('kind')).map(view),totalCount:1,totalPages:1,page:1});
      if(p.startsWith('/api/v1/sales/documents/')){
        const all=docs(),d=all.find(d=>d.id===p.split('/')[5]);if(!d)return json({errorCode:'SALES_NOT_FOUND'},404);
        if(p.endsWith('/source-lines'))return json(d.lines.map(l=>({lineId:l.id,available:l.quantity})));
        if(p.endsWith('/flow')){const order=all.find(d=>d.kind==='Order'),m=money(all),shipped=all.some(d=>d.kind==='Delivery'&&d.state==='Confirmed')?order.lines[0].quantity:0,received=all.some(d=>d.kind==='Receipt'&&d.state==='Confirmed')?shipped:0;return json({orderId:order.id,completedAt:order.completedAt||null,canManageCases:true,documents:all.filter(d=>d.kind!=='Quotation').map(view),lines:[{lineId:order.lines[0].id,name:'Coffee',unit:'tons',ordered:order.lines[0].quantity,shipped,received,accepted:received,returned:0,closed:0,invoiced:0}],completionBlockers:[...shipped!==order.lines[0].quantity?['UNFULFILLED_QUANTITY']:[],...received!==shipped?['RECEIPT_OR_INSPECTION_PENDING']:[],...m.outstanding>0?['OUTSTANDING_BALANCE']:[]],cases:[],invoiced:0,credited:0,paid:m.netReceived,outstanding:m.outstanding,unallocated:m.netReceived})}
        if(p.endsWith('/actions')){const b=JSON.parse(init.body);d.state={PlaceOrder:'AwaitingSeller',ConfirmOrder:'Accepted',Confirm:'Confirmed'}[b.action]||d.state;d.version=String(+d.version+1);d.events.push({actorId:user().id,action:b.action,message:b.message,createdAt:now()});if(b.action==='Finalize'){if(localStorage.getItem('v2.finalize')&&user().roles.includes('Seller')){d.completedAt=now();d.state='Closed'}else localStorage.setItem('v2.finalize','buyer')}save(all);return json(view(d))}
        return json(view(d));
      }
      return json({});
    };
  })()`});
  await navigate('/');const login=async role=>{await evaluate(`sessionStorage.setItem('v2.user',JSON.stringify({id:${JSON.stringify(role.toLowerCase())},displayName:${JSON.stringify(role)},email:'qa@test.test',roles:[${JSON.stringify(role)}]}))`)};
  await evaluate(`localStorage.removeItem('v2.docs');localStorage.removeItem('v2.finalize');localStorage.removeItem('v2.statements');localStorage.setItem('vygo.locale','en')`);await login('Buyer');
  await waitFor(`document.querySelector('.language-switch button[aria-label="English"]')`);
  await click('.language-switch button[aria-label="English"]'); await waitFor(`document.documentElement.lang==='en'`);
  const set=async(selector,value)=>await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing '+${JSON.stringify(selector)});const p=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  const toolbar=async label=>{await waitFor(`Array.from(document.querySelectorAll('.sales-toolbar button')).some(b=>b.textContent===${JSON.stringify(label)})`);await evaluate(`Array.from(document.querySelectorAll('.sales-toolbar button')).find(b=>b.textContent===${JSON.stringify(label)}).click()`)};
  const action=async label=>{await toolbar(label);await waitFor(`document.querySelector('.sales-action-box form')`);await set('.sales-action-box textarea','Reviewed order terms and evidence');await click('.sales-action-box input[type=checkbox]');await evaluate(`document.querySelector('.sales-action-box form').requestSubmit()`);await waitFor(`!document.querySelector('.sales-action-box')`)};
  const saveDraft=async kind=>{await evaluate(`document.querySelector('.sales-document form').requestSubmit()`);await waitFor(`location.pathname.endsWith('new-${kind}')&&!document.querySelector('.sales-footer-actions')`);await new Promise(r=>setTimeout(r,250));await waitFor(`document.querySelector('.sales-document h2')`)};
  await navigate('/buyer/rfqs/new?kind=Sample');await waitFor(`document.body.textContent.includes('Sample requests retired')`);
  await navigate('/buyer/sales/quote');await toolbar('Place order from quote');await waitFor(`document.querySelector('input[aria-label="quantity 1"]')`);await set('input[aria-label="quantity 1"]','4');
  assert.equal(await evaluate(`document.querySelector('input[aria-label="unitPrice 1"]').readOnly`),true);await saveDraft('Order');await action('Place order');await waitFor(`document.querySelector('.sales-header-fields').textContent.includes('Awaiting seller confirmation')`);
  await login('Seller');await navigate('/seller/sales/new-Order');await action('Confirm order');
  await toolbar('Create Delivery');await waitFor(`document.querySelector('input[aria-label="quantity 1"]')`);await saveDraft('Delivery');await action('Confirm');
  await login('Buyer');await navigate('/buyer/sales/new-Delivery');await toolbar('Create Goods receipt');await waitFor(`document.querySelector('input[aria-label="acceptedQuantity"]')`);await saveDraft('Receipt');await action('Confirm');
  await navigate('/buyer/sales/new-Order');await toolbar('Create Payment');await waitFor(`Array.from(document.querySelectorAll('.sales-header-fields label')).some(e=>e.textContent.includes('Declared payment'))`);assert.equal(await evaluate(`document.querySelectorAll('.sales-allocations').length`),0);
  assert.ok(await evaluate(`Array.from(document.querySelectorAll('.sales-header-fields input')).some(e=>e.value==='4000')`));await saveDraft('Payment');
  await login('Seller');await navigate('/seller/sales/new-Payment');await action('Confirm');
  await login('Buyer');await navigate('/buyer/sales/new-Order');await waitFor(`document.querySelector('.order-timeline li')`);assert.equal(await evaluate(`document.querySelectorAll('a[href="/buyer/samples"]').length`),0);
  for(const width of [1440,768,375,320])await screenshot(width,`marketplace-v2-order-${width}`);
  await action('Finalize');await login('Seller');await navigate('/seller/sales/new-Order');await action('Finalize');await waitFor(`document.querySelector('.sales-header-fields').textContent.includes('Transaction completed')`);
  await login('Admin');await navigate('/admin/commissions');await waitFor(`document.querySelector('.sales-filters select')`);await set('.sales-filters select','seller');await waitFor(`document.body.textContent.includes('Create statement')`);
  await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Create statement').click()`);await waitFor(`document.body.textContent.includes('Current balance of included orders')`);
  await evaluate(`Array.from(document.querySelectorAll('.sales-case')).find(e=>e.tagName==='DETAILS').open=true`);await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Send in-app reminder').click()`);await waitFor(`document.body.textContent.includes('Last reminder:')`);
  for(const width of [1440,375,320])await screenshot(width,`marketplace-v2-statements-${width}`);
  await login('Seller');await navigate('/seller/commissions');await waitFor(`document.body.textContent.includes('Accepted')`);await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Save approval settings').click()`);await waitFor(`localStorage.getItem('v2.settings')`);assert.equal(await evaluate(`JSON.parse(localStorage.getItem('v2.settings')).requireApproval`),false);
  await evaluate(`Array.from(document.querySelectorAll('.language-switch button')).find(b=>b.getAttribute('aria-label')!=='English').click()`);await waitFor(`document.documentElement.lang==='vi'`);await screenshot(320,'marketplace-v2-statements-vi-320');
  assert.equal(exceptions.length,0,JSON.stringify(exceptions));console.log('PASS retired sample entry, Buyer quote-to-order, locked price, Seller confirmation, delivery/receipt, direct order payment without invoice, timeline, bilateral completion, Admin statements/reminders, Seller settings, VI/EN, 320/375/768/1440px, zero JS exceptions');
  await send('Browser.close').catch(()=>{});
}finally{socket?.close();if(browser.exitCode===null)browser.kill()}
