import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5176'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19476', `--user-data-dir=${root}/.local/chrome-bank-payments-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19476/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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
  async function click(selector) { await evaluate(`(() => { const element = document.querySelector(${JSON.stringify(selector)}); element.focus(); element.click(); })()`); await new Promise(resolve => setTimeout(resolve, 90)) }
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
  async function screenshot(width, name, height = 900) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 })
    await evaluate('scrollTo(0,0);document.querySelector("dialog[open]")?.scrollTo(0,0)')
    await new Promise(resolve => setTimeout(resolve, 130))
    const size = await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth,dialog:document.querySelector("dialog[open]")?{width:document.querySelector("dialog").clientWidth,scroll:document.querySelector("dialog").scrollWidth}:null})')
    assert.equal(size.width, width)
    assert.ok(size.scroll <= width, JSON.stringify(size))
    if (size.dialog) assert.ok(size.dialog.scroll <= size.dialog.width, JSON.stringify(size))
    const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
    await writeFile(`${root}/.local/${name}.png`, Buffer.from(image.data, 'base64'))
  }
  async function checkNavigation() {
    const bounds = () => evaluate(`(() => {
      const menu=document.querySelector('.seller-navigation .ss-tabs'),r=menu.getBoundingClientRect();
      return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:innerWidth,height:innerHeight};
    })()`)
    const assertBounds = async () => {
      const r = await bounds()
      assert.ok(r.top >= 11 && r.bottom <= r.height - 11 && r.left >= 11 && r.right <= r.width - 11, JSON.stringify(r))
    }
    for (const locale of ['vi', 'en']) {
      await click(`.language-switch button[aria-label="${locale === 'vi' ? 'Tiếng Việt' : 'English'}"]`)
      for (const [width, height, scale] of [[1536,727,1.25],[1024,600,1],[768,600,1],[375,667,1],[320,568,1],[844,390,1]]) {
        await send('Emulation.setDeviceMetricsOverride', {width,height,deviceScaleFactor:scale,mobile:width<600})
        await evaluate('scrollTo(0,0)')
        await click('.ss-menu-toggle')
        await waitFor(`document.querySelector('.ss-menu-toggle').getAttribute('aria-expanded')==='true'`)
        await assertBounds()
        await evaluate(`(() => {const menu=document.querySelector('.seller-navigation .ss-tabs');menu.scrollTop=menu.scrollHeight})()`)
        const last = await evaluate(`(() => {const menu=document.querySelector('.seller-navigation .ss-tabs');const r=menu.lastElementChild.getBoundingClientRect(),m=menu.getBoundingClientRect();return {top:r.top,bottom:r.bottom,menuTop:m.top,menuBottom:m.bottom}})()`)
        assert.ok(last.top >= last.menuTop && last.bottom <= last.menuBottom, 'Last navigation item remains reachable: '+JSON.stringify(last))
        if (locale==='vi' && (scale===1.25 || width===375)) {
          await evaluate(`document.querySelector('.seller-navigation .ss-tabs').scrollTop=0`)
          const shot=await send('Page.captureScreenshot',{format:'png'})
          await writeFile(`${root}/.local/bank-navigation-${width}x${height}.png`,Buffer.from(shot.data,'base64'))
        }
        await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
        await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
        await waitFor(`document.querySelector('.ss-menu-toggle').getAttribute('aria-expanded')==='false'`)
        assert.ok(await evaluate(`document.activeElement===document.querySelector('.ss-menu-toggle')`),'Escape restores menu-button focus')
      }
    }
    await click('.ss-menu-toggle')
    await send('Emulation.setDeviceMetricsOverride',{width:320,height:400,deviceScaleFactor:1,mobile:true})
    await new Promise(resolve=>setTimeout(resolve,100))
    await assertBounds()
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:1,y:1,button:'left',clickCount:1})
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:1,y:1,button:'left',clickCount:1})
    await waitFor(`document.querySelector('.ss-menu-toggle').getAttribute('aria-expanded')==='false'`)
    await click('.ss-menu-toggle')
    await evaluate('scrollTo(0,500)')
    await new Promise(resolve=>setTimeout(resolve,100))
    await assertBounds()
    await click('.ss-menu-toggle')
    await evaluate('scrollTo(0,0)')
  }
  async function chooseFile(selector, name = 'ERC.pdf', type = 'application/pdf', large = false) {
    const photo = type.startsWith('image/') ? await readFile(`${root}/VYGO_FE/public/images/connection/rice.jpg`, 'base64') : ''
    await evaluate(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); const transfer=new DataTransfer(); transfer.items.add(new File([${large ? 'new Uint8Array(16*1024*1024)' : photo ? `Uint8Array.from(atob(${JSON.stringify(photo)}),c=>c.charCodeAt(0))` : "'%PDF-1.4 QA file'"}],${JSON.stringify(name)},{type:${JSON.stringify(type)}}));e.files=transfer.files;e.dispatchEvent(new Event('change',{bubbles:true})); })()`)
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const original = fetch.bind(window), json = data => new Response(JSON.stringify(data), {headers:{'Content-Type':'application/json'}});
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{sessionStorage.setItem('bank.copied',value)}}});
    const role = () => sessionStorage.getItem('bank.role') || 'Buyer';
    const paid = () => Number(sessionStorage.getItem('bank.paid') || 0);
    const key = '11111111111141118111111111111111';
    const terms = {timeZoneId:'Asia/Ho_Chi_Minh',lines:[{id:'11111111-1111-4111-8111-111111111111',label:'Deposit',amountType:'Percentage',value:30,trigger:'OrderConfirmed',days:3,dueOn:null,requiredBeforeDelivery:true},{id:'22222222-2222-4222-8222-222222222222',label:'Balance',amountType:'Balance',value:0,trigger:'FullReceipt',days:0,dueOn:null,requiredBeforeDelivery:false}]};
    const now = new Date().toISOString();
    const order = () => ({id:'order',organizationId:'seller',buyerId:'buyer',rfqId:'rfq',rootId:'order',sourceId:null,kind:'Order',number:'ORD-0001',revision:1,state:'Accepted',version:'v'+paid(),isBuyer:role()==='Buyer',currency:'VND',market:'Domestic',buyerName:'Buyer company',sellerName:'Seller company',destination:'HCMC',paymentTerms:'30% deposit',paymentDate:null,paymentScheduleTerms:terms,notes:'',internalNotes:'',externalReference:'',issuer:'',documentDiscount:0,fee:0,feeTaxRate:0,total:10000,paidAmount:0,paid:0,approvalMode:'Sequential',createdAt:now,updatedAt:now,lines:[{id:'line',name:'Coffee',unit:'kg',quantity:10,unitPrice:1000,total:10000,net:10000,tax:0,discount:0,discountRate:0,taxRate:0,taxTreatment:'NotDeclared',specifications:'',accepted:0,delivered:0,issued:0,received:0,invoiced:0,reserved:0}],events:[],approvals:[],holds:[],files:[],allowedActions:['Create:Payment','Message'],money:{expected:10000,declaredPending:0,received:paid(),refunded:0,netReceived:paid(),outstanding:10000-paid(),overpaid:0,invoiceApplied:0},paymentSchedule:{terms,revision:1,active:true,today:'2026-11-23',due:0,overdue:0,beforeDeliveryOutstanding:3000-paid(),nextDueOn:'2026-11-26',nextDueAmount:3000-paid(),installments:[{key,lineId:terms.lines[0].id,label:'Deposit',trigger:'OrderConfirmed',dueOn:'2026-11-26',amount:3000,received:paid(),pending:0,outstanding:3000-paid(),overdueDays:0,requiredBeforeDelivery:true,receipts:[]},{key:'balance',lineId:terms.lines[1].id,label:'Balance',trigger:'FullReceipt',dueOn:sessionStorage.getItem('bank.received')?'2026-11-23':null,amount:7000,received:0,pending:0,outstanding:7000,overdueDays:0,requiredBeforeDelivery:false,receipts:[]}],proposal:null,canPropose:false,canReview:false,canWithdraw:false},guidance:{stage:'Payment',tasks:[{code:'DEPOSIT_REQUIRED',responsibleParty:'Buyer',action:'Create:Payment',documentId:'order',documentNumber:'ORD-0001',canAct:role()==='Buyer',amount:3000-paid()}],completionBlockers:[]}});
    const payment = (selected=key) => selected==='balance' ? {id:'balance-request',orderId:'order',installmentKey:'balance',paymentCode:'VYGO ORD0000001 D2 ABCDEF012345',transferMemo:'Thanh toan phan con lai don hang ORD-0001',expectedAmount:7000,paidAmount:0,remainingAmount:7000,status:'Pending',bankName:'MBBank',accountNumber:'123456789',accountHolder:'SELLER COMPANY',qrImageUrl:'https://img.vietqr.io/image/970422-123456789-qr_only.svg?amount=7000',expiresAt:'2099-01-01T00:00:00Z'} : ({id:'request',orderId:'order',installmentKey:key,paymentCode:'VYGO ORD0000001 D1 0123456789AB',transferMemo:'Thanh toan tien coc 30% don hang ORD-0001',expectedAmount:3000,paidAmount:paid(),remainingAmount:3000-paid(),status:paid()>=3000?'Paid':paid()>0?'PartiallyPaid':'Pending',bankName:'MBBank',accountNumber:'123456789',accountHolder:'SELLER COMPANY',qrImageUrl:paid()>=3000?null:'https://img.vietqr.io/image/970422-123456789-qr_only.svg?amount='+(3000-paid()),expiresAt:'2099-01-01T00:00:00Z'});
    const accounts = () => [{id:'a',bankName:'MBBank',maskedAccount:'•••• 6789',accountHolder:'SELLER COMPANY',status:'Active',isDefault:sessionStorage.getItem('bank.default')!=='b',verifiedAt:now},{id:'b',bankName:'VCB',maskedAccount:'•••• 9876',accountHolder:'SELLER COMPANY',status:'Active',isDefault:sessionStorage.getItem('bank.default')==='b',verifiedAt:now}];
    window.fetch = async (url, init={}) => {
      const path = new URL(typeof url === 'string' ? url : url.url,location.origin).pathname;
      if (!path.startsWith('/api/')) return original(url,init);
      if(path.endsWith('/csrf'))return json({token:'csrf'});
      if(path.endsWith('/refresh'))return json({accessToken:'qa',expiresAt:'2099-01-01',user:{id:role().toLowerCase(),displayName:'QA',email:'qa@example.test',roles:[role()]}});
      if(path==='/api/v1/onboarding')return json([{role:role(),completed:true,version:'1',draft:{step:3,company:{companyName:'QA'},products:[],certificates:[],profile:{companyName:'QA'}}}]);
      if(path.includes('/workspaces/'))return json({});
      if(path==='/api/v1/membership')return json({plan:'MemberDemo',demo:true,validUntil:'2026-12-11T00:00:00Z',rfqUsed:0,rfqLimit:10,matchingLimit:10,advancedMatching:true,period:'2026-11'});
      if(path==='/api/v1/banking/accounts'){
        sessionStorage.setItem('bank.accountLoads',String(Number(sessionStorage.getItem('bank.accountLoads')||0)+1));
        if(sessionStorage.getItem('bank.mode')==='load-error')return new Response('',{status:503});
        return json({enabled:sessionStorage.getItem('bank.mode')!=='disabled',accounts:sessionStorage.getItem('bank.mode')==='empty'?[]:accounts()});
      }
      if(path==='/api/v1/banking/accounts/sync'){
        if(sessionStorage.getItem('bank.mode')==='sync-error')return new Response('',{status:503});
        return json(sessionStorage.getItem('bank.mode')==='empty'?[]:accounts());
      }
      if(path.endsWith('/accounts/link')||path.endsWith('/unlink')){
        sessionStorage.setItem('bank.linkAttempts',String(Number(sessionStorage.getItem('bank.linkAttempts')||0)+1));
        if(sessionStorage.getItem('bank.linkSuccess')==='true')return json({hostedLinkUrl:'https://bankhub-sandbox.sepay.vn/v1/link/qa',expiresAt:'2099-01-01'});
        return new Response('',{status:503});
      }
      if(path.endsWith('/default')){sessionStorage.setItem('bank.default',path.includes('/b/')?'b':'a');return json(accounts());}
      if(path==='/api/v1/banking/orders/order/payments'){
        if(sessionStorage.getItem('bank.paymentMode')==='error')return new Response('',{status:503});
        if(init.method==='POST'){const selected=JSON.parse(init.body).installmentKey;sessionStorage.setItem('bank.created.'+selected,'1');sessionStorage.setItem('bank.lastKey',selected);sessionStorage.setItem('bank.createCount',String(Number(sessionStorage.getItem('bank.createCount')||0)+1));return json(payment(selected));}
        return json({enabled:sessionStorage.getItem('bank.paymentMode')!=='disabled',hasActiveAccount:sessionStorage.getItem('bank.paymentMode')!=='no-account',requests:[key,'balance'].filter(k=>sessionStorage.getItem('bank.created.'+k)).map(k=>payment(k))});
      }
      if(path==='/api/v1/sales/documents/order')return json(order());
      if(path.endsWith('/flow'))return json({orderId:'order',completedAt:null,canManageCases:false,documents:[order()],lines:[],completionBlockers:[],cases:[],invoiced:0,credited:0,paid:paid(),outstanding:10000-paid(),unallocated:0});
      if(path==='/api/v1/marketplace/commission-payments/orders')return json({items:[],page:1,totalCount:0,totalPages:0});
      if(path.includes('/banking/hub/'))return new Response('',{status:503});
      return json([]);
    };
  })()` });
  await send('Fetch.enable', { patterns: [{urlPattern:'https://img.vietqr.io/*',requestStage:'Request'}] });
  socket.addEventListener('message', event => {
    const msg = JSON.parse(event.data);
    if(msg.method==='Fetch.requestPaused')void send('Fetch.fulfillRequest',{requestId:msg.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'image/svg+xml'}],body:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="776"><rect width="600" height="776" fill="white"/><text x="30" y="110">QR test fixture</text></svg>').toString('base64')});
  });
  await navigate('/');
  await evaluate(`localStorage.setItem('vygo.locale','en');sessionStorage.setItem('bank.role','Buyer')`);
  await navigate('/buyer/sales/order');
  await waitFor(`document.querySelector('.sales-toolbar button[data-tone="primary"]')?.textContent==='Pay'`);
  await click('.sales-toolbar button[data-tone="primary"]');
  await waitFor("document.querySelectorAll('.payment-installment').length===2");
  assert.ok(await evaluate("new URLSearchParams(location.search).get('tab')==='payment'"),'Toolbar Pay opens installments');
  assert.equal(await evaluate("document.querySelector('.bank-payment-panel')"),null,'No inline QR panel');
  assert.equal(await evaluate("document.querySelector('.payment-installment details')"),null,'No manual dropdowns');
  assert.ok(await evaluate("document.querySelector('.payment-installment:last-child .payment-installment-pay').disabled"),'Receipt milestone blocks payment until receipt');
  assert.equal(await evaluate("sessionStorage.getItem('bank.createCount')"),null,'No request before clicking');
  await click('.payment-installment:first-child .payment-installment-pay');
  await waitFor("document.querySelector('.bank-payment-dialog[open] img')");
  assert.equal(await evaluate("document.querySelector('.bank-payment-dialog .payment-installment-action')"), null, 'QR remains the available payment action');
  assert.equal(await evaluate("sessionStorage.getItem('bank.lastKey')"),'11111111111141118111111111111111','Selected deposit key');
  assert.equal(await evaluate("document.querySelector('.bank-payment-summary')"),null,'Remove the order and installment heading');
  assert.ok(await evaluate("!document.querySelector('.bank-payment-dialog').textContent.includes('before the deadline') && !document.querySelector('.bank-payment-dialog').textContent.includes('Request valid until')"),'No redundant schedule explanation or expiry paragraph');
  assert.equal(await evaluate("document.querySelector('.bank-payment-memo')"),null,'Transfer memo frame is removed');
  assert.equal(await evaluate("document.querySelector('.bank-payment-details dl')"),null,'Printed QR contains transfer details without repeating them');
  assert.ok(await evaluate("document.querySelector('.bank-payment-dialog img').src.includes('-print.svg?')"),'Use the branded VietQR print layout');
  await evaluate("document.querySelector('.bank-payment-dialog img').dispatchEvent(new Event('error'))");
  await waitFor("document.querySelector('.bank-payment-code')");
  assert.equal(await evaluate("document.querySelector('.bank-payment-code').textContent"),'Thanh toan tien coc 30% don hang ORD-0001','Image failure keeps transfer information accessible');
  await click('.bank-payment-details .bank-payment-copy');
  assert.equal(await evaluate("sessionStorage.getItem('bank.copied')"),'123456789');
  await click('.bank-payment-details .bank-payment-copy[aria-label="Copy transfer memo"]');
  assert.equal(await evaluate("sessionStorage.getItem('bank.copied')"),'Thanh toan tien coc 30% don hang ORD-0001','Copy uses the human-readable bank memo');
  assert.equal(await evaluate("sessionStorage.getItem('bank.createCount')"),'1');
  await click('.bank-payment-dialog-close');
  await click('.payment-installment:first-child .payment-installment-pay');
  await waitFor("document.querySelector('.bank-payment-dialog img')");
  for(const [width,height] of [[1440,900],[1440,600],[768,900],[375,667],[320,568],[844,390]]){
    await screenshot(width,'bank-payment-popup-'+width+'x'+height,height);
    const layout=await evaluate("(() => {const d=document.querySelector('.bank-payment-dialog'),p=d.querySelector('.bank-payment-panel'),r=d.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:innerHeight,dialogOverflow:d.scrollHeight-d.clientHeight,panelOverflow:p.scrollHeight-p.clientHeight,scrollbar:getComputedStyle(p).scrollbarWidth}})()");
    assert.ok(layout.top>=11 && layout.bottom<=height-11,JSON.stringify(layout));
    assert.ok(layout.dialogOverflow<=1 && layout.panelOverflow<=1,'QR fits without scrolling: '+JSON.stringify(layout));
    assert.equal(layout.scrollbar,'none');
  }
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitFor("!document.querySelector('.bank-payment-dialog')");
  assert.ok(await evaluate("Boolean(document.querySelector('.quotation-form-dialog[open]'))"),'Escape preserves order dialog');
  assert.ok(await evaluate("document.activeElement?.classList.contains('payment-installment-pay')"),'Restores button focus');
  await click('.payment-installment:first-child .payment-installment-pay');
  await waitFor("document.querySelector('.bank-payment-dialog img')");
  assert.equal(await evaluate("sessionStorage.getItem('bank.createCount')"),'1','Reopen reuses request');
  await evaluate("sessionStorage.setItem('bank.paid','1000');window.dispatchEvent(new Event('vygo:bank-payment'))");
  await waitFor("document.querySelector('.bank-payment-dialog img')?.src.includes('amount=2000')");
  await waitFor("document.querySelector('.order-money-overview')?.textContent.includes('Partially paid')");
  await evaluate("sessionStorage.setItem('bank.paid','3000');window.dispatchEvent(new Event('vygo:bank-payment'))");
  await waitFor("document.querySelector('.order-bank-payment-feedback')?.textContent.includes('Payment successful')");
  assert.ok(await evaluate("Boolean(document.querySelector('.bank-payment-dialog[open]'))"),'Popup survives order version update');
  assert.equal(await evaluate("document.querySelector('.bank-payment-dialog img')"),null,'Paid popup hides QR');
  assert.equal(await evaluate("document.querySelector('.payment-installment:first-child td:last-child').textContent"),'Paid','Paid replaces button');
  assert.equal(await evaluate("sessionStorage.getItem('bank.createCount')"),'1','No duplicate request on payment updates');
  await click('.bank-payment-dialog-close');
  await evaluate("sessionStorage.setItem('bank.received','1');window.dispatchEvent(new Event('vygo:bank-payment'))");
  await waitFor("!document.querySelector('.payment-installment:last-child .payment-installment-pay').disabled");
  for(const mode of ['disabled','no-account','error']){
    await evaluate('sessionStorage.setItem("bank.paymentMode",'+JSON.stringify(mode)+')');
    await click('.payment-installment:last-child .payment-installment-pay');
    await waitFor(mode==='error' ? "document.querySelector('.bank-payment-dialog [role=alert]')" : "document.querySelector('.bank-payment-dialog')?.textContent.includes('"+(mode==='disabled'?'not enabled':'No receiving account')+"')");
    assert.equal(await evaluate("document.querySelector('.bank-payment-dialog img')"),null);
    assert.equal(await evaluate("document.querySelector('.bank-payment-dialog .payment-installment-action')?.getAttribute('href')"), '/buyer/sales?source=order&kind=Payment&installmentKey=balance&amount=7000', 'Manual confirmation uses the selected balance and remaining amount');
    assert.equal(await evaluate("sessionStorage.getItem('bank.createCount')"), '1', 'Unavailable QR does not create a bank request');
    if(mode==='disabled'){
      await click('.bank-payment-dialog .payment-installment-action');
      await waitFor("!document.querySelector('.bank-payment-dialog') && document.querySelector('.quotation-form-dialog[open]')?.textContent.includes('7,000')");
      assert.ok(await evaluate("location.search.includes('installmentKey=balance')"));
      await navigate('/buyer/sales/order?tab=payment');
      await waitFor("document.querySelectorAll('.payment-installment').length===2");
      continue;
    }
    if(mode==='error'){
      await evaluate("sessionStorage.removeItem('bank.paymentMode')");
      await click('.bank-payment-dialog [role=alert] button');
      await waitFor("document.querySelector('.bank-payment-dialog img')?.src.includes('amount=7000')");
      assert.equal(await evaluate("sessionStorage.getItem('bank.lastKey')"),'balance','Balance request uses selected row');
    }
    await click('.bank-payment-dialog-close');
  }
  await evaluate("sessionStorage.removeItem('bank.paymentMode')");
  await evaluate(`sessionStorage.setItem('bank.role','Seller')`);
  await navigate('/seller/banking?state=qa-provider-return');
  await waitFor(`document.querySelectorAll('.bank-account-list li').length===2`);
  assert.equal(await evaluate(`location.pathname`), '/seller/account', 'Old bank links lead to account settings');
  assert.equal(await evaluate(`location.search`), '?state=qa-provider-return', 'Provider callback query survives the redirect');
  assert.equal(await evaluate(`location.hash`), '#banking', 'Old bank links focus the embedded section');
  assert.ok(await evaluate(`Boolean(document.querySelector('.ss-account-grid > .account-banking'))`), 'Banking is embedded in the existing account layout');
  assert.equal(await evaluate(`document.querySelectorAll('.ss-account h1').length`), 1, 'Account settings retain one page heading');
  assert.equal(await evaluate(`document.querySelector('.banking-open-button')`), null, 'No modal launcher replaces account settings');
  assert.ok(await evaluate(`document.querySelector('.bank-account-list').textContent.includes('•••• 6789')`));
  assert.ok(await evaluate(`!document.querySelector('.bank-account-list').textContent.includes('123456789')`));
  await click('.bank-account-list li:last-child summary');
  await click('.bank-account-list li:last-child .bank-account-actions button:first-child');
  await waitFor(`sessionStorage.getItem('bank.default')==='b'`);
  await waitFor(`document.querySelector('.bank-account-list li:last-child .banking-default')`);
  await checkNavigation();
  for(const width of [1440,320])await screenshot(width,'bank-accounts-'+width);
  await evaluate(`localStorage.setItem('vygo.locale','vi')`);
  await navigate('/seller/account');
  await waitFor(`document.querySelectorAll('.bank-account-list li').length===2 && document.querySelector('.account-banking').getAttribute('aria-busy')==='false'`);
  for(const width of [1536,1024,768,375,320])await screenshot(width,'account-banking-vi-'+width);
  assert.equal(await evaluate(`document.querySelectorAll('.ss-account-grid').length`),1,'Account details, membership and banking share one container');
  assert.equal(await evaluate(`document.querySelectorAll('.seller-navigation a[href="/seller/banking"]').length`),0,'No separate seller bank navigation item');
  await click('.banking-link-button');
  await waitFor(`document.querySelector('.account-banking [role="alert"]') && !document.querySelector('.banking-link-button').disabled`);
  assert.equal(await evaluate(`sessionStorage.getItem('bank.linkAttempts')`),'1','Connect uses the existing bank-link API and recovers from failure');
  await evaluate(`window.confirm=()=>false`);
  await click('.bank-account-list li:last-child summary');
  await click('.bank-account-list li:last-child .banking-unlink');
  assert.equal(await evaluate(`sessionStorage.getItem('bank.linkAttempts')`),'1','Cancelling unlink never calls the bank API');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['https://bankhub-sandbox.sepay.vn/*'] });
  await evaluate(`sessionStorage.setItem('bank.linkSuccess','true')`);
  const bankPageUrl = await evaluate('location.href');
  const bankMessage = (event, origin = 'https://bankhub-sandbox.sepay.vn', correctSource = true) => evaluate(`window.dispatchEvent(new MessageEvent('message', {origin:${JSON.stringify(origin)}, source:${correctSource ? "document.querySelector('.bank-link-dialog iframe').contentWindow" : 'window'}, data:{event:${JSON.stringify(event)}}}))`);
  for (const event of ['BANKHUB_CLOSE_LINK','FINISHED_BANK_ACCOUNT_LINK','FINISHED_BANK_ACCOUNT_UNLINK','BANKHUB_TOKEN_EXPIRED','BANKHUB_SESSION_EXPIRED']) {
    await click('.banking-link-button');
    await waitFor(`document.querySelector('.bank-link-dialog')?.open`);
    await bankMessage(event, 'https://untrusted.example');
    await bankMessage(event, 'https://bankhub-sandbox.sepay.vn', false);
    assert.ok(await evaluate(`document.querySelector('.bank-link-dialog')?.open`), 'Messages require the provider origin and current iframe source');
    const loads = Number(await evaluate(`sessionStorage.getItem('bank.accountLoads')`));
    await bankMessage(event);
    await waitFor(`!document.querySelector('.bank-link-dialog') && !document.querySelector('.banking-link-button').disabled`);
    await waitFor(`Number(sessionStorage.getItem('bank.accountLoads')) > ${loads}`);
    assert.equal(await evaluate('location.href'), bankPageUrl, 'Closing the provider keeps VYGO on the account page');
  }
  await click('.banking-link-button');
  await waitFor(`document.querySelector('.bank-link-dialog')?.open`);
  assert.equal(await evaluate(`document.querySelector('.bank-link-dialog header button')`), null, 'Only the SePay iframe provides a visible close button');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await waitFor(`!document.querySelector('.bank-link-dialog') && !document.querySelector('.banking-link-button').disabled`);
  await evaluate(`sessionStorage.removeItem('bank.linkSuccess')`);
  for(const mode of ['empty','disabled','load-error','sync-error']){
    await evaluate(`sessionStorage.setItem('bank.mode',${JSON.stringify(mode)})`);
    await reload();
    await waitFor(`document.querySelector('.account-banking')?.getAttribute('aria-busy')==='false'`);
    if(mode==='empty')assert.ok(await evaluate(`Boolean(document.querySelector('.banking-empty-state'))`));
    if(mode==='disabled')assert.ok(await evaluate(`document.querySelector('.banking-link-button').disabled && Boolean(document.querySelector('.banking-service-status'))`));
    if(mode.endsWith('error'))assert.ok(await evaluate(`Boolean(document.querySelector('.account-banking [role="alert"]'))`));
    if(mode==='sync-error')assert.equal(await evaluate(`document.querySelectorAll('.bank-account-list li').length`),2,'Saved bank accounts remain visible when provider sync fails');
  }
  await evaluate(`sessionStorage.removeItem('bank.mode');sessionStorage.setItem('bank.role','Buyer');localStorage.setItem('vygo.locale','en')`);
  const accountLoads=await evaluate(`sessionStorage.getItem('bank.accountLoads')`);
  await navigate('/buyer/account');
  await waitFor(`document.querySelector('.ss-account-membership')`);
  assert.equal(await evaluate(`document.querySelectorAll('.account-banking').length`),0,'Buyer account keeps its existing layout');
  assert.equal(await evaluate(`sessionStorage.getItem('bank.accountLoads')`),accountLoads,'Buyer account never loads seller banking');
  await evaluate(`sessionStorage.setItem('bank.role','Admin')`);
  await navigate('/admin/banking');
  await waitFor("location.pathname==='/admin/commissions'");
  assert.equal(await evaluate("document.querySelector('a[href=\"/admin/banking\"]')"),null,'Removed bank review page has no navigation link');
  await evaluate(`localStorage.setItem('vygo.locale','vi');sessionStorage.setItem('bank.role','Buyer')`);
  await navigate('/buyer/sales/order?tab=payment');
  await waitFor(`document.querySelector('.order-payment-schedule')?.textContent.includes('Các đợt thanh toán')`);
  assert.equal(await evaluate(`document.querySelector('.bank-payment-panel')`),null);
  assert.ok(await evaluate("Boolean(document.querySelector('.payment-installment:first-child .payment-installment-paid'))"));
  await click('.payment-installment:last-child .payment-installment-pay');
  await waitFor("document.querySelector('.bank-payment-dialog img')");
  await click('.bank-payment-dialog-heading button');
  assert.equal(exceptions.length,0,JSON.stringify(exceptions));
  console.log('PASS per-installment QR popup, no inline QR or manual dropdowns, correct selected keys, Escape and focus, idempotent reopen, partial/full receipt and paid status, disabled/no-account/retry states, embedded account banking, provider callback redirect, buyer isolation, default selection, link/unlink failure handling, empty/disabled/error states, removed admin bank review redirects to commissions, desktop/mobile layouts; zero JS exceptions.');
} finally {
  socket?.close(); browser.kill();
}
