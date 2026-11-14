import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5174'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19431', `--user-data-dir=${root}/.local/chrome-trade-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19431/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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
  await send('Page.addScriptToEvaluateOnNewDocument', { source: String.raw`(() => {
    const original=fetch.bind(window),json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
    const sellerId='11111111-1111-1111-1111-111111111111';
    const user=()=>JSON.parse(sessionStorage.getItem('trade.user')||'null');
    const now=()=>new Date().toISOString();
    const supplier={id:sellerId,displayName:'Viet Coffee QA',sellerType:'Company',province:'Đắk Lắk',descriptionVi:'Gian hàng cà phê phục vụ kiểm thử giao diện.',descriptionEn:'Coffee supplier for browser QA.',trustLevel:2,monthlyCapacityTons:20,categories:[{code:'coffee',nameVi:'Cà phê',nameEn:'Coffee'}],markets:[],verifiedAt:now(),verificationScope:'Coffee packing',verificationValidUntil:'2027-01-01T00:00:00Z',createdAt:now(),updatedAt:now()};
    const all=()=>JSON.parse(localStorage.getItem('trade.rfqs')||'[]');
    const membership=()=>({plan:localStorage.getItem('trade.member')?'MemberDemo':'Free',demo:!!localStorage.getItem('trade.member'),validUntil:localStorage.getItem('trade.member')?'2027-01-01':null,rfqUsed:all().length,rfqLimit:localStorage.getItem('trade.member')?30:3,matchingLimit:localStorage.getItem('trade.member')?20:5,advancedMatching:!!localStorage.getItem('trade.member'),period:'2026-11'});
    window.fetch=async(input,init={})=>{
      const url=new URL(typeof input==='string'?input:input.url,location.origin),path=url.pathname;
      if(!path.startsWith('/api/'))return original(input,init);
      if(path.endsWith('/csrf'))return json({token:'qa'});
      if(path.endsWith('/refresh'))return user()?json({accessToken:'qa',expiresAt:'2099-01-01',user:user()}):json({},401);
      if(path.includes('/workspaces/'))return json({});
      if(path==='/api/v1/onboarding')return json([{role:user().roles[0],completed:true,version:'1',draft:user().roles[0]==='Buyer'?{step:3,profile:{companyName:'Buyer QA',taxId:'BUYER-VAT-QA',businessAddress:'Billing address QA',deliveryAddress:'Warehouse QA, Hamburg',recipientName:'Recipient QA',currency:'EUR',paymentTerms:'Payment after agreement',packaging:'25 kg bags',sampleRequirements:'Confirm sample costs',country:'FR',contactName:'Buyer QA',contactEmail:'qa@test.example',category:'coffee',quantity:'5',unit:'tons',frequency:'monthly',verificationLevel:'1',certificates:[]}}:{company:{companyName:'Viet Coffee QA'},products:[],certificates:[],step:3}}]);
      if(path==='/api/v1/membership')return json(membership());
      if(path==='/api/v1/membership/demo'){localStorage.setItem('trade.member','1');return json(membership())}
      if(path==='/api/v1/matching')return json({items:[{sellerId,name:supplier.displayName,province:supplier.province,trustLevel:2,score:100,reviewedScope:'Coffee packing',validUntil:'2027-01-01',reasons:[{code:'Category',value:'coffee',reviewed:false},{code:'Trust',value:'L2',reviewed:true},...(membership().advancedMatching?[{code:'Market',value:'EU',reviewed:false}]:[])],warnings:['QuantityNotConfirmed','NotExportEligibility']}],totalCount:1,limit:membership().matchingLimit,advanced:membership().advancedMatching,policyVersion:'2026-11-11',category:'coffee',minimumLevel:1});
      if(path==='/api/v1/suppliers/'+sellerId)return json(supplier);
      if(path==='/api/v1/rfqs'&&init.method==='POST'){
        const body=JSON.parse(init.body);
        if(sessionStorage.getItem('trade.failSend'))return json({errorCode:'RFQ_LIMIT_REACHED'},409);
        const rows=all(),previous=rows.find(r=>r.requestKey===body.requestKey);if(previous)return json({...previous,isBuyer:true});
        const row={...body,id:crypto.randomUUID(),buyerName:'Buyer QA',sellerName:supplier.displayName,status:'Submitted',version:'1',createdAt:now(),updatedAt:now(),events:[{actorRole:'Buyer',action:'Submit',message:body.message,createdAt:now()}]};rows.push(row);localStorage.setItem('trade.rfqs',JSON.stringify(rows));return json({...row,isBuyer:true});
      }
      if(path==='/api/v1/rfqs'){const rows=all().filter(r=>(!url.searchParams.get('kind')||r.kind===url.searchParams.get('kind'))&&(!url.searchParams.get('status')||r.status===url.searchParams.get('status')));return json({items:rows.map(r=>({...r,isBuyer:user().roles.includes('Buyer')})),page:1,totalPages:1,totalCount:rows.length});}
      if(path.startsWith('/api/v1/rfqs/')){
        const rows=all(),row=rows.find(r=>r.id===path.split('/')[4]);if(!row)return json({errorCode:'RFQ_NOT_FOUND'},404);
        if(path.endsWith('/actions')){const body=JSON.parse(init.body);row.status={Respond:'Responded',Close:'Closed',Cancel:'Cancelled',Decline:'Declined'}[body.action];row.version=String(Number(row.version)+1);row.events.push({actorRole:user().roles[0],action:body.action,message:body.message,createdAt:now()});localStorage.setItem('trade.rfqs',JSON.stringify(rows));}
        return json({...row,isBuyer:user().roles.includes('Buyer')});
      }
      return json({});
    }
  })()` })
  await navigate('/')
  const buyer={id:'22222222-2222-2222-2222-222222222222',displayName:'Buyer QA',companyName:'Buyer QA',email:'buyer@qa.test',roles:['Buyer']}
  const seller={id:'33333333-3333-3333-3333-333333333333',displayName:'Seller QA',companyName:'Viet Coffee QA',email:'seller@qa.test',roles:['Seller']}
  await evaluate(`localStorage.clear();sessionStorage.clear();localStorage.setItem('vygo.locale','vi');sessionStorage.setItem('trade.user',JSON.stringify(${JSON.stringify(buyer)}))`)
  await navigate('/buyer/profile'); await waitFor('document.querySelector(".buyer-needs-card")')
  assert.ok(await evaluate('document.body.innerText.includes("BUYER-VAT-QA") && document.body.innerText.includes("Warehouse QA, Hamburg")'))
  for(const width of [1440,375]) await screenshot(width,`buyer-profile-${width}`)
  await evaluate(`localStorage.setItem('trade.rfqs',JSON.stringify([{id:'sample-qa',kind:'Sample',subject:'Sample QA request',sellerName:'Viet Coffee QA',status:'Responded',updatedAt:new Date().toISOString()}]))`)
  await navigate('/buyer/samples'); await waitFor('document.querySelector(".rfq-subject")')
  assert.ok(await evaluate('document.querySelector(".rfq-subject").textContent.includes("Sample QA")'))
  await evaluate(`(() => {const e=document.querySelector('.buyer-request-filter select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'Cancelled');e.dispatchEvent(new Event('change',{bubbles:true}));})()`)
  await waitFor('document.querySelector(".rfq-empty")')
  await evaluate(`localStorage.removeItem('trade.rfqs')`)
  await navigate('/buyer/matching'); await waitFor('document.querySelector(".trade-card")')
  for(const width of [1440,375,320])await screenshot(width,`trade-matching-${width}`)
  await click('a[href^="/buyer/rfqs/new"]'); await waitFor('document.querySelector(".trade-form")')
  assert.equal(await evaluate('document.querySelector(".trade-form select[data-field-size=standard]").value'),'EUR')
  assert.ok(await evaluate('Array.from(document.querySelectorAll(".trade-form input")).some(e=>e.value==="Warehouse QA, Hamburg")'))
  await evaluate(`(() => {const set=(e,v)=>{Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}))};set(document.querySelector('.trade-form > fieldset > label input'),'Coffee RFQ QA');set(document.querySelector('.trade-form > fieldset > label textarea'),'Please provide pricing and delivery terms.');set(document.querySelector('.trade-form fieldset fieldset input'),'Coffee beans');})()`)
  for(const width of [1440,375,320])await screenshot(width,`trade-rfq-new-${width}`)
  await click('.language-switch button[aria-label="English"]'); await waitFor('document.documentElement.lang === "en"')
  assert.equal(await evaluate('document.querySelector(".trade-form > fieldset > label input").value'),'Coffee RFQ QA')
  await click('.language-switch button[aria-label="Tiếng Việt"]'); await waitFor('document.documentElement.lang === "vi"')
  await send('Emulation.setDeviceMetricsOverride', { width:1440, height:900, deviceScaleFactor:1, mobile:false })
  const widths=await evaluate('({short:document.querySelector(".trade-form input[data-field-size=short]").getBoundingClientRect().width,text:document.querySelector(".trade-form input[data-field-size=text]").getBoundingClientRect().width})')
  assert.ok(widths.short<=160&&widths.text<=480,JSON.stringify(widths))
  await evaluate(`sessionStorage.setItem('trade.failSend','1')`)
  await click('.trade-form > button[type=submit]'); await waitFor('document.querySelector(".trade-form [role=alert]")')
  assert.equal(await evaluate('document.querySelector(".trade-form > fieldset > label input").value'),'Coffee RFQ QA')
  await evaluate(`sessionStorage.removeItem('trade.failSend')`)
  await click('.trade-form > button[type=submit]'); await waitFor('document.querySelector(".trade-timeline")')
  const detailPath=await evaluate('location.pathname')
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("trade.rfqs")).length'),1)
  await evaluate(`sessionStorage.setItem('trade.user',JSON.stringify(${JSON.stringify(seller)}))`)
  await navigate(detailPath.replace('/buyer/requests/', '/seller/requests/')); await waitFor('document.querySelector(".trade-form textarea")')
  await evaluate(`(() => {const e=document.querySelector('.trade-form textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'We can supply this coffee; please confirm the requested specifications.');e.dispatchEvent(new Event('input',{bubbles:true}));})()`)
  await click('.trade-form button[type=submit]'); await waitFor('document.querySelector(".trade-status")?.textContent.includes("Đã phản hồi")')
  for(const width of [1440,320])await screenshot(width,`trade-rfq-response-${width}`)
  await evaluate(`sessionStorage.setItem('trade.user',JSON.stringify(${JSON.stringify(buyer)}))`)
  await navigate(detailPath); await waitFor('document.querySelector(".trade-form textarea")')
  await evaluate(`(() => {const e=document.querySelector('.trade-form textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Thanks; this conversation is complete.');e.dispatchEvent(new Event('input',{bubbles:true}));})()`)
  await click('.trade-form button[type=submit]'); await waitFor('document.querySelector(".trade-status")?.textContent.includes("Đã kết thúc")')
  assert.equal(await evaluate('document.querySelectorAll(".trade-timeline li").length'),3)
  assert.equal(await evaluate('document.querySelectorAll(".trade-form").length'),0)
  await navigate('/plans'); await waitFor('document.querySelector(".trade-consent input")')
  assert.ok(await evaluate('document.querySelector(".trade-member button").disabled'))
  await click('.trade-consent input'); await click('.trade-member button'); await waitFor('document.querySelector(".trade-member")?.textContent.includes("Member · DEMO")')
  for(const width of [1440,375,320])await screenshot(width,`trade-plans-demo-${width}`)
  await evaluate(`localStorage.setItem('vygo.locale','en')`)
  await navigate('/buyer/matching'); await waitFor('document.querySelector(".trade-card")')
  assert.ok(await evaluate('document.body.innerText.includes("Declared market: EU")'))
  await screenshot(320,'trade-matching-en-320')
  await navigate('/rfqs'); await waitFor('document.querySelector(".rfq-table")')
  await screenshot(320,'trade-rfq-list-en-320')
  assert.equal(exceptions.length,0,JSON.stringify(exceptions))
  console.log('PASS matching, RFQ send/failure/retry, Seller response, Buyer close, explicit demo activation, VI/EN, 320/375/1440px, zero JS exceptions')
  await send('Browser.close').catch(()=>{})
} finally { socket?.close(); if(browser.exitCode===null)browser.kill() }
