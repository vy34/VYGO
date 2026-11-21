import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5175'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19469', `--user-data-dir=${root}/.local/chrome-form-continuation-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19469/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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
  async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); await new Promise(resolve => setTimeout(resolve, 90)) }
  async function navigate(path) {
    const previous = await evaluate('performance.timeOrigin')
    await send('Page.navigate', { url: origin + path })
    await waitFor(`performance.timeOrigin !== ${previous} && document.readyState === 'complete'`)
  }
  await send('Page.enable'); await send('Runtime.enable')


  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const original = fetch.bind(window), json = data => new Response(JSON.stringify(data), {headers:{'Content-Type':'application/json'}});
    window.qa = { accepted:false, paid:false, gets:0 };
    const doc = () => ({id:'order',organizationId:'seller',buyerId:'buyer',rfqId:'rfq',rootId:'order',sourceId:null,kind:'Order',number:'ORD-QA',revision:1,version:qa.accepted?'2':'1',state:qa.accepted?'Accepted':'AwaitingSeller',isBuyer:false,buyerName:'QA Buyer',sellerName:'QA Seller',market:'Domestic',currency:'VND',validUntil:'2099-01-01',destination:'Warehouse',paymentTerms:'On receipt',packaging:'',notes:'',internalNotes:'',externalReference:'',issuer:'',fee:0,feeTaxRate:0,documentDiscount:0,paidAmount:0,paid:qa.paid?10000:0,total:10000,neededOn:null,incoterm:'',incotermPlace:'',createdAt:'2026-11-01',updatedAt:'2026-11-01',lines:[],events:[],approvals:[],holds:[],files:[],sources:[],allowedActions:qa.accepted?['Create:Payment','Hold']:['ConfirmOrder'],guidance:{stage:qa.accepted?'Payment':'Confirmation',tasks:[{code:qa.accepted?'PAYMENT_DUE':'SELLER_CONFIRMATION',responsibleParty:'Seller',action:qa.accepted?'Create:Payment':'ConfirmOrder',documentId:'order',documentNumber:'ORD-QA',canAct:true,amount:qa.paid?0:10000}],completionBlockers:[]},money:{expected:10000,declaredPending:0,received:qa.paid?10000:0,refunded:0,netReceived:qa.paid?10000:0,outstanding:qa.paid?0:10000,overpaid:0,invoiceApplied:0}});
    window.fetch=async(input,init={})=>{
      const p=new URL(typeof input==='string'?input:input.url,location.origin).pathname;
      if(!p.startsWith('/api/'))return original(input,init);
      if(p.endsWith('/csrf'))return json({token:'qa'});
      if(p.endsWith('/refresh'))return json({accessToken:'qa',expiresAt:'2099-01-01',user:{id:'seller',displayName:'QA',email:'qa@test.test',roles:['Seller']}});
      if(p==='/api/v1/onboarding')return json([{role:'Seller',completed:true,version:'1',draft:{step:3,company:{companyName:'QA'},products:[],certificates:[],profile:{companyName:'QA'}}}]);
      if(p.includes('/workspaces/'))return json({});
      if(p.endsWith('/actions')){qa.accepted=true;return json(doc());}
      if(p.endsWith('/order')){qa.gets++;return json(doc());}
      return json([]);
    };
  })()` });
  await navigate('/');
  await evaluate("localStorage.setItem('vygo.locale','en')");
  await navigate('/seller/sales/order');
  await waitFor("document.querySelector('.order-document .sales-toolbar button[data-tone=primary]')");
  await evaluate("void(window.originalDialog=document.querySelector('dialog[open]'))");
  await click('.order-document .sales-toolbar button[data-tone=primary]');
  await waitFor("document.querySelector('.order-document .sales-toolbar').textContent.includes('Record received funds')");
  assert.ok(await evaluate("originalDialog===document.querySelector('dialog[open]')"), 'Next action appears in the same form after confirmation');
  await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Payment').click()");
  await waitFor("document.querySelector('.order-money-overview') || document.querySelector('.order-payment-schedule')");
  await evaluate("qa.paid=true;window.getsBefore=qa.gets");
  await waitFor("qa.gets>getsBefore && document.querySelector('.order-payment-progress progress')?.value===100");
  assert.ok(await evaluate("originalDialog===document.querySelector('dialog[open]') && !!document.querySelector('.order-payment-schedule')"), 'Background update preserves the open form and payment tab');
  await evaluate("qa.paid=false;window.dispatchEvent(new Event('focus'));window.getsBefore=qa.gets");
  await waitFor("qa.gets>getsBefore");
  await click('.order-document .sales-toolbar button[popovertarget]');
  await evaluate("Array.from(document.querySelectorAll('.sales-document-actions button')).find(b=>b.textContent==='Put order on hold').click()");
  await waitFor("document.querySelector('.sales-action-box textarea')");
  await evaluate("window.getsBefore=qa.gets;window.dispatchEvent(new Event('focus'))");
  await new Promise(resolve=>setTimeout(resolve,5500));
  assert.equal(await evaluate('qa.gets'),await evaluate('getsBefore'),'Refresh pauses while the user confirms an action');
  await evaluate("Array.from(document.querySelectorAll('.sales-action-box button')).find(b=>b.textContent==='Back').click()");
  await evaluate("window.dispatchEvent(new Event('focus'))");
  await waitFor('qa.gets>getsBefore');
  assert.equal(exceptions.length,0,JSON.stringify(exceptions));
  console.log('PASS confirmation exposes next action; polling refreshes related payment with unchanged version; dialog and tab preserved; action dialog pauses refresh; focus resumes; zero JS exceptions');
  await send('Browser.close').catch(()=>{});
} finally { socket?.close(); if(browser.exitCode===null)browser.kill() }
