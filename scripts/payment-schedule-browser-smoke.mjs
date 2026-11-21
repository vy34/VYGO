import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5175'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19471', `--user-data-dir=${root}/.local/chrome-payment-schedule-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19471/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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
    const terms = {timeZoneId:'Asia/Ho_Chi_Minh',lines:[{id:'11111111-1111-4111-8111-111111111111',label:'Advance / Deposit',amountType:'Percentage',value:30,trigger:'OrderConfirmed',days:3,dueOn:null,requiredBeforeDelivery:true},{id:'22222222-2222-4222-8222-222222222222',label:'Balance',amountType:'Balance',value:0,trigger:'EachReceipt',days:30,dueOn:null,requiredBeforeDelivery:false}]};
    const line = {id:'line',name:'Coffee',unit:'tons',quantity:10,unitPrice:1596000,total:15960000,net:15960000,tax:0,discount:0,discountRate:0,taxRate:0,taxTreatment:'NotDeclared',specifications:'',accepted:0,delivered:4,issued:0,received:0,invoiced:0,reserved:0,closedQuantity:0};
    const document = (id='order') => {
      const legacy=sessionStorage.getItem('qa.mode')==='legacy', proposal=JSON.parse(sessionStorage.getItem('qa.proposal')||'null'), agreed=JSON.parse(sessionStorage.getItem('qa.accepted')||'null')||terms;
      const base={id,number:id==='quote'?'QUO-QA':id==='delivery'?'DEL-QA':id==='payment'?'PAY-QA':'ORD-QA',kind:id==='quote'?'Quotation':id==='delivery'?'Delivery':id==='payment'?'Payment':'Order',organizationId:'seller',buyerId:'buyer',rfqId:'rfq',rootId:'order',sourceId:id==='delivery'||id==='payment'?'order':null,revision:1,version:'v'+(sessionStorage.getItem('qa.revision')||'1'),state:id==='quote'?'Draft':id==='delivery'?'Confirmed':'Accepted',isBuyer:!seller(),buyerName:'QA Buyer',sellerName:'QA Seller',market:'Domestic',currency:'VND',validUntil:'2099-01-01',destination:'Warehouse',paymentTerms:'30 days',packaging:'',notes:'',internalNotes:'',externalReference:'BANK-QA',issuer:'QA bank statement',fee:0,feeTaxRate:0,documentDiscount:0,paidAmount:2000000,paid:0,total:15960000,neededOn:null,incoterm:'',incotermPlace:'',createdAt:now,updatedAt:now,lines:[line],events:[],approvals:[],holds:[],files:[],sources:[],allowedActions:id==='quote'?['Edit','SendQuote']:id==='delivery'?!seller()&&!sessionStorage.getItem('qa.received')?['AcknowledgeDelivery']:[]:['Create:Payment','Create:Delivery','Create:Advance','Hold','Close','Finalize'],money:{expected:15960000,declaredPending:1000000,received:2000000,refunded:0,netReceived:2000000,outstanding:13960000,overpaid:0,invoiceApplied:0}};
      if(id==='payment')return {...base,kind:JSON.parse(sessionStorage.getItem('qa.lastSaved')||'null')?.kind||'Payment',files:JSON.parse(sessionStorage.getItem('qa.proofs')||'[]'),state:sessionStorage.getItem('qa.lastSaved')&&!sessionStorage.getItem('qa.lastAction')?'Draft':'Confirmed',paidAmount:2788000,paymentDate:'2026-11-19',paymentSource:'UserRecorded',allowedActions:sessionStorage.getItem('qa.lastSaved')&&!sessionStorage.getItem('qa.lastAction')?['Edit','Confirm']:[],lines:[]};
      if(id==='delivery')return {...base,goodsReceivedOn:sessionStorage.getItem('qa.received')||null};
      return {...base,paymentScheduleTerms:legacy?null:agreed,paymentSchedule:{terms:legacy?null:agreed,revision:Number(sessionStorage.getItem('qa.revision')||'1'),active:true,today:'2026-11-19',due:legacy?0:2788000,overdue:legacy?0:2788000,beforeDeliveryOutstanding:legacy?0:2788000,nextDueOn:null,nextDueAmount:0,proposal,canPropose:!proposal,canReview:!!proposal&&proposal.proposedByBuyer!==!seller(),canWithdraw:!!proposal&&proposal.proposedByBuyer===!seller(),installments:legacy?[]:[{key:'11111111111141118111111111111111',lineId:terms.lines[0].id,label:'Advance / Deposit',trigger:'OrderConfirmed',dueOn:'2026-11-14',amount:4788000,received:2000000,pending:1000000,outstanding:2788000,overdueDays:5,requiredBeforeDelivery:true,receipts:[{documentId:'payment',number:'PAY-QA',amount:2000000,paidOn:'2026-11-12'}]},{key:'22222222222242228222222222222222:remaining',lineId:terms.lines[1].id,label:'Balance',trigger:'EachReceipt',dueOn:null,amount:11172000,received:0,pending:0,outstanding:11172000,overdueDays:0,requiredBeforeDelivery:false,receipts:[]}]}};
    };
    window.fetch=async(input,init={})=>{
      const u=new URL(typeof input==='string'?input:input.url,location.origin),p=u.pathname;
      if(!p.startsWith('/api/'))return original(input,init);
      if(p.endsWith('/csrf'))return json({token:'qa'});
      if(p.endsWith('/refresh'))return json({accessToken:'qa',expiresAt:'2099-01-01',user:{id:seller()?'seller':'buyer',displayName:'QA',email:'qa@test.test',roles:[seller()?'Seller':'Buyer']}});
      if(p==='/api/v1/onboarding')return json([{role:seller()?'Seller':'Buyer',completed:true,version:'1',draft:{step:3,company:{companyName:'QA'},products:[],certificates:[],profile:{companyName:'QA'}}}]);
      if(p.includes('/workspaces/'))return json({});
      if(p.endsWith('/files')&&init.method==='POST'){const file={id:init.body.get('requestKey'),name:init.body.get('file').name,shared:init.body.get('shared')==='true'};sessionStorage.setItem('qa.proofs',JSON.stringify([file]));return json(file);}
      if(p.endsWith('/payment-schedule')){const b=JSON.parse(init.body);sessionStorage.setItem('qa.lastCommand',JSON.stringify(b));if(b.action==='Propose')sessionStorage.setItem('qa.proposal',JSON.stringify({terms:b.terms,proposedByBuyer:!seller(),reason:b.reason,createdAt:now}));if(b.action==='Accept'){sessionStorage.setItem('qa.accepted',JSON.stringify(JSON.parse(sessionStorage.getItem('qa.proposal')).terms));sessionStorage.setItem('qa.revision','2');sessionStorage.removeItem('qa.proposal');}return json(document());}
      if(p.endsWith('/quote')&&init.method==='PUT'){const b=JSON.parse(init.body);sessionStorage.setItem('qa.lastQuoted',JSON.stringify(b));return json({...document('quote'),paymentScheduleTerms:b.paymentScheduleTerms});}
      if(p.endsWith('/actions')){const b=JSON.parse(init.body);if(b.action==='SendQuote')return json({...document('quote'),state:'Published',allowedActions:['Revise']});sessionStorage.setItem('qa.lastAction',JSON.stringify(b));if(b.action==='AcknowledgeDelivery'){sessionStorage.setItem('qa.received',b.occurredOn);return json(document('delivery'));}return json(document('payment'));}
      if(p.endsWith('/flow'))return json({orderId:'order',completedAt:null,canManageCases:true,documents:[document(),document('delivery'),document('payment')],lines:[{lineId:'line',name:'Coffee',unit:'tons',ordered:10,shipped:4,received:0,accepted:0,returned:0,closed:0,invoiced:0}],completionBlockers:['UNFULFILLED_QUANTITY','OUTSTANDING_BALANCE'],cases:[],invoiced:0,credited:0,paid:2000000,outstanding:13960000,unallocated:0});
      if(p==='/api/v1/sales/documents'&&init.method==='POST'){const b=JSON.parse(init.body);sessionStorage.setItem('qa.lastSaved',JSON.stringify(b));return json({...document('payment'),state:'Draft',version:'v1',allowedActions:seller()?['Edit','Confirm']:['Edit','SubmitPayment'],paymentApplications:b.paymentApplications,paymentDate:b.paymentDate,paidAmount:b.paidAmount,events:[{actorId:seller()?'seller':'buyer',action:'Create',message:'',createdAt:now}]});}
      if(p==='/api/v1/sales/documents')return json({items:[document()],totalCount:1,totalPages:1,page:1});
      if(p.endsWith('/order'))return json(document());
      if(p.endsWith('/delivery'))return json(document('delivery'));
      if(p.endsWith('/payment'))return json(document('payment'));
      if(p.endsWith('/quote'))return json(document('quote'));
      return json([]);
    };
  })()` });
  const clickText = async (selector, text) => { await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(e=>e.textContent.includes(${JSON.stringify(text)})).click()`); await new Promise(resolve=>setTimeout(resolve,100)); };
  const setValue = async (selector,value) => {await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const proto=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`);};
  await navigate('/');
  await evaluate(`localStorage.setItem('vygo.locale','en');sessionStorage.setItem('qa.role','Seller')`);
  if (!process.env.VYGO_PAYMENT_TERMS_ONLY) {
  await navigate('/seller/sales?kind=Order');
  await waitFor(`document.querySelector('.marketplace-payment-deadline')?.textContent.includes('Overdue')`);
  await navigate('/seller/sales/order');
  await waitFor(`document.querySelector('.order-payment-schedule')`);
  assert.ok(await evaluate(`document.querySelector('.order-payment-schedule').textContent.includes('2,788,000')`));
  assert.ok(await evaluate(`document.querySelector('.order-payment-schedule').textContent.includes('Overdue 5 days')`));
  assert.ok(await evaluate(`document.querySelector('.order-payment-schedule').textContent.includes('Awaiting due trigger')`));
  for(const width of [1440,768,375,320])await screenshot(width,'payment-schedule-en-'+width);
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await clickText('.payment-schedule-actions button','Change schedule');
  await setValue('.payment-schedule-command .payment-schedule-editor > label select','staged');
  await waitFor(`document.querySelectorAll('.payment-schedule-command .payment-schedule-line').length===3`);
  await setValue('.payment-schedule-command > label textarea','Split into three agreed payments');
  await clickText('.payment-schedule-command > .payment-schedule-actions button','Propose payment schedule');
  await waitFor(`document.querySelector('.payment-schedule-proposal')`);
  assert.equal(await evaluate(`JSON.parse(sessionStorage.getItem('qa.lastCommand')).terms.lines.length`),3);
  await evaluate(`sessionStorage.setItem('qa.role','Buyer')`);
  await navigate('/buyer/sales/order');
  await waitFor(`document.querySelector('.payment-schedule-actions')?.textContent.includes('Accept new schedule')`);
  await clickText('.payment-schedule-actions button','Accept new schedule');
  await setValue('.payment-schedule-command > label textarea','Agreed to the new payment dates');
  await clickText('.payment-schedule-command > .payment-schedule-actions button','Accept new schedule');
  await waitFor(`document.querySelector('.order-payment-schedule h4').textContent.includes('Revision 2')`);
  assert.equal(await evaluate(`JSON.parse(sessionStorage.getItem('qa.lastCommand')).action`),'Accept');
  await evaluate(`sessionStorage.setItem('qa.mode','legacy')`);
  await navigate('/buyer/sales/order');
  await waitFor(`document.querySelector('.payment-schedule-warning')?.textContent.includes('No agreed schedule')`);
  assert.equal(await evaluate(`document.querySelectorAll('.payment-schedule-table tbody tr').length`),0);
  await evaluate(`sessionStorage.removeItem('qa.mode');sessionStorage.setItem('qa.role','Seller')`);
  await navigate('/seller/sales/order');
  await waitFor(`document.querySelector('.payment-schedule-table tbody a')`);
  await click('.payment-schedule-table tbody a');
  await waitFor(`location.search.includes('kind=Payment')&&document.querySelector('.sales-footer-actions button[type=submit]')`);
  await click('.sales-footer-actions button[type=submit]');
  await waitFor(`document.querySelector('.vygo-notice-dialog[open]')`);
  assert.ok(await evaluate(`document.querySelector('.vygo-notice-dialog').textContent.includes('Attach evidence')`));
  await click('.vygo-notice-dialog footer button');
  await waitFor(`document.activeElement?.hasAttribute('data-add-sales-file')`);
  assert.ok(await evaluate(`document.querySelector('.sales-tabs [aria-selected=true]').textContent.includes('Payment proof')`));
  assert.equal(await evaluate(`sessionStorage.getItem('qa.lastSaved')`),null,'Missing evidence must not save or submit');
  await evaluate(`(()=>{const e=document.querySelector('.sales-attachments input[type=file]'),dt=new DataTransfer();dt.items.add(new File(['%PDF-1.4 proof'],'proof.pdf',{type:'application/pdf'}));e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await click('.sales-footer-actions button[type=submit]');
  await waitFor(`sessionStorage.getItem('qa.lastSaved')&&location.pathname==='/seller/sales/payment'`);
  const saved = await evaluate(`JSON.parse(sessionStorage.getItem('qa.lastSaved'))`);
  assert.equal(saved.paidAmount,1788000);assert.equal(saved.paymentApplications[0].amount,1788000);assert.ok(saved.paymentDate);
  assert.equal(await evaluate(`JSON.parse(sessionStorage.getItem('qa.lastAction')).action`),'Confirm');
  await clickText('.sales-tabs button','Payment proof');
  await waitFor(`document.querySelector('.sales-attachment-list')?.textContent.includes('proof.pdf')`);
  await screenshot(1440,'sales-attachments-files-1440');
  await screenshot(375,'sales-attachments-files-375');
  await evaluate(`sessionStorage.setItem('qa.role','Buyer')`);
  await navigate('/buyer/sales/delivery');
  await waitFor(`document.querySelector('.sales-toolbar')?.textContent.includes('Confirm goods received')`);
  await clickText('.sales-toolbar button','Confirm goods received');
  await setValue('.sales-action-box textarea','Received all goods in this shipment');
  await click('.sales-action-box input[type=checkbox]');
  await click('.sales-action-box button[type=submit]');
  await waitFor(`sessionStorage.getItem('qa.received')`);
  assert.equal(await evaluate(`JSON.parse(sessionStorage.getItem('qa.lastAction')).action`),'AcknowledgeDelivery');
  await evaluate(`sessionStorage.setItem('qa.role','Seller')`);
  await navigate('/seller/sales/order');
  await waitFor(`document.querySelector('.sales-tabs')`);
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.sales-tabs [role=tab]'),tab=>tab.textContent)`),['Progress & reconciliation','Activity & history','Lines','Payment schedule','Costs','Delivery','Attachments','Notes','VYGO commission']);
  await clickText('.sales-tabs button','Attachments');
  await waitFor(`document.querySelector('.sales-attachments-empty')`);
  assert.ok(await evaluate(`document.querySelector('.sales-attachments-heading').textContent.includes('0 / 10')`));
  assert.equal(await evaluate(`document.querySelector('[data-add-sales-file]')`),null,'Read-only order must respect upload permissions');
  await screenshot(1440,'sales-attachments-empty-1440');
  await screenshot(375,'sales-attachments-empty-375');
  await clickText('.sales-tabs button','Activity & history');
  await waitFor(`document.querySelector('.order-process') && document.querySelector('.sales-history')`);
  await screenshot(1440,'order-merged-history-1440');
  await navigate('/seller/sales?source=order&kind=Advance');
  await waitFor(`document.querySelector('dialog[open] .payment-document.is-editing')`);
  assert.equal(await evaluate(`document.querySelectorAll('.sales-tabs button').length`),4);
  assert.ok(await evaluate(`Boolean(document.querySelector('.payment-summary'))`));
  assert.ok(await evaluate(`Boolean(document.querySelector('#cash-payment-date'))`));
  await screenshot(1440,'advance-form-en-1440');
  await screenshot(375,'advance-form-en-375');
  for(const role of ['Seller','Buyer'])for(const kind of ['Advance','Payment','Refund']){
    await evaluate(`sessionStorage.setItem('qa.role',${JSON.stringify(role)});sessionStorage.removeItem('qa.lastSaved');sessionStorage.removeItem('qa.lastAction');sessionStorage.removeItem('qa.proofs')`);
    await navigate('/'+role.toLowerCase()+'/sales?source=order&kind='+kind);
    await waitFor(`document.querySelector('.sales-footer-actions button[type=submit]')`);
    await click('.sales-footer-actions button[type=submit]');
    await waitFor(`document.querySelector('.vygo-notice-dialog[open]')`);
    assert.ok(await evaluate(`document.querySelector('.vygo-notice-dialog').textContent.includes('Attach evidence')`));
    await click('.vygo-notice-dialog footer button');
    await waitFor(`document.activeElement?.hasAttribute('data-add-sales-file')`);
    assert.equal(await evaluate(`sessionStorage.getItem('qa.lastSaved')`),null,role+' '+kind+' must require evidence');
    // Retrying while already on the proof tab must restore focus as well.
    await click('.sales-footer-actions button[type=submit]');
    await waitFor(`document.querySelector('.vygo-notice-dialog[open]')`);
    assert.ok(await evaluate(`document.querySelector('.vygo-notice-dialog').textContent.includes('Attach evidence')`));
    await click('.vygo-notice-dialog footer button');
    await waitFor(`document.activeElement?.hasAttribute('data-add-sales-file')`);
    await evaluate(`(()=>{const e=document.querySelector('.sales-attachments input[type=file]'),dt=new DataTransfer();dt.items.add(new File(['%PDF-1.4 proof'],'proof.pdf',{type:'application/pdf'}));e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await waitFor(`document.querySelector('.sales-attachment-list').textContent.includes('proof.pdf')`);
    await click('.rfq-attachment-remove');
    await click('.sales-footer-actions button[type=submit]');
    await waitFor(`document.querySelector('.vygo-notice-dialog[open]')`);
    assert.ok(await evaluate(`document.querySelector('.vygo-notice-dialog').textContent.includes('Attach evidence')`));
    await click('.vygo-notice-dialog footer button');
    await waitFor(`document.activeElement?.hasAttribute('data-add-sales-file')`);
    assert.equal(await evaluate(`sessionStorage.getItem('qa.lastSaved')`),null,'Removing evidence must block submission again');
  }
  }
  await evaluate(`sessionStorage.setItem('qa.role','Seller');sessionStorage.setItem('qa.mode','legacy')`);
  await navigate('/seller/sales/quote?edit=1');
  await waitFor(`document.querySelector('.sales-tabs')`);
  const paymentTermsSelector = '[data-quotation-field="paymentTerms"] select';
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(paymentTermsSelector)}).selectedOptions[0].textContent`),'30 days','Keep legacy terms until the user chooses a schedule');
  await clickText('.sales-tabs button','Payment schedule');
  assert.equal(await evaluate(`document.querySelectorAll('.payment-schedule-line').length`),0);
  await clickText('.sales-tabs button','Lines');
  await setValue(paymentTermsSelector,'custom');
  await waitFor(`document.querySelector('.sales-tabs [aria-selected=true]').textContent.includes('Payment schedule')`);
  assert.equal(await evaluate(`document.querySelectorAll('.payment-schedule-line').length`),1,'Custom terms initialize an editable schedule');
  await setValue(paymentTermsSelector,'depositCredit');
  await clickText('.sales-tabs button','Payment schedule');
  await waitFor(`document.querySelector('.payment-schedule-editor')`);
  assert.equal(await evaluate(`document.querySelectorAll('.payment-schedule-line').length`),2);
  assert.equal(await evaluate(`document.querySelectorAll('.payment-schedule-line')[1].querySelector('select').value`),'Balance');
  assert.ok(await evaluate(`Array.from(document.querySelectorAll('.payment-schedule-line')[1].querySelectorAll('select')).some(e=>e.value==='FullReceipt')`));
  assert.equal(await evaluate(`document.querySelectorAll('.payment-schedule-line')[1].querySelector('input[type=number]').value`),'15');
  assert.ok(await evaluate(`!document.querySelector('.payment-schedule-editor').textContent.includes('Payment template')`),'No duplicate template selector in the schedule tab');
  await setValue(paymentTermsSelector,'staged');
  await waitFor(`document.querySelectorAll('.payment-schedule-line').length===3`);
  await setValue('.payment-schedule-line .payment-schedule-trigger select','FixedDate');
  await setValue('.payment-schedule-line input[type=date]','2026-12-01');
  assert.equal(await evaluate(`document.querySelector('.payment-schedule-line .localized-date-input input[type=text]').value`),'01/12/2026');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.payment-schedule-line .localized-date-picker')).opacity`),'0','The native date picker must be hidden');
  await evaluate(`document.querySelector('.payment-schedule-editor').scrollIntoView({block:'start'})`);
  await screenshot(1440,'payment-schedule-editor-en-1440');
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(paymentTermsSelector)}).value`),'custom','Editing an installment marks payment terms as custom');
  await send('Emulation.setDeviceMetricsOverride',{width:375,height:900,deviceScaleFactor:1,mobile:true});
  await evaluate(`document.querySelector('.payment-schedule-editor').scrollIntoView({block:'start'})`);
  await screenshot(375,'payment-schedule-editor-en-375');
  assert.ok(await evaluate(`document.querySelector('.payment-schedule-editor').getBoundingClientRect().top<innerHeight/2`));
  await click('.quotation-send-fields input[type=checkbox]');
  await click('.sales-footer-actions button[type=submit]');
  await waitFor(`sessionStorage.getItem('qa.lastQuoted')`);
  assert.equal(await evaluate(`JSON.parse(sessionStorage.getItem('qa.lastQuoted')).paymentScheduleTerms.lines.length`),3);
  assert.equal(await evaluate(`JSON.parse(sessionStorage.getItem('qa.lastQuoted')).paymentScheduleTerms.lines[0].dueOn`),'2026-12-01');
  await evaluate(`localStorage.setItem('vygo.locale','vi');sessionStorage.removeItem('qa.mode')`);
  await navigate('/seller/sales/order');
  await waitFor(`document.querySelector('.order-payment-schedule')?.textContent.includes('Lịch thanh toán')`);
  assert.ok(await evaluate(`document.querySelector('.order-payment-schedule').textContent.includes('Quá hạn 5 ngày')`));
  await screenshot(320,'payment-schedule-vi-320');
  assert.equal(exceptions.length,0,JSON.stringify(exceptions));
  console.log(process.env.VYGO_PAYMENT_TERMS_ONLY ? 'PASS unified payment terms: header selection creates installments, receipt-based deadlines, no duplicate selector, custom edits and saved schedule; zero JS exceptions' : 'PASS payment schedule and mandatory cash evidence: buyer/seller Advance/Payment/Refund blocked without proof, proof tab and upload focus, repeated submission, removed proof, seller receipt with shared evidence, payment allocation, receipt acknowledgment, templates, VI/EN, responsive layouts; zero JS exceptions');
  await send('Browser.close').catch(()=>{});
} finally { socket?.close(); if(browser.exitCode===null)browser.kill() }
