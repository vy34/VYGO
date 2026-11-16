import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5182'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19485', `--user-data-dir=${root}/.local/chrome-completion-gate-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19485/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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
    const original=fetch.bind(window), json=data=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}})
    const scenario=()=>sessionStorage.getItem('gate.case')||'due'
    const buyer=()=>scenario()==='buyer'
    const order=()=>({id:'gate-order',kind:'Order',state:'Accepted',workflowStatus:'AwaitingCompletion',number:'ORD-GATE',version:'1',revision:1,organizationId:'seller',buyerId:'buyer',isBuyer:buyer(),buyerName:'Buyer company',sellerName:'Seller company',currency:'VND',market:'Domestic',total:10000,paidAmount:0,paid:10000,validUntil:'2099-01-01',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),lines:[],events:[],approvals:[],holds:[],files:[],sources:[],allowedActions:['Finalize'],money:{expected:10000,declaredPending:0,received:10000,refunded:0,netReceived:10000,outstanding:0,overpaid:0}})
    const flow=()=>({orderId:'gate-order',completedAt:null,documents:[order()],lines:[],completionBlockers:scenario()==='goods-unpaid'?['OUTSTANDING_BALANCE']:[],cases:[],canManageCases:false,invoiced:10000,credited:0,paid:10000,outstanding:0,unallocated:0,commissionOutstanding:['paid','goods-unpaid'].includes(scenario())?0:500,commissionPolicyMissing:false,commissionPaymentPending:scenario()==='pending',bothCompletionConfirmed:false,completionConfirmedByMe:false})
    window.fetch=async(input,init={})=>{
      const p=new URL(typeof input==='string'?input:input.url,location.origin).pathname
      if(!p.startsWith('/api/'))return original(input,init)
      if(p.endsWith('/csrf'))return json({token:'qa'})
      if(p.endsWith('/refresh'))return json({accessToken:'qa',expiresAt:'2099-01-01',user:{id:buyer()?'buyer':'seller',displayName:'QA',roles:[buyer()?'Buyer':'Seller']}})
      if(p==='/api/v1/onboarding')return json([{role:buyer()?'Buyer':'Seller',completed:true,version:'1',draft:{profile:{companyName:'Buyer company',country:'VN'},company:{companyName:'Seller company'}}}])
      if(p.endsWith('/notices')||p==='/api/v1/sales/team')return json([])
      if(p==='/api/v1/sales/documents/gate-order')return json(order())
      if(p.endsWith('/flow'))return json(flow())
      return json({items:[],page:1,totalPages:0,totalCount:0})
    }
  })()` })
  await navigate('/')
  await evaluate(`localStorage.setItem('vygo.locale','en')`)
  for(const scenario of ['due','pending','paid','goods-unpaid','buyer']) {
    await evaluate(`sessionStorage.setItem('gate.case',${JSON.stringify(scenario)})`)
    await navigate(`/${scenario==='buyer'?'buyer':'seller'}/sales/gate-order`)
    await waitFor(`document.querySelector('.order-cost-breakdown') && !document.body.innerText.includes('Loading actions')`)
    await waitFor(`document.querySelector('.sales-toolbar') && !document.body.innerText.includes('Loading actions')`)
    const state=await evaluate(`(()=>{const buttons=Array.from(document.querySelectorAll('.sales-toolbar button'));const finish=buttons.find(b=>b.textContent==='Complete order');return {exists:!!finish,disabled:finish?.disabled,pay:buttons.some(b=>['Pay commission','View commission payment'].includes(b.textContent))}})()`)
    if(['due','pending'].includes(scenario)) {
      assert.ok(state.exists && state.disabled && state.pay,JSON.stringify(state))
      await evaluate(`Array.from(document.querySelectorAll('.sales-toolbar button')).find(b=>b.textContent==='Complete order').click()`)
      assert.ok(await evaluate(`!document.querySelector('.sales-action-box')`),'Disabled completion cannot open a confirmation')
    } else if(scenario==='goods-unpaid') assert.ok(!state.exists||state.disabled)
    else assert.ok(state.exists&&!state.disabled,JSON.stringify(state))
    console.log('PASS completion gate:',scenario)
  }
  assert.equal(exceptions.length,0,JSON.stringify(exceptions))
} finally {socket?.close();if(browser.exitCode===null)browser.kill()}
