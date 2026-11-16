import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5182'
await mkdir(`${root}/.local`, { recursive: true })
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19472',
  `--user-data-dir=${root}/.local/chrome-product-emails-qa`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let page
  for (let i = 0; i < 70; i++) {
    try { page = (await fetch('http://127.0.0.1:19472/json').then(r => r.json())).find(p => p.type === 'page'); if (page) break } catch {}
    await new Promise(r => setTimeout(r, 100))
  }
  assert.ok(page)
  socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0
  const pending = new Map(), errors = []
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params)
    const entry = pending.get(message.id)
    if (entry) { clearTimeout(entry.timer); pending.delete(message.id); message.error ? entry.reject(message.error) : entry.resolve(message.result) }
  })
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence, timer = setTimeout(() => reject(new Error(method)), 15000)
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
      await new Promise(r => setTimeout(r, 100))
    }
    throw new Error(`Failed: ${expression}; ${await evaluate('document.body.innerText.slice(0,2000)')}`)
  }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Storage.clearDataForOrigin', { origin, storageTypes: 'local_storage' })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const original=fetch.bind(window), json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
    const user={id:'buyer-email-qa',displayName:'Buyer QA',companyName:'VYGO QA',email:'buyer@example.test',roles:['Buyer']};
    const initial={role:'Buyer',completed:false,version:'1',draft:{step:1,profile:{companyName:'VYGO QA',contactName:'Buyer QA',contactEmail:user.email,country:'VN',region:'asia',categories:['coffee'],category:'coffee',quantity:'5',unit:'tons',frequency:'monthly',verificationLevel:'0',certificates:[],factoryAudit:false,traceability:false,productEmailOptIn:false}}};
    const record=()=>JSON.parse(localStorage.getItem('email-onboarding')||'null')||initial;
    const settings=()=>JSON.parse(localStorage.getItem('email-settings')||'null')||{enabled:false,locale:'vi',categories:['coffee']};
    window.fetch=async(input,init={})=>{
      const path=new URL(typeof input==='string'?input:input.url,location.origin).pathname;
      if(!path.startsWith('/api/'))return original(input,init);
      if(path.endsWith('/csrf'))return json({token:'qa'});
      if(path.endsWith('/refresh'))return json({accessToken:'qa',expiresAt:'2099-01-01',user});
      if(path==='/api/v1/onboarding')return json([record()]);
      if(path.startsWith('/api/v1/onboarding/Buyer')){
        if(window.emailCompleteFail&&path.endsWith('/complete'))return json({},503);
        const body=JSON.parse(init.body),current=record();
        const updated={...current,draft:body.draft,completed:path.endsWith('/complete')||current.completed,version:String(Number(current.version)+1)};
        localStorage.setItem('email-onboarding',JSON.stringify(updated));
        if(path.endsWith('/complete')){
          if(typeof body.productEmailEnabled==='boolean')localStorage.setItem('email-settings',JSON.stringify({...settings(),enabled:body.productEmailEnabled,locale:body.productEmailLocale}));
          return json({onboarding:updated,trustLevel:0,verification:null});
        }
        return json(updated);
      }
      if(path==='/api/v1/product-emails'){
        if(window.emailFail||localStorage.getItem('email-fail')==='1')return json({},503);
        return json(settings());
      }
      if(path==='/api/v1/product-emails/history')return json([{id:'digest-1',day:'2026-11-16',state:'Sent',productCount:2,attempts:1}]);
      if(path.includes('/notices'))return json([]);
      if(path.includes('/membership'))return json({demo:false,rfqUsed:0,rfqLimit:3,matchingLimit:5,period:'2026-11'});
      return json({});
    };
  })()` })
  const checkbox = '#buyer-product-email'
  async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`) }
  async function navigate(waitReady = true) {
    await send('Page.navigate', { url: 'about:blank' })
    await waitFor(`location.href==='about:blank' && !document.querySelector('#buyer-title')`)
    await send('Page.navigate', { url: `${origin}/buyer/onboarding?edit=1` })
    await waitFor(`document.querySelector('#buyer-title')`)
    if (!await evaluate(`!!document.querySelector(${JSON.stringify(checkbox)})`)) await click('.buyer-progress li:nth-child(2) button')
    await waitFor(`document.querySelector(${JSON.stringify(checkbox)})`)
    if (waitReady) await waitFor(`!document.querySelector(${JSON.stringify(checkbox)}).disabled`)
  }
  async function finish() {
    await click('.buyer-next'); await waitFor(`document.querySelector('.buyer-criteria')`)
    await click('.buyer-next'); await waitFor(`document.querySelector('#buyer-confirm')`)
    await click('#buyer-confirm'); await click('.buyer-next')
  }
  await navigate()
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(checkbox)}).checked`), false)
  await click(checkbox)
  await waitFor(`JSON.parse(localStorage.getItem('email-onboarding')||'null')?.draft.profile.productEmailOptIn===true`)
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('email-settings')||'null')?.enabled||false`), false)
  await navigate()
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(checkbox)}).checked`), true)
  await evaluate(`window.emailCompleteFail=true`)
  await finish(); await waitFor(`document.querySelector('.onboarding-submit-error')`)
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('email-settings')||'null')?.enabled||false`), false)
  await evaluate(`window.emailCompleteFail=false`); await click('.buyer-next')
  await waitFor(`location.pathname==='/buyer'`)
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('email-settings')).enabled`), true)
  await send('Page.navigate', { url: `${origin}/buyer/account` }); await waitFor(`document.querySelector('.ss-account')`)
  assert.equal(await evaluate(`!!document.querySelector('.product-email-preferences')`), false)
  await evaluate(`localStorage.setItem('email-settings',JSON.stringify({enabled:false,locale:'vi',categories:['coffee']}))`)
  await navigate()
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(checkbox)}).checked`), false)
  await evaluate(`localStorage.setItem('email-fail','1')`); await navigate(false)
  await waitFor(`document.querySelector('.buyer-email-opt-in [role=alert]')`)
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(checkbox)}).disabled`), true)
  await evaluate(`localStorage.removeItem('email-fail')`); await click('.buyer-email-opt-in button')
  await waitFor(`!document.querySelector(${JSON.stringify(checkbox)}).disabled`)
  for (const locale of ['vi', 'en']) {
    await evaluate(`localStorage.setItem('vygo.locale',${JSON.stringify(locale)})`); await navigate()
    assert.match(await evaluate(`document.querySelector('.buyer-email-opt-in label').textContent`), locale === 'vi' ? /nông sản mới/ : /new products/)
    for (const width of [1440, 390, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 600 })
      await new Promise(r => setTimeout(r, 150))
      const bounds = await evaluate(`({scroll:document.documentElement.scrollWidth,right:document.querySelector('.buyer-email-opt-in').getBoundingClientRect().right})`)
      assert.ok(bounds.scroll <= width && bounds.right <= width, JSON.stringify(bounds))
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
      await writeFile(`${root}/.local/onboarding-product-emails-${locale}-${width}.png`, Buffer.from(shot.data, 'base64'))
    }
  }
  assert.deepEqual(errors, [])
  console.log('PASS: onboarding checkbox, draft persistence, atomic completion, retry, unsubscribe hydration, VI/EN and desktop/mobile layouts')
} finally { socket?.close(); browser.kill() }
