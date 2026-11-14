import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5175'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19445', `--user-data-dir=${root}/.local/chrome-sales-settlement-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19445/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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
    const original=fetch.bind(window),json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}}),now=()=>new Date().toISOString();
    const user=()=>JSON.parse(sessionStorage.getItem('sales.user')||'null');
    const line=(id,qty=10)=>({id,sourceLineId:null,productId:null,name:'Coffee '+id,unit:'tons',specifications:'Grade A',lot:'',warehouse:'',quantity:qty,acceptedQuantity:0,rejectedQuantity:0,unitPrice:1000,discountRate:0,taxTreatment:'NotDeclared',taxRate:0,net:qty*1000,tax:0,total:qty*1000,discount:0,delivered:0,issued:0,received:0,accepted:0,invoiced:0,reserved:0});
    const doc=(id,kind,state='Confirmed',qty=10)=>({id,kind,state,number:kind.slice(0,3).toUpperCase()+'-'+id,organizationId:'seller',buyerId:'buyer',rfqId:'rfq',rootId:id,sourceId:kind==='Order'?null:'order',revision:1,version:'1',buyerName:'QA Buyer',sellerName:'QA Seller',market:'Domestic',currency:'VND',validUntil:'2099-01-01T00:00:00Z',neededOn:null,destination:'Warehouse',incoterm:'',incotermPlace:'',paymentTerms:'On delivery',packaging:'Bags',notes:'',internalNotes:'PRIVATE',externalReference:'BANK-'+id,issuer:'Bank statement',documentDiscount:0,fee:0,feeTaxRate:0,total:qty*1000,paidAmount:0,paid:0,outstanding:qty*1000,approvalMode:'Sequential',createdAt:now(),updatedAt:now(),lines:[line(id+'-line',qty)],events:[],approvals:[],holds:[],files:[],allowedActions:[]});
    if(!localStorage.getItem('settlement.docs')){
      const order=doc('order','Order','Accepted');order.allowedActions=['Finalize','Close','Message'];
      const advance=doc('advance','Advance');advance.paidAmount=3000;advance.total=0;advance.unallocated=3000;advance.lines=[];advance.allocations=[];advance.allowedActions=['Allocate','Create:Refund','Message'];
      const ia=doc('ia','Invoice','Confirmed',6),ib=doc('ib','Invoice','Confirmed',4);ia.allowedActions=['Create:Payment','Create:Credit'];ib.allowedActions=ia.allowedActions;
      const qa=doc('qa','Quotation','Accepted',5),qb=doc('qb','Quotation','Accepted',4);qa.sourceId=null;qb.sourceId=null;qa.allowedActions=['Create:Order'];qb.allowedActions=['Create:Order'];
      localStorage.setItem('settlement.docs',JSON.stringify([order,advance,ia,ib,qa,qb]));
    }
    const rows=()=>JSON.parse(localStorage.getItem('settlement.docs')),save=x=>localStorage.setItem('settlement.docs',JSON.stringify(x));
    window.fetch=async(input,init={})=>{
      const url=new URL(typeof input==='string'?input:input.url,location.origin),p=url.pathname;
      if(!p.startsWith('/api/'))return original(input,init);
      if(p.endsWith('/csrf'))return json({token:'qa'});
      if(p.endsWith('/commission-policies'))return json([]);
      if(p.endsWith('/commission'))return json({currency:'VND',rate:null,actualCollected:0,charge:0,paid:0,outstanding:0,sellerCredit:0,entries:[],receipts:[]});
      if(p.endsWith('/refresh'))return user()?json({accessToken:'qa',expiresAt:'2099-01-01',user:user()}):json({},401);
      if(p.includes('/workspaces/'))return json({});
      if(p==='/api/v1/onboarding')return json([{role:user().roles[0],completed:true,version:'1',draft:{step:3,company:{companyName:'QA Seller'},products:[],certificates:[],profile:{companyName:'QA Buyer'}}}]);
      if(p==='/api/v1/sales/team')return json([{organizationId:'seller',userId:'seller',name:'QA Seller',role:'Owner',accepted:true,active:true}]);
      if(p==='/api/v1/sales/documents'&&init.method==='POST'){
        const b=JSON.parse(init.body);localStorage.setItem('settlement.saved',JSON.stringify(b));const d={...doc('new-'+b.kind,b.kind,'Draft'),...b,isBuyer:user().roles.includes('Buyer'),lines:b.lines.map((l,i)=>({...line('new-'+i),...l,id:'new-'+i})),allocations:b.allocations||[]};const all=rows();all.push(d);save(all);return json(d);
      }
      if(p.startsWith('/api/v1/sales/documents/')){
        const all=rows(),id=p.split('/')[5],d=all.find(d=>d.id===id);if(!d)return json({errorCode:'SALES_NOT_FOUND'},404);d.isBuyer=user().roles.includes('Buyer');
        if(p.endsWith('/compatible-quotes'))return json([all.find(d=>d.id==='qb')]);
        if(p.endsWith('/source-lines'))return json(d.lines.map(l=>({lineId:l.id,available:d.kind==='Order'?3:l.quantity})));
        if(p.endsWith('/settlement-options'))return json(all.filter(d=>d.kind==='Invoice').map(d=>({id:d.id,number:d.number,kind:d.kind,total:d.total,available:d.total})));
        if(p.endsWith('/flow'))return json({orderId:'order',completedAt:all[0].completedAt||null,canManageCases:true,documents:all.filter(d=>!['Quotation'].includes(d.kind)),lines:[{lineId:'order-line',name:'Coffee',unit:'tons',ordered:10,shipped:10,received:10,accepted:10,returned:0,closed:0,invoiced:10}],completionBlockers:localStorage.getItem('settlement.ready')?[]:['OUTSTANDING_BALANCE','UNALLOCATED_FUNDS'],cases:JSON.parse(localStorage.getItem('settlement.cases')||'[]'),invoiced:10000,credited:0,paid:localStorage.getItem('settlement.ready')?10000:0,outstanding:localStorage.getItem('settlement.ready')?0:10000,unallocated:all.find(d=>d.id==='advance').unallocated});
        if(p.endsWith('/allocations')){
          const b=JSON.parse(init.body);localStorage.setItem('settlement.allocation',JSON.stringify(b));const previous=localStorage.getItem('settlement.allocationKey');
          if(previous===b.requestKey)return json(d);
          d.allocations=b.allocations;d.unallocated=3000-b.allocations.reduce((n,a)=>n+a.amount,0);d.version=String(+d.version+1);save(all);localStorage.setItem('settlement.allocationKey',b.requestKey);
          if(localStorage.getItem('settlement.fail'))return json({errorCode:'REQUEST_CHANGED'},409);return json(d);
        }
        if(p.endsWith('/cases')){
          const b=JSON.parse(init.body),cases=JSON.parse(localStorage.getItem('settlement.cases')||'[]');
          if(b.action==='Open')cases.push({id:'case1',state:'Open',reason:b.message,resolution:'',proposedByBuyer:false,allowedActions:['Propose'],createdAt:now()});
          else{const c=cases[0];c.state=b.action==='Accept'?'Resolved':'Proposed';c.resolution=b.message;c.allowedActions=b.action==='Accept'?[]:['Accept','Reject'];}
          localStorage.setItem('settlement.cases',JSON.stringify(cases));d.version=String(+d.version+1);save(all);return json(d);
        }
        if(p.endsWith('/actions')){
          const b=JSON.parse(init.body);if(b.action==='Finalize'){if(localStorage.getItem('settlement.consent')&&d.isBuyer){d.completedAt=now();d.state='Closed';d.allowedActions=['Message']}else localStorage.setItem('settlement.consent','seller')}
          d.version=String(+d.version+1);save(all);return json(d);
        }
        return json(d);
      }
      return json({});
    }
  })()` });
  await navigate('/');
  const seller={id:'seller',displayName:'QA Seller',companyName:'QA Seller',email:'s@example.test',roles:['Seller']};
  await evaluate(`localStorage.removeItem('settlement.docs');localStorage.removeItem('settlement.cases');localStorage.removeItem('settlement.consent');localStorage.removeItem('settlement.ready');localStorage.removeItem('settlement.allocationKey');localStorage.setItem('vygo.locale','en');sessionStorage.setItem('sales.user',JSON.stringify(${JSON.stringify(seller)}))`);
  const set=async(selector,value)=>await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing '+${JSON.stringify(selector)});const proto=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  const tab=async(label)=>{await evaluate(`Array.from(document.querySelectorAll('.sales-tabs button')).find(b=>b.textContent.includes(${JSON.stringify(label)})).click()`);await new Promise(r=>setTimeout(r,120))};
  await navigate('/seller/sales?source=qa&kind=Order');await waitFor(`document.querySelector('.sales-check input[type=checkbox]')`);
  await click('.sales-check input[type=checkbox]');await waitFor(`document.querySelectorAll('.sales-grid tbody tr').length===2`);
  await set('input[aria-label="quantity 1"]','2');
  await evaluate(`document.querySelector('.sales-document form').requestSubmit()`);await waitFor(`location.pathname.includes('new-Order')`);
  let saved=await evaluate(`JSON.parse(localStorage.getItem('settlement.saved'))`);assert.deepEqual(saved.additionalSourceIds,['qb']);assert.equal(saved.lines.length,2);assert.equal(saved.lines[0].quantity,2);
  await navigate('/seller/sales?source=order&kind=Delivery');await waitFor(`document.querySelector('input[aria-label="quantity 1"]')`);assert.equal(await evaluate(`document.querySelector('input[aria-label="quantity 1"]').value`),'3');
  await navigate('/seller/sales?source=ia&kind=Payment');await waitFor(`document.querySelector('.sales-allocations')`);
  await evaluate(`Array.from(document.querySelectorAll('.sales-header-fields label')).find(l=>l.textContent.includes('Declared payment')).querySelector('input').setAttribute('id','paid-input')`);await input('paid-input','10000');
  await evaluate(`Array.from(document.querySelectorAll('.sales-allocations button')).find(b=>b.textContent.includes('Add invoice')).click()`);
  await set('select[aria-label="Allocation invoice 2"]','ib');await set('input[aria-label="Allocation amount 2"]','4000');
  await evaluate(`document.querySelector('.sales-document form').requestSubmit()`);await waitFor(`location.pathname.includes('new-Payment')`);
  saved=await evaluate(`JSON.parse(localStorage.getItem('settlement.saved'))`);assert.equal(saved.paidAmount,10000);assert.equal(saved.allocations.length,2);assert.equal(saved.lines.length,0);
  await navigate('/seller/sales/advance');await waitFor('document.querySelector(".sales-menu")');await evaluate(`Array.from(document.querySelectorAll('.sales-menu button')).find(b=>b.textContent==='Advanced / Legacy records').click()`);await waitFor(`document.querySelector('.sales-toolbar')?.textContent.includes('Allocate')`);
  await evaluate(`Array.from(document.querySelectorAll('.sales-toolbar button')).find(b=>b.textContent==='Allocate').click()`);await waitFor(`document.querySelector('.sales-action-box .sales-allocations')`);
  await evaluate(`Array.from(document.querySelectorAll('.sales-action-box .sales-allocations button')).find(b=>b.textContent.includes('Add invoice')).click()`);
  await set('select[aria-label="Allocation invoice 1"]','ia');await set('input[aria-label="Allocation amount 1"]','3000');await click('.sales-action-box input[type=checkbox]');
  await evaluate(`localStorage.setItem('settlement.fail','1');document.querySelector('.sales-action-box form').requestSubmit()`);await waitFor(`document.querySelector('.sales-error')`);
  const key=await evaluate(`JSON.parse(localStorage.getItem('settlement.allocation')).requestKey`);
  await evaluate(`localStorage.removeItem('settlement.fail');document.querySelector('.sales-action-box form').requestSubmit()`);await waitFor(`!document.querySelector('.sales-action-box')`);
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('settlement.allocation')).requestKey`),key);
  await navigate('/seller/sales/order');await waitFor(`document.querySelector('.sales-tabs')`);await tab('Progress');await waitFor(`document.querySelector('.sales-flow li')`);
  assert.ok(await evaluate(`document.querySelector('.sales-flow').textContent.includes('Outstanding balance')`));
  for(const width of [1440,768,375,320])await screenshot(width,`sales-reconciliation-${width}`);
  await evaluate(`document.querySelector('.sales-flow .sales-grid').scrollIntoView({block:'center'})`);
  await new Promise(resolve=>setTimeout(resolve,200));
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.sales-flow td')).visibility`),'visible');
  const tableCapture=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  await writeFile(`${root}/.local/sales-reconciliation-table-320.png`,Buffer.from(tableCapture.data,'base64'));
  await evaluate(`Array.from(document.querySelectorAll('.sales-flow button')).find(b=>b.textContent==='Open a dispute').click()`);await set('.sales-flow textarea','Damaged coffee; return requested');
  await evaluate(`Array.from(document.querySelectorAll('.sales-flow .sales-action-box button')).find(b=>b.textContent==='Confirm action').click()`);await waitFor(`document.querySelector('.sales-case')?.textContent.includes('Damaged coffee')`);
  await evaluate(`Array.from(document.querySelectorAll('.sales-case button')).find(b=>b.textContent==='Propose resolution').click()`);await set('.sales-flow textarea','Return two tons and credit the invoice');
  await evaluate(`Array.from(document.querySelectorAll('.sales-flow .sales-action-box button')).find(b=>b.textContent==='Confirm action').click()`);await waitFor(`document.querySelector('.sales-case')?.textContent.includes('Return two tons')`);
  await evaluate(`localStorage.setItem('settlement.ready','1')`);await navigate('/seller/sales/order');await waitFor(`document.querySelector('.sales-toolbar')`);
  const finalize=async()=>{await evaluate(`Array.from(document.querySelectorAll('.sales-toolbar button')).find(b=>b.textContent==='Finalize').click()`);await set('.sales-action-box textarea','Goods and funds reconciled');await click('.sales-action-box input[type=checkbox]');await evaluate(`document.querySelector('.sales-action-box form').requestSubmit()`);await waitFor(`!document.querySelector('.sales-action-box')`)};
  await evaluate(`sessionStorage.setItem('sales.user',JSON.stringify({...${JSON.stringify(seller)},id:'buyer',roles:['Buyer']}))`);await navigate('/buyer/sales/order');await waitFor(`document.querySelector('.sales-tabs')`);await tab('Progress');await waitFor(`document.querySelector('.sales-case')`);
  await evaluate(`Array.from(document.querySelectorAll('.sales-case button')).find(b=>b.textContent==='Accept resolution').click()`);await set('.sales-flow textarea','Agree to documented return and credit');
  await evaluate(`Array.from(document.querySelectorAll('.sales-flow .sales-action-box button')).find(b=>b.textContent==='Confirm action').click()`);await waitFor(`document.querySelector('.sales-case')?.textContent.includes('Resolved')`);
  await evaluate(`sessionStorage.setItem('sales.user',JSON.stringify(${JSON.stringify(seller)}))`);await navigate('/seller/sales/order');await waitFor(`document.querySelector('.sales-toolbar')`);
  await finalize();assert.equal(await evaluate(`JSON.parse(localStorage.getItem('settlement.docs'))[0].completedAt||null`),null);
  await evaluate(`sessionStorage.setItem('sales.user',JSON.stringify({...${JSON.stringify(seller)},id:'buyer',roles:['Buyer']}))`);await navigate('/buyer/sales/order');await waitFor(`document.querySelector('.sales-toolbar')`);
  await finalize();await waitFor(`document.querySelector('.sales-header-fields')?.textContent.includes('Transaction completed')`);
  await evaluate(`Array.from(document.querySelectorAll('.language-switch button')).find(b=>b.getAttribute('aria-label')!=='English').click()`);await waitFor(`document.documentElement.lang==='vi'`);await screenshot(320,'sales-reconciliation-completed-vi-320');
  assert.equal(exceptions.length,0,JSON.stringify(exceptions));
  console.log('PASS merged quotation sources, remaining quantity, multi-invoice payment, deposit allocation retry, reconciliation, disputes, bilateral completion, VI/EN, responsive widths, zero JS exceptions');
  await send('Browser.close').catch(()=>{});
} finally { socket?.close(); if(browser.exitCode===null)browser.kill() }
