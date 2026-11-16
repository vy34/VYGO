import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5182'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19483', `--user-data-dir=${root}/.local/chrome-direct-sales-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19483/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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
    const original = fetch.bind(window), json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json'}})
    const buyer = () => sessionStorage.getItem('direct.role') === 'Buyer'
    const user = () => ({id:buyer()?'buyer':'seller',displayName:'QA',roles:[buyer()?'Buyer':'Seller']})
    const line = {id:'line',name:'Coffee',unit:'kg',quantity:10,unitPrice:100,discountRate:0,taxCode:'KCT',taxTreatment:'Exempt',taxRate:0,specifications:'',lot:'',warehouse:'',acceptedQuantity:10,rejectedQuantity:0}
    const source = () => ({id:'source',kind:'Quotation',rfqId:'rfq',state:'Accepted',version:'1',number:'QUO-QA',revision:1,organizationId:'seller',buyerId:'buyer',buyerName:'Buyer company',sellerName:'Seller company',isBuyer:buyer(),market:'Domestic',currency:'VND',validUntil:'2099-01-01T00:00:00Z',destination:'Warehouse',paymentTerms:'Within 20 days',neededOn:null,documentDiscount:0,fee:0,feeTaxRate:0,paidAmount:100,total:100,paid:0,approvalMode:'Sequential',externalReference:'REF',issuer:'Bank',notes:'',internalNotes:'',packaging:'',incoterm:'',incotermPlace:'',files:[],events:[],approvals:[],holds:[],lines:[line],allowedActions:[],sources:[],createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()})
    const expected = kind => kind==='Quotation'?'SendQuote':kind==='Payment'?'SubmitPayment':kind==='Order'?(buyer()?'PlaceOrder':'Submit'):kind==='Contract'?'Submit':kind==='Refund'&&!buyer()||['Advance','Return'].includes(kind)&&buyer()?'SubmitDocument':'Confirm'
    window.fetch = async (input, init={}) => {
      const p = new URL(typeof input==='string'?input:input.url,location.origin).pathname
      if (!p.startsWith('/api/')) return original(input,init)
      if (p.endsWith('/csrf')) return json({token:'qa'})
      if (p.endsWith('/refresh')) return json({accessToken:'qa',expiresAt:'2099-01-01',user:user()})
      if (p==='/api/v1/onboarding') return json([{role:user().roles[0],completed:true,version:'1',draft:{profile:{companyName:'Buyer company',country:'VN'},company:{companyName:'Seller company'}}}])
      if (p==='/api/v1/sales/team'||p.endsWith('/notices')) return json([])
      if (p==='/api/v1/sales/quotation-number') return json({requestKey:crypto.randomUUID(),number:'QUO-QA'})
      if (p==='/api/v1/rfqs/rfq') return json({id:'rfq',sellerId:'seller',buyerName:'Buyer company',sellerName:'Seller company',status:'Open',revision:1,version:'1',kind:'Quotation',subject:'Coffee',message:'',items:[line],events:[],terms:{market:'Domestic',currency:'VND',destination:'Warehouse',paymentTerms:'Within 20 days',neededOn:null}})
      if (p.endsWith('/source-lines')) return json([{lineId:'line',available:10}])
      if (p.endsWith('/settlement-options')) return json([])
      if (p==='/api/v1/sales/documents/source') return json(source())
      if (p==='/api/v1/sales/documents'&&init.method==='POST') {
        const body=JSON.parse(init.body), d={...source(),...body,id:'sent',rootId:'sent',state:'Draft',buyerPlacedOrder:body.kind==='Order'&&buyer(),allowedActions:['Edit',expected(body.kind)]}
        sessionStorage.setItem('direct.doc',JSON.stringify(d))
        sessionStorage.setItem('direct.saves',String(Number(sessionStorage.getItem('direct.saves')||0)+1))
        return json(d)
      }
      if(p==='/api/v1/sales/documents/sent/files') {
        const d=JSON.parse(sessionStorage.getItem('direct.doc')), f={id:'file',name:'proof.pdf',shared:true,size:20}
        d.files.push(f);d.version='2';sessionStorage.setItem('direct.doc',JSON.stringify(d));return json(f)
      }
      if(p==='/api/v1/sales/documents/sent/actions') {
        const body=JSON.parse(init.body)
        if(sessionStorage.getItem('direct.fail')) return json({errorCode:'REQUEST_CHANGED'},409)
        const d=JSON.parse(sessionStorage.getItem('direct.doc'))
        d.state={SendQuote:'Published',Submit:'Approved',PlaceOrder:'AwaitingSeller',SubmitPayment:'Approved',SubmitDocument:'Approved',Confirm:'Confirmed'}[body.action]
        d.allowedActions=[];d.version='3';sessionStorage.setItem('direct.doc',JSON.stringify(d));sessionStorage.setItem('direct.action',body.action);return json(d)
      }
      if(p==='/api/v1/sales/documents/sent') return json(JSON.parse(sessionStorage.getItem('direct.doc')))
      if(p.endsWith('/flow')) return json({documents:[],lines:[],cases:[],completionBlockers:[],canManageCases:false})
      if(p==='/api/v1/sales/documents') return json({items:[],page:1,totalPages:0,totalCount:0})
      return json({items:[]})
    }
  })()` })
  await navigate('/')
  await evaluate(`localStorage.setItem('vygo.locale','en')`)
  for(const [kind,role,action] of [
    ['Order','Seller','Submit'],['Order','Buyer','PlaceOrder'],['Contract','Seller','Submit'],
    ['Delivery','Seller','Confirm'],
    ['Inspection','Buyer','Confirm'],['Invoice','Seller','Confirm'],['Credit','Seller','Confirm'],
    ['Advance','Buyer','SubmitDocument'],['Return','Buyer','SubmitDocument'],['Refund','Seller','SubmitDocument'],
    ['Payment','Buyer','SubmitPayment'],['Quotation','Seller','SendQuote'],
  ]) {
    await evaluate(`sessionStorage.clear();sessionStorage.setItem('direct.role',${JSON.stringify(role)})`)
    const base = role==='Buyer'?'/buyer/sales':'/seller/sales'
    await navigate(kind==='Quotation'?base+'?rfq=rfq':base+'?source=source&kind='+kind)
    await waitFor(`document.querySelector('.sales-footer-actions button[type=submit]')`)
    assert.equal(await evaluate(`document.querySelectorAll('.sales-footer-actions button[type=submit]').length`),1)
    assert.ok(await evaluate(`!document.body.innerText.includes('Save draft')`))
    if(kind==='Quotation') await click('.quotation-send-fields input[type=checkbox]')
    if(kind==='Payment') {
      await evaluate(`Array.from(document.querySelectorAll('.sales-tabs button')).find(b=>b.textContent==='Payment proof').click()`)
      await chooseFile('.sales-attachments input[type=file]','proof.pdf')
    }
    if(kind==='Order'&&role==='Seller') await evaluate(`sessionStorage.setItem('direct.fail','1')`)
    await evaluate(`document.querySelector('.sales-document form').requestSubmit()`)
    if(kind==='Order'&&role==='Seller') {
      await waitFor(`document.querySelector('.sales-error')`)
      assert.equal(await evaluate(`sessionStorage.getItem('direct.saves')`),'1')
      await evaluate(`sessionStorage.removeItem('direct.fail');document.querySelector('.sales-document form').requestSubmit()`)
    }
    await waitFor(`sessionStorage.getItem('direct.action')===${JSON.stringify(action)}`)
    await waitFor(`location.pathname.endsWith('/sent')`)
    assert.equal(await evaluate(`sessionStorage.getItem('direct.saves')`),'1','Retries reuse the saved document')
    console.log('PASS direct form:',kind,role,action)
    if (['Delivery', 'Payment', 'Order', 'Contract'].includes(kind)) {
      await click('.rfq-form-dialog-heading button')
      const register = kind === 'Contract' ? 'Contract' : 'Order'
      await waitFor(`document.querySelector('.marketplace-sales-table')?.dataset.kind === ${JSON.stringify(register)}`)
      console.log('PASS closing document returns to register:', kind, role, register)
    }
  }
  for (const [role, kind] of [['Seller', 'Delivery'], ['Buyer', 'Payment']]) {
    const base = role === 'Buyer' ? '/buyer/sales' : '/seller/sales'
    await evaluate(`sessionStorage.setItem('direct.role',${JSON.stringify(role)})`)
    await navigate(base + '?source=source&kind=' + kind)
    await waitFor(`document.querySelector('.sales-footer-actions button[type=submit]')`)
    await click('.sales-footer-actions button[type=button]')
    await waitFor(`document.querySelector('.vygo-confirm-dialog[open]')`)
    await click('.vygo-confirm-dialog button[data-tone=primary]')
    await waitFor(`document.querySelector('.marketplace-sales-table')?.dataset.kind === 'Order'`)
    console.log('PASS cancelling new document shows orders:', role, kind)
  }
  for (const role of ['Buyer', 'Seller']) {
    const base = role === 'Buyer' ? '/buyer/sales' : '/seller/sales'
    for (const kind of ['Delivery', 'Receipt', 'Issue']) {
      await evaluate(`sessionStorage.setItem('direct.role',${JSON.stringify(role)}); (() => { const doc = JSON.parse(sessionStorage.getItem('direct.doc')); doc.kind = ${JSON.stringify(kind)}; doc.state = 'Confirmed'; doc.allowedActions = []; doc.isBuyer = ${role === 'Buyer'}; sessionStorage.setItem('direct.doc',JSON.stringify(doc)); })()`)
      await navigate(base + '/sent')
      await waitFor(`document.querySelector('.rfq-form-dialog-heading button')`)
      await click('.rfq-form-dialog-heading button')
      await waitFor(`document.querySelector('.marketplace-sales-table')?.dataset.kind === 'Order'`)
      console.log('PASS closing historical document shows orders:', role, kind)
    }
  }
  for (const kind of ['Issue', 'Receipt']) {
    const role = kind === 'Receipt' ? 'Buyer' : 'Seller'
    const base = kind === 'Receipt' ? '/buyer/sales' : '/seller/sales'
    await evaluate(`sessionStorage.clear();sessionStorage.setItem('direct.role',${JSON.stringify(role)})`)
    await navigate(base + '?source=source&kind=' + kind)
    await waitFor(`location.pathname === ${JSON.stringify(base + '/source')} && !location.search`)
    await waitFor(`document.querySelector('.sales-document')`)
    assert.equal(await evaluate(`document.querySelector('.sales-footer-actions button[type=submit]')`), null)
    assert.equal(await evaluate(`sessionStorage.getItem('direct.saves')`), null)
    console.log('PASS retired document link returns to source without creating a document:', kind)
  }
  assert.equal(exceptions.length,0,JSON.stringify(exceptions))
} finally {
  socket?.close();browser.kill()
}
