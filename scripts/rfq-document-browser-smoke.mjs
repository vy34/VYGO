import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5175'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19453', `--user-data-dir=${root}/.local/chrome-rfq-forms-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19453/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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
    const size = await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth,dialog:document.querySelector("dialog[open]")?{width:document.querySelector("dialog[open]").clientWidth,scroll:document.querySelector("dialog[open]").scrollWidth}:null})')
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


  await send('Page.addScriptToEvaluateOnNewDocument', {source:`(()=>{
    const original=fetch.bind(window),json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}});
    const user=()=>JSON.parse(sessionStorage.getItem('rfq.user')||'null'),now=()=>new Date().toISOString();
    const rows=()=>JSON.parse(localStorage.getItem('rfq.documents')||'[]'),store=r=>localStorage.setItem('rfq.documents',JSON.stringify(r));
    const supplier={id:'supplier',displayName:'Coffee Supplier QA',sellerType:'Company',province:'Dak Lak',trustLevel:0,categories:[],markets:[]};
    const product={id:'product',nameVi:'Coffee QA',nameEn:'Coffee QA',unit:'tons',minQuantity:3,packaging:'25 kg bags',seller:supplier,content:{samplesAvailable:true}};
    const map=d=>({...d,isBuyer:user().id==='buyer',allowedActions:user().id==='buyer'?(d.status==='Draft'?['Edit','Submit','Cancel','Copy']:d.status==='Open'?['Message','Amend','Close','Cancel','Copy']:['Copy']):d.status==='Open'?['CreateQuotation','Respond','Decline']:[]});
    window.confirm=()=>true;
    window.fetch=async(input,init={})=>{
      const url=new URL(typeof input==='string'?input:input.url,location.origin),p=url.pathname;
      if(!p.startsWith('/api/'))return original(input,init);
      if(p.endsWith('/csrf'))return json({token:'qa'});
      if(p.endsWith('/refresh'))return user()?json({accessToken:'qa',expiresAt:'2099-01-01',user:user()}):json({},401);
      if(p.includes('/workspaces/'))return json({});
      if(p==='/api/v1/onboarding')return json([{role:user().roles[0],completed:true,version:'1',draft:{step:3,profile:{companyName:'QA buyer',country:'VN',contactName:'Buyer QA',contactEmail:'buyer@qa.test',deliveryAddress:'Buyer warehouse',category:'coffee',quantity:'3',unit:'tons',frequency:'monthly',verificationLevel:'0'},company:{companyName:'QA seller'},products:[],certificates:[]}}]);
      if(p==='/api/v1/suppliers')return json({items:[supplier],page:1,totalPages:1,totalCount:1});
      if(p==='/api/v1/suppliers/supplier')return json(supplier);
      if(p==='/api/v1/products')return json({items:[product],page:1,totalPages:1,totalCount:1});
      if(p==='/api/v1/products/product')return json(product);
      if(p==='/api/v1/sales/documents')return json({items:[],page:1,totalPages:0,totalCount:0});
      if(p==='/api/v1/rfqs/drafts'||p.endsWith('/draft')){
        const b=JSON.parse(init.body),all=rows();
        const calls=JSON.parse(sessionStorage.getItem('rfq.saves')||'[]');calls.push(b.requestKey);sessionStorage.setItem('rfq.saves',JSON.stringify(calls));
        if(sessionStorage.getItem('rfq.failSave'))return json({errorCode:'REQUEST_CHANGED'},409);
        let d=all.find(x=>x.id===p.split('/')[4]);
        if(!d){d={id:crypto.randomUUID(),number:String(all.length+1),revision:1,status:'Draft',version:'0',createdAt:now(),events:[],versions:[],files:[],sellerName:supplier.displayName,buyerName:'QA buyer',hasCommercialDocuments:false};all.push(d)}
        Object.assign(d,b,{version:String(Number(d.version)+1),updatedAt:now()});
        if(b.publishRevision){d.revision++;d.versions.push({revision:d.revision,subject:d.subject,message:d.message,items:d.items,terms:d.terms,publishedAt:now()});d.events.push({actorRole:'Buyer',action:'Revise',message:'Request amended',createdAt:now()})}
        store(all);return json(map(d));
      }
      if(p==='/api/v1/rfqs'){const filtered=rows().filter(d=>(user().id==='buyer'||d.status!=='Draft')&&(!url.searchParams.get('kind')||d.kind===url.searchParams.get('kind'))&&(!url.searchParams.get('status')||d.status===url.searchParams.get('status'))&&(!url.searchParams.get('partner')||d.sellerName.toLowerCase().includes(url.searchParams.get('partner').toLowerCase()))&&(!url.searchParams.get('search')||[d.number,d.subject,d.buyerName,d.sellerName].join(' ').toLowerCase().includes(url.searchParams.get('search').toLowerCase())));return json({items:filtered.map(map),page:1,totalPages:1,totalCount:filtered.length})}
      if(p.startsWith('/api/v1/rfqs/')){
        const all=rows(),d=all.find(x=>x.id===p.split('/')[4]);if(!d||user().id!=='buyer'&&d.status==='Draft')return json({errorCode:'RFQ_NOT_FOUND'},404);
        if(p.endsWith('/actions')){
          const b=JSON.parse(init.body),done=JSON.parse(sessionStorage.getItem('rfq.commands')||'[]');if(done.includes(b.requestKey))return json(map(d));
          if(b.action==='Submit'){d.status='Open';d.submittedAt=now();d.versions.push({revision:1,subject:d.subject,message:d.message,items:d.items,terms:d.terms,publishedAt:now()})}
          d.version=String(Number(d.version)+1);d.events.push({actorRole:user().roles[0],action:b.action,message:b.message,createdAt:now()});store(all);done.push(b.requestKey);sessionStorage.setItem('rfq.commands',JSON.stringify(done));
          if(b.action==='Submit'&&sessionStorage.getItem('rfq.failSubmitAfterCommit')){sessionStorage.removeItem('rfq.failSubmitAfterCommit');return json({errorCode:'REQUEST_CHANGED'},409)}
          return json(map(d));
        }
        return json(map(d));
      }
      return json({});
    }
  })()`});
  await navigate('/');
  const buyer={id:'buyer',displayName:'Buyer QA',companyName:'QA buyer',email:'buyer@qa.test',roles:['Buyer']};
  const seller={id:'seller',displayName:'Seller QA',companyName:'QA seller',email:'seller@qa.test',roles:['Seller']};
  await evaluate(`localStorage.clear();sessionStorage.clear();localStorage.setItem('vygo.locale','en');sessionStorage.setItem('rfq.user',JSON.stringify(${JSON.stringify(buyer)}))`);
  const setField=async(title,value)=>await evaluate(`(()=>{const label=Array.from(document.querySelectorAll('.rfq-document-editor label')).find(l=>l.querySelector('span')?.textContent===${JSON.stringify(title)});const e=label?.querySelector('input,select,textarea');if(!e)throw Error('Missing field '+${JSON.stringify(title)});Object.getOwnPropertyDescriptor(e instanceof HTMLSelectElement?HTMLSelectElement.prototype:e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const tab=async(title)=>await evaluate(`Array.from(document.querySelectorAll('.sales-tabs button')).find(b=>b.textContent===${JSON.stringify(title)}).click()`);
  const toolbar=async(title)=>await evaluate(`Array.from(document.querySelectorAll('.rfq-form-dialog .sales-toolbar button')).find(b=>b.textContent===${JSON.stringify(title)}).click()`);
  await navigate('/buyer/rfqs/new?seller=supplier&product=product');await waitFor('document.querySelector(".rfq-form-dialog[open]")');await waitFor('document.querySelector("#rfq-product-0")?.value==="Coffee QA"');
  assert.ok(await evaluate('!document.querySelector(".rfq-compose-layout,.trade-completion,.rfq-detail-layout")'));
  await setField('Market','International');await setField('Requested currency','USD');
  await tab('Terms & notes');await setField('Request / Notes','Please quote the requested coffee grade and delivery terms.');
  await tab('Delivery');await setField('Incoterms\u00ae 2020','FCA');await setField('Incoterm named place','Supplier warehouse');
  await tab('Lines');
  for(const width of [1440,768,375,320])await screenshot(width,`rfq-document-new-${width}`);
  assert.ok(await evaluate('Array.from(document.querySelectorAll(".sales-header-fields [data-field-size=short] input,.sales-header-fields [data-field-size=short] select")).every(e=>e.getBoundingClientRect().width<=160.5)'));
  await evaluate(`sessionStorage.setItem('rfq.failSave','1');document.querySelector('.rfq-document-editor form').requestSubmit()`);await waitFor('document.querySelector(".sales-error")');
  assert.equal(await evaluate('document.querySelector("#rfq-product-0").value'),'Coffee QA');
  await evaluate(`sessionStorage.removeItem('rfq.failSave');document.querySelector('.rfq-document-editor form').requestSubmit()`);await waitFor('document.querySelector(".rfq-document-detail")');
  assert.ok(await evaluate('(()=>{const k=JSON.parse(sessionStorage.getItem("rfq.saves"));return k.length===2&&k[0]===k[1]})()'));
  const id=await evaluate('JSON.parse(localStorage.getItem("rfq.documents"))[0].id');
  assert.ok(await evaluate('Array.from(document.querySelectorAll(".rfq-document-editor fieldset input,.rfq-document-editor fieldset select,.rfq-document-editor fieldset textarea")).every(e=>e.matches(":disabled"))'));
  const savedCalls=await evaluate('JSON.parse(sessionStorage.getItem("rfq.saves")).length');
  await evaluate('document.querySelector(".rfq-document-editor form").requestSubmit()');
  assert.equal(await evaluate('JSON.parse(sessionStorage.getItem("rfq.saves")).length'),savedCalls,'read mode cannot save');
  await toolbar('Edit');await waitFor('document.querySelector(".rfq-document-editor:not(.is-readonly)")');
  await setField('Subject','Discard this edit');
  await evaluate('window.confirm=()=>false');await click('.rfq-form-dialog-heading button');
  assert.ok(await evaluate('Boolean(document.querySelector(".rfq-form-dialog[open]") && document.querySelector(".rfq-document-editor:not(.is-readonly)"))'),'closing an unsaved form can be cancelled');
  await evaluate('window.confirm=()=>true;Array.from(document.querySelectorAll(".sales-footer-actions button")).find(b=>b.textContent==="Cancel").click()');
  await waitFor('document.querySelector(".rfq-document-editor.is-readonly")');
  assert.equal(await evaluate('JSON.parse(sessionStorage.getItem("rfq.saves")).length'),savedCalls,'cancel does not save edits');
  await click('.rfq-form-dialog-heading button');await waitFor('!document.querySelector(".rfq-form-dialog[open]")');
  await click('.sales-register tbody a');await waitFor('document.querySelector(".rfq-document-editor.is-readonly")');
  await toolbar('Edit');await waitFor('document.querySelector(".rfq-document-editor:not(.is-readonly)")');
  await click('.rfq-review-confirm input');await evaluate(`sessionStorage.setItem('rfq.failSubmitAfterCommit','1');Array.from(document.querySelectorAll('.sales-footer-actions button')).find(b=>b.textContent==='Save and submit').click()`);await waitFor('document.querySelector(".sales-error")');
  const calls=await evaluate('JSON.parse(sessionStorage.getItem("rfq.saves")).length');
  await evaluate(`Array.from(document.querySelectorAll('.sales-footer-actions button')).find(b=>b.textContent==='Save and submit').click()`);await waitFor('document.querySelector(".rfq-document-detail")');
  assert.equal(await evaluate('JSON.parse(sessionStorage.getItem("rfq.saves")).length'),calls,'retry submit does not resave a published RFQ');
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("rfq.documents"))[0].status'),'Open');
  assert.ok(await evaluate('!document.body.innerText.includes("Confirm the actual transaction") && !document.querySelector(".trade-completion")'));
  await toolbar('Amend request');await waitFor('document.querySelector(".rfq-document-editor:not(.is-readonly)")');
  await evaluate(`(()=>{const e=document.querySelector('input[aria-label="Quantity 1"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'4');e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await click('.rfq-review-confirm input');await evaluate(`Array.from(document.querySelectorAll('.sales-footer-actions button')).find(b=>b.textContent==='Publish amendment').click()`);await waitFor('document.querySelector(".rfq-document-detail")');
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("rfq.documents"))[0].revision'),2);
  await evaluate(`document.querySelector('.rfq-form-history').open=true`);await evaluate(`(()=>{const e=document.querySelector('.rfq-form-history select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'1');e.dispatchEvent(new Event('change',{bubbles:true}))})()`);await tab('Lines');
  assert.equal(await evaluate(`document.querySelector('input[aria-label="Quantity 1"]').value`),'3');
  await evaluate(`window.__printed='';window.open=()=>({document:{write:s=>{window.__printed=s},close:()=>{}},focus:()=>{},print:()=>{}})`);await toolbar('Print / Save PDF');assert.ok(await evaluate('window.__printed.includes("Coffee QA") && window.__printed.includes("FCA")'));
  await screenshot(1440,'rfq-document-history-1440');
  await navigate('/buyer/requests');await waitFor('document.querySelector(".sales-register tbody a")');
  for(const width of [1440,375,320])await screenshot(width,`rfq-document-register-${width}`);
  await evaluate(`(()=>{const e=document.querySelector('.list-column-filters input[aria-label="Search counterparty"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'no-match');e.dispatchEvent(new Event('input',{bubbles:true}))})()`);await waitFor('document.querySelector(".sales-register")?.textContent.includes("No documents match")');
  await evaluate(`sessionStorage.setItem('rfq.user',JSON.stringify(${JSON.stringify(seller)}))`);await navigate('/seller/requests/'+id);await waitFor('document.querySelector(".rfq-document-detail")');
  assert.ok(await evaluate('Array.from(document.querySelectorAll(".sales-toolbar button")).some(b=>b.textContent==="Create quotation")'));
  assert.ok(await evaluate('!Array.from(document.querySelectorAll(".sales-toolbar button")).some(b=>b.textContent==="Submit request"||b.textContent==="Edit")'));
  await toolbar('Create quotation');await waitFor(`document.querySelector('.sales-document input[aria-label="Item 1"]')`);await click('.sales-toolbar a');await waitFor('document.querySelector(".sales-register")');
  await navigate('/seller/requests/'+id);await waitFor('document.querySelector(".rfq-document-detail")');
  await evaluate(`Array.from(document.querySelectorAll('.language-switch button')).find(b=>b.getAttribute('aria-label')!=='English').click()`);await waitFor('document.documentElement.lang==="vi"');await waitFor('document.querySelector(".rfq-document-detail")');
  await screenshot(320,'rfq-document-seller-vi-320');
  await new Promise(resolve=>setTimeout(resolve,250));assert.equal(exceptions.length,0,JSON.stringify(exceptions));
  console.log('PASS RFQ shared modal forms: new/view/edit, disabled read mode, cancel without saving, protected close, responsive field widths, compose/draft/private workflow, save retry, submit retry after commit, amendments/history, list/search, Seller quotation handoff, print, VI/EN, 320/375/768/1440px, no legacy completion, zero JS exceptions');
  await send('Browser.close').catch(()=>{});
}finally{socket?.close();if(browser.exitCode===null)browser.kill()}
