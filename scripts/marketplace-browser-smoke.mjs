import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5175'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19449', `--user-data-dir=${root}/.local/chrome-marketplace-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19449/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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

  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{
    const original=fetch.bind(window),json=x=>new Response(JSON.stringify(x),{headers:{'Content-Type':'application/json'}}),user=()=>JSON.parse(sessionStorage.getItem('market.user')||'null');
    const row={id:'order1',sellerId:'seller',buyerId:'buyer',number:'ORD-100',sellerName:'QA Seller',buyerName:'QA Buyer',currency:'VND',orderAmount:10000,state:'Accepted',onHold:false,createdAt:'2026-11-13',completedAt:null};
    const fee=()=>({currency:'VND',rate:localStorage.getItem('market.adopt')?5:null,actualCollected:10000,charge:localStorage.getItem('market.adopt')?500:0,paid:localStorage.getItem('market.paid')?500:0,outstanding:localStorage.getItem('market.adopt')&&!localStorage.getItem('market.paid')?500:0,sellerCredit:0,entries:[],receipts:localStorage.getItem('market.paid')?[{amount:500,reference:'FEE-100',issuer:'Bank',createdAt:'2026-11-13'}]:[]});
    window.fetch=async(input,init={})=>{
      const p=new URL(typeof input==='string'?input:input.url,location.origin).pathname;
      if(!p.startsWith('/api/'))return original(input,init);
      if(p.endsWith('/csrf'))return json({token:'qa'});
      if(p.endsWith('/refresh'))return json({accessToken:'qa',expiresAt:'2099-01-01',user:user()});
      if(p.includes('/workspaces/'))return json({});
      if(p==='/api/v1/onboarding')return json([{role:'Seller',completed:true,version:'1',draft:{step:3,company:{companyName:'QA Seller'},products:[],certificates:[]}}]);
      if(p==='/api/v1/sales/team')return json([]);
      if(p.includes('/operations/statements/'))return json([]);
      if(p.endsWith('/flow'))return json({orderId:'order1',completedAt:null,canManageCases:false,documents:[],lines:[],completionBlockers:[],cases:[],invoiced:0,credited:0,paid:0,outstanding:0,unallocated:0});
      if(p.endsWith('/commission-policy')){localStorage.setItem('market.adopt','1');return json(fee())}
      if(p.endsWith('/commission-receipts')){localStorage.setItem('market.paid','1');localStorage.setItem('market.receipt',init.body);return json(fee())}
      if(p.endsWith('/commission'))return json(fee());
      if(p.endsWith('/accept')){const policies=JSON.parse(localStorage.getItem('market.policies'));policies[0].acceptedAt='2026-11-13';localStorage.setItem('market.policies',JSON.stringify(policies));return json(policies[0])}
      if(p.endsWith('/commission-policies')){if(init.method==='POST'){const policy={...JSON.parse(init.body),id:'policy1',acceptedAt:null};localStorage.setItem('market.policies',JSON.stringify([policy]));return json(policy)}return json(JSON.parse(localStorage.getItem('market.policies')||'[]'))}
      if(p==='/api/v1/admin/marketplace/orders')return json({items:[row],page:1,totalPages:1,totalCount:1});
      if(p==='/api/v1/admin/marketplace/orders/order1')return json({order:row,lines:[{lineId:'l1',name:'Coffee',unit:'tons',ordered:10,shipped:10,received:10,accepted:10,returned:0,closed:0}],documents:[],events:[],invoiced:10000,credited:0,confirmedPaid:10000,outstanding:0,hasOpenCase:false});
      if(p==='/api/v1/sales/documents/order1')return json({...row,organizationId:'seller',kind:'Order',revision:1,version:'1',rfqId:'rfq',rootId:'order1',sourceId:null,total:10000,lines:[],events:[],approvals:[],holds:[],files:[],allowedActions:[],isBuyer:false,paymentTerms:'On receipt',market:'Domestic',validUntil:null,neededOn:null,notes:'',internalNotes:'',fee:0,documentDiscount:0,feeTaxRate:0});
      return json({});
    };
  })()`});
  await navigate('/');
  await evaluate(`localStorage.removeItem('market.policies');localStorage.removeItem('market.adopt');localStorage.removeItem('market.paid');localStorage.setItem('vygo.locale','en');sessionStorage.setItem('market.user',JSON.stringify({id:'admin',displayName:'Admin',email:'admin@test.test',roles:['Admin']}))`);
  await navigate('/admin/orders');await waitFor(`document.querySelector('tbody a')`);await click('tbody a');await waitFor(`document.querySelector('.commission-panel')`);
  await evaluate(`document.querySelector('.commission-panel details:nth-of-type(2)').open=true`);
  const set=async(selector,value)=>await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const p=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await set('.commission-panel input[type=number]','5');await set('.commission-panel textarea','Five percent on net actual receipts; seller pays VYGO separately');
  await waitFor(`Array.from(document.querySelectorAll('.commission-panel button')).some(b=>b.textContent==='Propose policy')`);
  await evaluate(`Array.from(document.querySelectorAll('.commission-panel button')).find(b=>b.textContent==='Propose policy').click()`);await waitFor(`document.querySelector('.commission-panel').textContent.includes('Awaiting seller acceptance')`);
  for(const width of [1440,375,320])await screenshot(width,`marketplace-admin-${width}`);
  await evaluate(`sessionStorage.setItem('market.user',JSON.stringify({id:'seller',displayName:'Seller',email:'seller@test.test',roles:['Seller']}));window.confirm=()=>true`);
  await navigate('/seller/sales/order1');await waitFor(`Array.from(document.querySelectorAll('.sales-tabs button')).some(b=>b.textContent==='VYGO commission')`);await evaluate(`Array.from(document.querySelectorAll('.sales-tabs button')).find(b=>b.textContent==='VYGO commission').click()`);await waitFor(`document.querySelector('.commission-panel')`);await evaluate(`window.confirm=()=>true;document.querySelector('.commission-panel details').open=true;Array.from(document.querySelectorAll('.commission-panel button')).find(b=>b.textContent==='Accept policy').click()`);await waitFor(`document.querySelector('.commission-panel').textContent.includes('Seller accepted')`);
  await evaluate(`Array.from(document.querySelectorAll('.commission-panel button')).find(b=>b.textContent==='Apply accepted policy to order').click()`);await waitFor(`!Array.from(document.querySelectorAll('.commission-panel button')).some(b=>b.textContent==='Apply accepted policy to order')`);
  await evaluate(`sessionStorage.setItem('market.user',JSON.stringify({id:'admin',displayName:'Admin',email:'admin@test.test',roles:['Admin']}))`);await navigate('/admin/orders/order1');await waitFor(`document.querySelectorAll('.commission-panel details').length===3`);
  await evaluate(`document.querySelectorAll('.commission-panel details')[2].open=true`);
  await set('.commission-panel details:last-of-type input[type=number]','500');
  await set('.commission-panel details:last-of-type label:nth-of-type(2) input','FEE-100');await set('.commission-panel details:last-of-type label:nth-of-type(3) input','Bank');
  await evaluate(`Array.from(document.querySelectorAll('.commission-panel button')).find(b=>b.textContent==='Confirm fee receipt').click()`);await waitFor(`document.querySelector('.commission-panel').textContent.includes('FEE-100')`);
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('market.receipt')).amount`),500);
  assert.equal(exceptions.length,0,JSON.stringify(exceptions));console.log('PASS Admin order register/detail, policy proposal, Seller acceptance/adoption, separate fee receipt, 1440/375/320px, no JS exceptions');
  await send('Browser.close').catch(()=>{});
}finally{socket?.close();if(browser.exitCode===null)browser.kill()}
