import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5175'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19439', `--user-data-dir=${root}/.local/chrome-sales-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19439/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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
    const original=fetch.bind(window),json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}});
    const user=()=>JSON.parse(sessionStorage.getItem('sales.user')||'null'),now=()=>new Date().toISOString();
    const rows=()=>JSON.parse(localStorage.getItem('sales.docs')||'[]'),save=x=>localStorage.setItem('sales.docs',JSON.stringify(x));
    window.fetch=async(input,init={})=>{
      const url=new URL(typeof input==='string'?input:input.url,location.origin),p=url.pathname;
      if(!p.startsWith('/api/'))return original(input,init);
      if(p.endsWith('/csrf'))return json({token:'qa'});
      if(p.endsWith('/refresh'))return user()?json({accessToken:'qa',expiresAt:'2099-01-01',user:user()}):json({},401);
      if(p.includes('/workspaces/'))return json({});
      if(p==='/api/v1/onboarding')return json([{role:user().roles[0],completed:true,version:'1',draft:{step:3,company:{companyName:'QA seller'},products:[],certificates:[],profile:{companyName:'QA buyer',country:'VN',contactName:'QA',contactEmail:'qa@example.test',category:'coffee',quantity:'10',unit:'tons',frequency:'monthly',verificationLevel:'0'}}}]);
      if(p==='/api/v1/sales/team')return json([{organizationId:'seller',userId:'seller',name:'QA seller',role:'Owner',accepted:true,active:true}]);
      if(p==='/api/v1/suppliers/supplier')return json({id:'supplier',displayName:'QA seller',trustLevel:0,categories:[],markets:[],sellerType:'Company',province:'Dak Lak'});
      if(p==='/api/v1/products')return json({items:[],page:1,totalPages:0,totalCount:0});
      if(p==='/api/v1/rfqs'&&init.method==='POST'){const b=JSON.parse(init.body);sessionStorage.setItem('sales.rfqSent',JSON.stringify(b));return json({...b,id:'rfq-new',buyerName:'QA buyer',sellerName:'QA seller',status:'Submitted',version:'1',isBuyer:true,createdAt:now(),updatedAt:now(),events:[]});}
      if(p.startsWith('/api/v1/rfqs/'))return json({id:'rfq-qa',sellerId:'supplier',buyerName:'QA buyer',sellerName:'QA seller',subject:'Coffee sourcing',events:[],isBuyer:user().roles.includes('Buyer'),createdAt:now(),updatedAt:now(),kind:'Quotation',status:'Responded',version:'1',message:'Coffee request for QA',items:[{name:'Coffee',quantity:10,unit:'tons',specifications:'Grade A'}],terms:{market:'International',currency:'USD',destination:'Hamburg',paymentTerms:'30 percent deposit',packaging:'25 kg bags',neededOn:null}});
      if(p==='/api/v1/sales/documents'&&init.method==='POST'){
        const b=JSON.parse(init.body);if(sessionStorage.getItem('sales.fail')){sessionStorage.setItem('sales.failedKey',b.requestKey);return json({errorCode:'REQUEST_CHANGED'},409)}
        if(sessionStorage.getItem('sales.failedKey')&&sessionStorage.getItem('sales.failedKey')!==b.requestKey)throw Error('Retry key changed');
        const d={...b,id:crypto.randomUUID(),organizationId:'seller',buyerId:'buyer',rootId:crypto.randomUUID(),number:'QUO-0000001',revision:1,state:'Draft',version:'1',buyerName:'QA buyer',sellerName:'QA seller',isBuyer:false,total:10000,paid:0,createdAt:now(),updatedAt:now(),files:[],events:[],approvals:[],holds:[],allowedActions:['Edit','Submit','Cancel','Message'],lines:b.lines.map((l,i)=>({...l,id:crypto.randomUUID(),net:10000,tax:0,total:10000,discount:0,delivered:0,issued:0,received:0,accepted:0,invoiced:0,reserved:0}))};const all=rows();all.push(d);save(all);return json(d);
      }
      if(p==='/api/v1/sales/documents'){const all=rows().filter(d=>!url.searchParams.get('kind')||d.kind===url.searchParams.get('kind'));return json({items:all,page:1,totalPages:1,totalCount:all.length})}
      if(p.startsWith('/api/v1/sales/documents/')){
        const all=rows(),d=all.find(d=>d.id===p.split('/')[5]);if(!d)return json({errorCode:'SALES_NOT_FOUND'},404);
        if(p.endsWith('/actions')){const b=JSON.parse(init.body);d.state={Submit:'PendingApproval',Approve:'Approved',Publish:'Published',Accept:'Accepted'}[b.action]||d.state;d.version=String(Number(d.version)+1);d.events.push({action:b.action,message:b.message,createdAt:now()});d.allowedActions={PendingApproval:['Approve','Return','Message'],Approved:['Publish','Message'],Published:['Accept','RequestChange','Message'],Accepted:['Create:Order','Create:Contract','Message']}[d.state]||[];save(all)}
        return json(d);
      }
      return json({});
    }
  })()` });
  await navigate('/');
  const seller={id:'seller',displayName:'QA seller',companyName:'QA seller',email:'seller@example.test',roles:['Seller']};
  await evaluate(`localStorage.clear();sessionStorage.clear();localStorage.setItem('vygo.locale','en');sessionStorage.setItem('sales.user',JSON.stringify(${JSON.stringify(seller)}))`);
  await navigate('/seller/sales?rfq=rfq-qa');await waitFor(`document.querySelector('.sales-document input[aria-label="Item 1"]')`);
  assert.equal(await evaluate(`document.querySelector('input[aria-label="Item 1"]').value`),'Coffee');
  assert.ok(await evaluate('Array.from(document.querySelectorAll(".sales-header-fields select")).some(e=>e.value==="USD")'));
  const set=async(selector,value)=>await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await set('input[aria-label="unitPrice 1"]','1000');
  for(const width of [1440,768,375,320])await screenshot(width,`sales-new-${width}`);
  await evaluate(`sessionStorage.setItem('sales.fail','1');document.querySelector('.sales-document form').requestSubmit()`);await waitFor('document.querySelector(".sales-error")');
  assert.equal(await evaluate(`document.querySelector('input[aria-label="unitPrice 1"]').value`),'1000');
  await evaluate(`sessionStorage.removeItem('sales.fail');document.querySelector('.sales-document form').requestSubmit()`);await waitFor('document.querySelector(".sales-document h2")?.textContent.includes("QUO-")');
  const button=async(label)=>{await evaluate(`Array.from(document.querySelectorAll('.sales-toolbar button')).find(b=>b.textContent===${JSON.stringify(label)}).click()`);await waitFor('document.querySelector(".sales-action-box")');await click('.sales-action-box input[type=checkbox]');await evaluate(`document.querySelector('.sales-action-box form').requestSubmit()`);await waitFor('!document.querySelector(".sales-action-box")');};
  for(const label of ['Submit','Approve','Publish'])await button(label);
  await evaluate(`window.__printed='';window.open=()=>({document:{write:s=>{window.__printed=s},close:()=>{}},focus:()=>{},print:()=>{}})`);
  await evaluate(`Array.from(document.querySelectorAll('.sales-toolbar button')).find(b=>b.textContent.includes('Print')).click()`);
  assert.ok(await evaluate('window.__printed.includes("Coffee") && !window.__printed.includes("InternalNotes")'));

  await click('.sales-tabs button:last-child');assert.ok(await evaluate('document.querySelector(".sales-tab-content").textContent.includes("Approve")'));
  await screenshot(1440,'sales-published-history');
  await navigate('/seller/sales');await waitFor('document.querySelector(".sales-menu")');await evaluate(`Array.from(document.querySelectorAll('.sales-menu button')).find(b=>b.textContent==='Quotation').click()`);await waitFor('document.querySelector(".sales-register tbody a")');
  for(const width of [1440,375,320])await screenshot(width,`sales-register-${width}`);
  await evaluate(`Array.from(document.querySelectorAll('.language-switch button')).find(b=>b.getAttribute('aria-label')!=='English').click()`);await waitFor('document.documentElement.lang==="vi"');
  await screenshot(320,'sales-register-vi-320');

  assert.equal(exceptions.length,0,JSON.stringify(exceptions));
  console.log('PASS sales compose, RFQ terms, failed save/retry key, approval/publication actions, history, register, VI/EN, 320/375/768/1440px, zero JS exceptions');
  await send('Browser.close').catch(()=>{});
} finally { socket?.close(); if(browser.exitCode===null)browser.kill() }
