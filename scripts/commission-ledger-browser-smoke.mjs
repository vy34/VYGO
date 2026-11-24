import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5174'
await mkdir(`${root}/.local`, { recursive: true })
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19482',
  `--user-data-dir=${root}/.local/chrome-commission-outstanding-qa`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let target
  for (let i = 0; i < 70 && !target; i++) {
    try { target = (await fetch('http://127.0.0.1:19482/json').then(r => r.json())).find(p => p.type === 'page') } catch {}
    if (!target) await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(target, 'Chrome is available')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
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
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  async function waitFor(expression) {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(`Boolean(${expression})`)) return
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new Error(`Condition failed: ${expression}; ${await evaluate('document.body.innerText.slice(-1600)')}`)
  }
  async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); await new Promise(resolve => setTimeout(resolve, 90)) }
  async function input(selector, value) {
    await evaluate(`(() => {const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(e instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`)
  }
  async function navigate(path) {
    const previous = await evaluate('performance.timeOrigin')
    await send('Page.navigate', { url: origin + path })
    await waitFor(`performance.timeOrigin !== ${previous} && document.readyState === 'complete'`)
  }
  async function screenshot(width, name) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await evaluate('scrollTo(0,0);document.querySelector("dialog[open]")?.scrollTo(0,0)')
    await new Promise(resolve => setTimeout(resolve, 130))
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `No page overflow at ${width}px`)
    assert.ok(await evaluate('!document.querySelector("dialog[open]") || document.querySelector("dialog[open]").scrollWidth <= document.querySelector("dialog[open]").clientWidth'), 'No modal overflow')
    const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
    await writeFile(`${root}/.local/${name}.png`, Buffer.from(result.data, 'base64'))
  }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: 'https://img.vietqr.io/*', requestStage: 'Request' }] })
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (message.method === 'Fetch.requestPaused') void send('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: 'image/svg+xml' }],
      body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="776"><rect width="600" height="776" fill="white"/><text x="30" y="110">Commission QR test fixture</text></svg>').toString('base64') })
  })

  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const original=fetch.bind(window),json=data=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
    const value=key=>sessionStorage.getItem('commission.qa.'+key);
    const bank={currency:'VND',bankName:'MBBank',accountNumber:'123456789',accountHolder:'VYGO',version:'bank-version'};
    const payment=(order,id,amount,state)=>({id,orderId:order,orderNumber:'ORD-'+order.toUpperCase(),sellerId:'seller',sellerName:'QA Seller',amount,currency:'VND',reference:'FEE-'+id,bankName:bank.bankName,accountNumber:bank.accountNumber,accountHolder:bank.accountHolder,transferMemo:'VYGO HH ORD-'+order.toUpperCase(),state,reviewNote:'',createdAt:'2026-11-20T00:00:00Z',reviewedAt:state==='Confirmed'?'2026-11-21T00:00:00Z':null,files:[]});
    const history=()=>[payment('partial','partial-1',200,'Confirmed'),payment('partial','partial-2',200,'Confirmed'),payment('settled','settled',100,'Confirmed'),...(value('submitted')?[payment('unpaid','submitted',Number(value('balance')||1000),value('confirmed')?'Confirmed':'Pending')]:[]),...(value('role')==='Admin'?[payment('pending','pending-proof',1000,value('pendingReviewed')?'Confirmed':'Pending')]:[])];
    const orders=()=>value('empty')?[]:[
      ['unpaid',value('confirmed')?'Settled':value('submitted')||value('pendingRace')?'Pending':'Unpaid',Number(value('balance')||1000),value('confirmed')?Number(value('balance')||1000):0,'VND'],
      ['partial','PartiallyPaid',1000,400,'VND'],['pending',value('pendingReviewed')?'Settled':'Pending',1000,value('pendingReviewed')?1000:0,'VND'],['policy','AwaitingPolicy',null,0,'VND'],['settled','Settled',100,100,'USD'],
      ...(value('many')?Array.from({length:16},(_,i)=>['extra-'+(i+1),'Unpaid',2000+i,0,'VND']):[]),
    ].map(([orderId,state,charge,paid,currency])=>({orderId,orderNumber:'ORD-'+orderId.toUpperCase(),sellerId:'seller-'+orderId,sellerName:'QA Seller '+orderId,buyerName:'Buyer '+orderId,state,charge,paid,outstanding:charge==null?null:Math.max(0,charge-paid),currency,completedAt:'2026-11-20T00:00:00Z'})).sort((a,b)=>{const rank={Unpaid:0,PartiallyPaid:0,Pending:1,AwaitingPolicy:2,Settled:3};return rank[a.state]-rank[b.state]});
    window.fetch=async(url,init={})=>{
      const address=new URL(typeof url==='string'?url:url.url,location.origin),path=address.pathname;
      if(address.hostname==='api.vietqr.io')return json({code:'00',data:[]});
      if(!path.startsWith('/api/'))return original(url,init);
      if(path.endsWith('/csrf'))return json({token:'csrf'});
      if(path.endsWith('/refresh')){const role=value('role')||'Seller';return json({accessToken:'qa',expiresAt:'2099-01-01',user:{id:role==='Seller'?'seller':'admin',displayName:'QA',email:'qa@example.test',roles:[role]}});}
      if(path==='/api/v1/onboarding')return json([{role:'Seller',completed:true,version:'1',draft:{step:3,company:{companyName:'QA'},products:[],certificates:[]}}]);
      if(path.includes('/workspaces/'))return json({});
      if(path.startsWith('/api/v1/banking/commission/orders/')){
        const paid=Number(value('automaticPaid')||0),expected=Number(value('balance')||500);
        const item={id:'auto-request',orderId:'unpaid',installmentKey:'commission',paymentCode:'VYGO0123456789ABCDEF01234567',transferMemo:'VYGO HH ORD-UNPAID VYGO0123456789ABCDEF01234567',expectedAmount:expected,paidAmount:paid,remainingAmount:expected-paid,status:paid>=expected?'Paid':paid?'PartiallyPaid':'Pending',bankName:bank.bankName,accountNumber:bank.accountNumber,accountHolder:bank.accountHolder,expiresAt:'2099-01-01',qrImageUrl:paid>=expected?null:'https://img.vietqr.io/image/970422-'+bank.accountNumber+'-qr_only.svg?amount='+(expected-paid)+'&addInfo='+encodeURIComponent('VYGO HH ORD-UNPAID VYGO0123456789ABCDEF01234567')+'&accountName='+encodeURIComponent(bank.accountHolder)};
        if(!value('automatic'))return json({enabled:false,hasActiveAccount:false,requests:[]});
        if(init.method==='POST'){sessionStorage.setItem('commission.qa.autoCreated',String(Number(value('autoCreated')||0)+1));return json(item);}
        return json({enabled:true,hasActiveAccount:true,outstanding:expected-paid,requests:value('autoCreated')?[item]:[]});
      }
      if(path==='/api/v1/banking/platform/accounts'||path==='/api/v1/banking/platform/accounts/sync'){
        if(path.endsWith('/sync')&&value('bankSyncFail'))return new Response('',{status:503});
        const accounts=value('bankEmpty')?[]:[{id:'platform-account',bankName:'MBBank',maskedAccount:'•••• 6789',accountHolder:'VYGO',status:value('bankStatus')||'Active',isDefault:!value('bankNoDefault'),verifiedAt:'2026-11-24T00:00:00Z'}];
        return json(path.endsWith('/sync')?accounts:{enabled:!value('bankDisabled'),accounts});
      }
      if(path==='/api/v1/banking/platform/commission-account'){
        if(value('bankUnavailable')){sessionStorage.setItem('commission.qa.bankStatus','Suspended');return new Response(JSON.stringify({errorCode:'BANK_ACCOUNT_UNAVAILABLE'}),{status:409,headers:{'Content-Type':'application/json'}});}
        sessionStorage.setItem('commission.qa.configuredBank',JSON.stringify(JSON.parse(init.body)));return json(bank);
      }
      if(path.startsWith('/api/v1/banking/hub'))return new Response('',{status:503});
      if(path==='/api/v1/marketplace/commission-payments/orders'){
        sessionStorage.setItem('commission.qa.query',address.search);
        if(value('fail'))return new Response('',{status:503});
        const p=address.searchParams,rows=orders().filter(row=>row.orderNumber.includes((p.get('number')||'').toUpperCase())&&row.sellerName.includes(p.get('seller')||'')&&row.buyerName.includes(p.get('buyer')||'')&&(!p.get('state')||row.state===p.get('state'))&&(!p.get('currency')||row.currency===p.get('currency'))),page=Number(p.get('page')||1);
        return json({items:rows.slice((page-1)*20,page*20),page,totalCount:rows.length,totalPages:Math.ceil(rows.length/20)});
      }
      if(path==='/api/v1/marketplace/commission-payments'){
        const order=address.searchParams.get('orderId');
        return json(order==='unpaid'&&value('pendingRace')?[payment('unpaid','race',1000,'Pending')]:history().filter(row=>!order||row.orderId===order));
      }
      if(path==='/api/v1/marketplace/commission-payments/pending-proof/review'&&init.method==='POST'){
        sessionStorage.setItem('commission.qa.pendingReviewed','1');return json(payment('pending','pending-proof',1000,'Confirmed'));
      }
      if(path.includes('/commission-payments/bank/')){
        if(init.method==='PUT'){sessionStorage.setItem('commission.qa.manualBank',init.body);return json({...bank,...JSON.parse(init.body)});}
        return json(value('noBank')?null:{...bank,currency:path.split('/').at(-1)});
      }
      if(path==='/api/v1/marketplace/commission-payments/orders/unpaid'&&init.method==='POST'){
        sessionStorage.setItem('commission.qa.payload',JSON.stringify({amount:init.body.get('amount'),bankVersion:init.body.get('bankVersion'),files:init.body.getAll('files').length,requestKey:init.body.get('requestKey')}));
        sessionStorage.setItem('commission.qa.submitted','1');return json(payment('unpaid','submitted',Number(value('balance')||1000),'Pending'));
      }
      if(path.startsWith('/api/v1/marketplace/orders/')&&path.endsWith('/commission'))return json({orderCompleted:true,rate:5,outstanding:path.includes('/partial/')?600:Number(value('balance')||1000)});
      if(path.endsWith('/commission-policies'))return json([]);
      if(path.includes('/commission-collection/'))return json({blocked:false,canBlock:false,reason:'',orders:[]});
      return json([]);
    };
  })()` })
  const ready=count=>waitFor("document.querySelectorAll('.commission-ledger-grid tbody input').length==="+count)
  const stateSelector='.commission-ledger-grid thead td:nth-child(9) select'
  const currencySelector='.commission-ledger-grid thead td:nth-child(8) select'
  const numberSelector='.commission-ledger-grid input[type=search]'
  const reloadSelector='.commission-ledger-register .sales-toolbar button:last-child'
  const paySelector='.commission-ledger-register .sales-toolbar button:nth-child(2)'
  async function choose(number){await evaluate("Array.from(document.querySelectorAll('.commission-ledger-grid tbody tr')).find(row=>row.textContent.includes("+JSON.stringify(number)+")).querySelector('input').click()")}
  async function closeDialog(){await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await waitFor("!document.querySelector('dialog[open]')")}
  await navigate('/')
  await evaluate("localStorage.setItem('vygo.locale','en');Object.keys(sessionStorage).filter(k=>k.startsWith('commission.qa.')).forEach(k=>sessionStorage.removeItem(k))")
  await navigate('/seller/commissions');await ready(5)
  assert.equal(await evaluate("document.querySelectorAll('.commission-workspace table').length"),1,'One table contains paid and unpaid orders')
  assert.equal(await evaluate("document.querySelector('.commission-history-title,.commission-outstanding-panel')"),null)
  assert.ok(await evaluate("document.querySelector('.commission-ledger-grid tbody').textContent.includes('ORD-UNPAID')&&document.querySelector('.commission-ledger-grid tbody').textContent.includes('ORD-SETTLED')"))
  assert.ok(await evaluate("document.querySelector('.commission-ledger-grid tbody tr:nth-child(2) td:nth-child(6)').textContent==='400'&&document.querySelector('.commission-ledger-grid tbody tr:nth-child(2) td:nth-child(7)').textContent==='600'"),'Partial payment is not double counted')
  assert.equal(await evaluate("document.querySelector('.commission-ledger-grid tbody tr:nth-child(4) td:nth-child(5)').textContent"),'\u2014','Missing policy is not represented as zero fee')
  assert.equal(await evaluate("document.querySelector('.commission-collection')"),null)
  await click('.language-switch button[aria-label="Ti\u1ebfng Vi\u1ec7t"]')
  for(const width of [1536,768,375,320])await screenshot(width,'commission-ledger-'+width)
  await click('.language-switch button[aria-label="English"]');await ready(5)
  await choose('ORD-PENDING');assert.ok(await evaluate('document.querySelector('+JSON.stringify(paySelector)+').disabled'))
  await choose('ORD-POLICY');assert.ok(await evaluate('document.querySelector('+JSON.stringify(paySelector)+').disabled'))
  await choose('ORD-SETTLED');assert.ok(await evaluate('document.querySelector('+JSON.stringify(paySelector)+').disabled'))
  await choose('ORD-PARTIAL');await click('.commission-ledger-register .sales-toolbar button:nth-child(3)')
  await waitFor("document.querySelectorAll('.commission-ledger-history .commission-payment-record').length===2")
  assert.equal(await evaluate("document.querySelectorAll('.commission-workspace table').length"),1,'History is available without adding a second page table')
  await closeDialog()

  await input(stateSelector,'Settled');await ready(1)
  assert.ok(await evaluate("document.querySelector('.commission-ledger-grid tbody').textContent.includes('ORD-SETTLED')"))
  assert.equal(await evaluate("new URLSearchParams(sessionStorage.getItem('commission.qa.query')).get('state')"),'Settled')
  await click('.commission-ledger-grid .list-clear-filters');await ready(5)
  await input(currencySelector,'USD');await ready(1)
  assert.ok(await evaluate("document.querySelector('.commission-ledger-grid tbody').textContent.includes('ORD-SETTLED')"))
  await click('.commission-ledger-grid .list-clear-filters');await ready(5)
  await input('.commission-ledger-grid thead td:nth-child(4) input','Buyer partial');await ready(1)
  assert.ok(await evaluate("document.querySelector('.commission-ledger-grid tbody').textContent.includes('ORD-PARTIAL')"))
  await click('.commission-ledger-grid .list-clear-filters');await ready(5)
  await evaluate("sessionStorage.setItem('commission.qa.many','1')");await click(reloadSelector);await ready(20)
  await click('.commission-ledger-register .sales-pagination button:last-child');await ready(1)
  assert.ok(await evaluate("document.querySelector('.commission-ledger-grid tbody').textContent.includes('ORD-SETTLED')"),'Paid orders remain available after server pagination')
  await input(stateSelector,'PartiallyPaid');await ready(1)
  assert.equal(await evaluate("new URLSearchParams(sessionStorage.getItem('commission.qa.query')).get('page')"),'1','Changing a filter resets server pagination')
  await evaluate("sessionStorage.removeItem('commission.qa.many')")
  await click('.commission-ledger-grid .list-clear-filters');await ready(5)

  await evaluate("sessionStorage.setItem('commission.qa.pendingRace','1')")
  await choose('ORD-UNPAID');await click(paySelector)
  await waitFor("document.querySelector('.commission-ledger-grid tbody tr .commission-ledger-state[data-state=Pending]')&&Array.from(document.querySelectorAll('.commission-ledger-grid tbody tr')).some(r=>r.textContent.includes('ORD-UNPAID')&&r.querySelector('[data-state=Pending]'))")
  assert.equal(await evaluate("document.querySelector('.commission-payment-form')"),null,'Fresh pending proof prevents duplicate submissions')
  await evaluate("sessionStorage.removeItem('commission.qa.pendingRace');sessionStorage.setItem('commission.qa.noBank','1')")
  await click(reloadSelector);await waitFor("document.querySelector('.commission-ledger-grid tbody tr:first-child [data-state=Unpaid]')")
  await choose('ORD-UNPAID');await click(paySelector)
  await waitFor('!document.querySelector('+JSON.stringify(reloadSelector)+').disabled')
  assert.equal(await evaluate("document.querySelector('.commission-payment-form')"),null)
  await evaluate("sessionStorage.removeItem('commission.qa.noBank');sessionStorage.setItem('commission.qa.balance','750')")
  await click(paySelector)
  await waitFor("document.querySelector('.commission-bank-payment-actions button')")
  assert.equal(await evaluate("document.querySelector('.commission-payment-form')"),null,'Unavailable automation stays in the payment popup until manual proof is selected')
  await click('.commission-bank-payment-actions button')
  await waitFor("document.querySelector('.commission-payment-form')")
  assert.equal(await evaluate("document.querySelector('.commission-payment-form input[type=number]').value"),'750','Payment uses the freshly checked balance')
  assert.equal(await evaluate("document.querySelector('.commission-payment-form').checkValidity()"),false,'Transfer proof remains mandatory')
  for(const width of [1440,320])await screenshot(width,'commission-ledger-pay-'+width)
  await evaluate("(() => {const transfer=new DataTransfer();transfer.items.add(new File(['%PDF-1.4 QA proof'],'proof.pdf',{type:'application/pdf'}));const input=document.querySelector('.commission-payment-form input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()")
  await click('.commission-payment-form button[type=submit]')
  await waitFor("!document.querySelector('.commission-payment-form')&&Array.from(document.querySelectorAll('.commission-ledger-grid tbody tr')).some(r=>r.textContent.includes('ORD-UNPAID')&&r.querySelector('[data-state=Pending]'))")
  const payload=await evaluate("JSON.parse(sessionStorage.getItem('commission.qa.payload'))")
  assert.equal(payload.amount,'750');assert.equal(payload.bankVersion,'bank-version');assert.equal(payload.files,1);assert.ok(payload.requestKey)
  assert.equal(await evaluate("document.querySelectorAll('.commission-ledger-grid tbody input').length"),5,'Submission updates the existing order rather than adding a duplicate row')
  await choose('ORD-UNPAID');await click('.commission-ledger-register .sales-toolbar button:nth-child(3)')
  await waitFor("document.querySelectorAll('.commission-ledger-history .commission-payment-record').length===1")
  await closeDialog()
  await evaluate("sessionStorage.setItem('commission.qa.confirmed','1')");await click(reloadSelector)
  await waitFor("Array.from(document.querySelectorAll('.commission-ledger-grid tbody tr')).some(r=>r.textContent.includes('ORD-UNPAID')&&r.querySelector('[data-state=Settled]'))")
  const settled=await evaluate("(() => {const r=Array.from(document.querySelectorAll('.commission-ledger-grid tbody tr')).find(r=>r.textContent.includes('ORD-UNPAID'));return {paid:r.children[5].textContent,outstanding:r.children[6].textContent}})()")
  assert.deepEqual(settled,{paid:'750',outstanding:'0'})

  await evaluate("sessionStorage.setItem('commission.qa.fail','1')");await navigate('/seller/commissions')
  await waitFor("document.querySelector('.commission-ledger-grid tbody')?.textContent.includes('Could not load orders')")
  await evaluate("sessionStorage.removeItem('commission.qa.fail');sessionStorage.setItem('commission.qa.empty','1')");await click(reloadSelector)
  await waitFor("document.querySelector('.commission-ledger-grid tbody')?.textContent.includes('No commission has accrued')")
  await evaluate("sessionStorage.removeItem('commission.qa.empty')");await click(reloadSelector);await ready(5)
  await click('.language-switch button[aria-label="Ti\u1ebfng Vi\u1ec7t"]');await screenshot(1536,'commission-ledger-final-1536')
  await click('.language-switch button[aria-label="English"]')
  await evaluate("['submitted','confirmed','payload'].forEach(k=>sessionStorage.removeItem('commission.qa.'+k));sessionStorage.setItem('commission.qa.balance','500');sessionStorage.setItem('commission.qa.automatic','1')")
  await navigate('/seller/commissions');await ready(5)
  await choose('ORD-UNPAID');await click(paySelector)
  await waitFor("document.querySelector('.commission-bank-payment-dialog img')")
  assert.ok(await evaluate("document.querySelector('.commission-bank-payment-dialog').classList.contains('bank-payment-dialog')"),'Commission uses the buyer bank payment popup')
  assert.ok(await evaluate("document.querySelector('.commission-bank-payment-dialog img').src.includes('-print.svg?')"),'Commission uses the same branded QR layout as buyer payments')
  assert.ok(await evaluate("new URL(document.querySelector('.commission-bank-payment-dialog img').src).searchParams.get('addInfo').includes('VYGO HH ORD-UNPAID')"),'QR preserves the issued commission transfer memo')
  assert.equal(await evaluate("document.querySelector('dialog input[type=file]')"),null,'Automatic commission does not require transfer proof')
  assert.equal(await evaluate("sessionStorage.getItem('commission.qa.autoCreated')"),'1')
  for(const width of [1440,320])await screenshot(width,'commission-automatic-'+width)
  await evaluate("document.querySelector('.commission-bank-payment-dialog img').dispatchEvent(new Event('error'))")
  await waitFor("document.querySelector('.commission-bank-payment-dialog .bank-payment-code')")
  assert.ok(await evaluate("document.querySelector('.commission-bank-payment-dialog .bank-payment-code').textContent.includes('VYGO HH ORD-UNPAID')"),'QR failures retain the exact transfer memo')
  assert.equal(await evaluate("document.querySelectorAll('.commission-bank-payment-dialog .bank-payment-copy').length"),2,'Account number and memo can be copied if QR fails')
  await evaluate("sessionStorage.setItem('commission.qa.automaticPaid','200');window.dispatchEvent(new Event('vygo:bank-payment'))")
  await waitFor("document.querySelector('.commission-bank-payment-dialog img')?.src.includes('300')")
  assert.equal(await evaluate("sessionStorage.getItem('commission.qa.autoCreated')"),'1','Partial transfer reuses the same payment request')
  await evaluate("sessionStorage.setItem('commission.qa.automaticPaid','500');sessionStorage.setItem('commission.qa.confirmed','1');window.dispatchEvent(new Event('vygo:bank-payment'))")
  await waitFor("document.querySelector('.commission-bank-payment-dialog .bank-payment-success')")
  assert.equal(await evaluate("document.querySelector('.commission-bank-payment-dialog img')"),null,'Settled commission removes the QR')
  assert.equal(await evaluate("sessionStorage.getItem('commission.qa.payload')"),null,'Automatic settlement never submits manual evidence')
  await closeDialog();await ready(5)
  assert.ok(await evaluate("Array.from(document.querySelectorAll('.commission-ledger-grid tbody tr')).some(r=>r.textContent.includes('ORD-UNPAID')&&r.querySelector('[data-state=Settled]'))"),'Closing the popup refreshes the commission ledger')
  await evaluate("sessionStorage.removeItem('commission.qa.confirmed');sessionStorage.setItem('commission.qa.role','Admin')");await navigate('/admin/commissions');await ready(5)
  assert.equal(await evaluate("document.querySelectorAll('.commission-workspace table').length"),1,'Admin has one ledger containing paid and unpaid orders')
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.commission-ledger-state')).map(e=>e.dataset.state).sort()"),['AwaitingPolicy','PartiallyPaid','Pending','Settled','Unpaid'])
  assert.ok(await evaluate("document.querySelector('.commission-ledger-grid tbody').textContent.includes('QA Seller unpaid')"),'Admin sees seller names')
  assert.equal(await evaluate("document.querySelector('.commission-ledger-grid a').getAttribute('href')"),'/admin/orders/unpaid')
  for(const width of [1536,320])await screenshot(width,'admin-commission-ledger-'+width)
  const adminStateSelector='.commission-ledger-grid select[aria-label="Filter status"]'
  await input(adminStateSelector,'Unpaid');await ready(1)
  assert.ok(await evaluate("document.querySelector('.commission-ledger-grid tbody').textContent.includes('ORD-UNPAID')"),'Orders without any proof submission are visible')
  await click('.commission-ledger-grid .list-clear-filters');await ready(5)
  await input(adminStateSelector,'Settled');await ready(1)
  assert.ok(await evaluate("document.querySelector('.commission-ledger-grid tbody').textContent.includes('ORD-SETTLED')"),'Paid orders remain visible')
  await click('.commission-ledger-grid .list-clear-filters');await ready(5)
  await input('.commission-ledger-grid input[aria-label="Filter seller"]','QA Seller partial');await ready(1)
  assert.equal(await evaluate("new URLSearchParams(sessionStorage.getItem('commission.qa.query')).get('seller')"),'QA Seller partial')
  assert.ok(await evaluate("document.querySelector('.commission-ledger-grid tbody').textContent.includes('ORD-PARTIAL')"))
  await click('.commission-ledger-grid .list-clear-filters');await ready(5)
  await choose('ORD-PENDING');await click('.commission-ledger-register .sales-toolbar button:nth-child(2)')
  await waitFor("document.querySelector('.commission-review-fields input')")
  await input('.commission-review-fields input','QA-BANK-REFERENCE')
  await click('.commission-review-fields button[data-tone=primary]')
  await waitFor("document.querySelector('.vygo-confirm-dialog[open]')")
  await click('.vygo-confirm-dialog button[data-tone=primary]')
  await waitFor("sessionStorage.getItem('commission.qa.pendingReviewed')&&Array.from(document.querySelectorAll('.commission-ledger-grid tbody tr')).some(r=>r.textContent.includes('ORD-PENDING')&&r.querySelector('[data-state=Settled]'))")
  await closeDialog()
  await navigate('/admin/commissions?tab=bank')
  await waitFor("document.querySelector('.commission-bank-settings .banking-account-holder')?.textContent.includes('VYGO') && !document.querySelector('.commission-bank-use-linked').disabled")
  await evaluate("Array.from(document.querySelectorAll('.commission-bank-form button')).find(b=>b.textContent.includes('Use the default linked account')).click()")
  await waitFor("sessionStorage.getItem('commission.qa.configuredBank')")
  assert.equal(await evaluate("JSON.parse(sessionStorage.getItem('commission.qa.configuredBank')).expectedVersion"),'bank-version')
  const linkedButton='.commission-bank-use-linked'
  for(const [flag,setting] of [['bankEmpty','1'],['bankStatus','Suspended'],['bankStatus','Unlinked'],['bankNoDefault','1'],['bankDisabled','1'],['bankSyncFail','1']]){
    await evaluate(`['bankEmpty','bankStatus','bankNoDefault','bankDisabled','bankSyncFail','configuredBank'].forEach(k=>sessionStorage.removeItem('commission.qa.'+k));sessionStorage.setItem('commission.qa.'+${JSON.stringify(flag)},${JSON.stringify(setting)})`)
    await navigate('/admin/commissions?tab=bank')
    await waitFor("document.querySelector('#banking')?.getAttribute('aria-busy')==='false' && !document.querySelector('.commission-bank-form fieldset')?.disabled")
    assert.ok(await evaluate(`document.querySelector('${linkedButton}').disabled`),'Default account disabled for '+flag+'='+setting)
    await click(linkedButton)
    assert.equal(await evaluate("sessionStorage.getItem('commission.qa.configuredBank')"),null,'Unavailable account never configures a bank')
    assert.ok(await evaluate("!document.querySelector('.commission-bank-footer button').disabled"),'Manual receiving account remains available')
  }
  await evaluate("['bankEmpty','bankStatus','bankNoDefault','bankDisabled','bankSyncFail'].forEach(k=>sessionStorage.removeItem('commission.qa.'+k))")
  await navigate('/admin/commissions?tab=bank')
  await waitFor(`document.querySelector('${linkedButton}') && !document.querySelector('${linkedButton}').disabled`)
  await input('.commission-bank-form input','Unsaved bank name')
  await evaluate("sessionStorage.setItem('commission.qa.bankUnavailable','1')")
  await click(linkedButton)
  await waitFor("document.querySelector('.vygo-notice-dialog[open]')?.textContent.includes('No active default VYGO bank account')")
  assert.equal(await evaluate("document.querySelector('.vygo-notice-body button')"),null,'Account errors do not offer a reload that replaces the draft')
  await click('.vygo-notice-dialog footer button')
  await waitFor(`document.querySelector('${linkedButton}').disabled`)
  assert.equal(await evaluate("document.querySelector('.commission-bank-form input').value"),'Unsaved bank name','Connection errors preserve entered bank details')
  await click('.commission-bank-footer button')
  await waitFor("sessionStorage.getItem('commission.qa.manualBank')")
  assert.equal(await evaluate("JSON.parse(sessionStorage.getItem('commission.qa.manualBank')).bankName"),'Unsaved bank name','Manual account saves without a linked bank')
  await evaluate("sessionStorage.removeItem('commission.qa.bankUnavailable');sessionStorage.removeItem('commission.qa.bankStatus')")
  await click('.banking-refresh-button')
  await waitFor(`!document.querySelector('${linkedButton}').disabled`)
  await click(linkedButton)
  await waitFor("sessionStorage.getItem('commission.qa.configuredBank') && document.querySelector('.commission-bank-form input').value==='MBBank'")
  for(const width of [1536,375])await screenshot(width,'commission-bank-default-fixed-'+width)
  assert.equal(exceptions.length,0,JSON.stringify(exceptions))
  console.log('PASS seller and admin ledgers show unpaid, partially paid, pending and settled orders; seller/state filters; admin proof review updates balances; automatic QR and desktop/mobile layouts; admin receiving account.')
} finally {
  socket?.close(); browser.kill()
}
