import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5186'
await mkdir(`${root}/.local`, { recursive: true })
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19486',
  `--user-data-dir=${root}/.local/chrome-account-lifecycle-qa`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let page
  for (let i = 0; i < 70; i++) {
    try { page = (await fetch('http://127.0.0.1:19486/json').then(r => r.json())).find(p => p.type === 'page'); if (page) break } catch {}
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
    const real=fetch.bind(window), json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
    const user={id:'account-qa',displayName:'QA',email:'qa@example.test',roles:['Admin'],emailConfirmed:localStorage.getItem('qa-unverified')!=='1',emailVerificationRequired:localStorage.getItem('qa-required')==='1'};
    window.calls=[];
    window.fetch=async(input,init={})=>{
      const path=new URL(typeof input==='string'?input:input.url,location.origin).pathname;
      if(!path.startsWith('/api/'))return real(input,init);
      window.calls.push({path,method:init.method||'GET',body:init.body?JSON.parse(init.body):null});
      if(path.endsWith('/csrf'))return json({token:'qa'});
      if(path.endsWith('/refresh'))return localStorage.getItem('qa-auth')==='1'?json({accessToken:'qa',expiresAt:'2099-01-01',user}):json({errorCode:'SESSION_EXPIRED'},401);
      if(path.endsWith('/verify-reset-code'))return window.qaTokenInvalid?json({errorCode:'ACCOUNT_TOKEN_INVALID'},400):json({token:'verified-reset-grant',expiresAt:'2099-01-01'});
      if(path==='/api/v1/auth/verify-email'||path==='/api/v1/auth/reset-password')return window.qaTokenInvalid?json({errorCode:'ACCOUNT_TOKEN_INVALID'},400):new Response(null,{status:204});
      if(path.endsWith('/forgot-password')||path.endsWith('/resend-verification'))return json({message:'ACCOUNT_EMAIL_REQUESTED'},202);
      if(path==='/api/v1/auth/sessions'&&(init.method||'GET')==='GET')return json([{id:'current',createdAt:'2026-11-16T01:00:00Z',expiresAt:'2026-11-23T01:00:00Z',isCurrent:true},{id:'other',createdAt:'2026-11-15T01:00:00Z',expiresAt:'2026-11-22T01:00:00Z',isCurrent:false}].filter(s=>!window.revoked?.includes(s.id)));
      if(path.startsWith('/api/v1/auth/sessions')&&init.method==='DELETE'){window.revoked??=[];window.revoked.push(path.split('/').at(-1));return new Response(null,{status:204})}
      if(path==='/api/v1/onboarding')return json([]);
      if(path==='/api/v1/workspaces/admin')return json({});
      return json([]);
    };
  })();` })
  async function go(path) { await send('Page.navigate',{url:origin+path}); await waitFor('document.querySelector("#main-content")'); }
  async function fill(selector,value) { await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`); }
  async function submit() { await evaluate(`document.querySelector('.auth-panel form').requestSubmit()`); }
  await go('/login'); await waitFor(`document.querySelector('a[href="/forgot-password"]')`)
  await go('/forgot-password'); await waitFor(`document.querySelector('#reset-email')`)
  await fill('#reset-email','qa@example.test'); await submit(); await waitFor(`document.querySelector('#reset-code')`)
  assert.equal(await evaluate(`window.calls.filter(c=>c.path.endsWith('/forgot-password')).length`),1)
  assert.ok(await evaluate(`document.querySelector('#reset-code-hint').textContent.includes('giây')`))
  assert.ok(await evaluate(`document.querySelector('.auth-panel button[type=button]').disabled`))
  await go('/verify-email#email=qa%40example.test&token=verify-secret'); await waitFor(`document.querySelector('#account-email')`)
  assert.equal(await evaluate('location.hash'),'')
  assert.equal(await evaluate(`window.calls.filter(c=>c.path.endsWith('/verify-email')).length`),0)
  await submit(); await waitFor(`!document.querySelector('.auth-panel form')`)
  await go('/reset-password#email=qa%40example.test&token=reset-secret'); await waitFor(`document.querySelector('#reset-email')`)
  assert.equal(await evaluate('location.pathname'),'/forgot-password')
  assert.equal(await evaluate('location.hash'),'')
  await fill('#reset-email','qa@example.test'); await submit(); await waitFor(`document.querySelector('#reset-code')`)
  await fill('#reset-code','012345')
  assert.equal(await evaluate(`document.querySelector('#new-password')`),null)
  assert.equal(await evaluate(`window.calls.filter(c=>c.path.endsWith('/reset-password')).length`),0)
  await evaluate('window.realDateNow=Date.now; Date.now=()=>window.realDateNow()+61000')
  await waitFor(`document.querySelector('#reset-code-hint').textContent.includes('hết hạn')`)
  assert.ok(await evaluate(`document.querySelector('button[type=submit]').disabled`))
  await evaluate(`document.querySelector('.auth-panel button[type=button]').click()`)
  await waitFor(`window.calls.filter(c=>c.path.endsWith('/forgot-password')).length===2 && document.querySelector('#reset-code').value===''`)
  await fill('#reset-code','012345')
  await evaluate('window.qaTokenInvalid=true'); await submit(); await waitFor(`document.querySelector('[role=alert]')?.textContent.includes('hết hạn')`)
  assert.equal(await evaluate(`document.querySelector('#new-password')`),null)
  await evaluate('window.qaTokenInvalid=false'); await submit(); await waitFor(`document.querySelector('#new-password')`)
  assert.equal(await evaluate(`document.querySelector('#reset-code')`),null)
  await fill('#new-password','Vygo_New!2026'); await fill('#confirm-password','Different!2026'); await submit(); await waitFor(`document.querySelector('[role=alert]')`)
  assert.equal(await evaluate(`window.calls.filter(c=>c.path.endsWith('/reset-password')).length`),0)
  await fill('#confirm-password','Vygo_New!2026'); await submit(); await waitFor(`!document.querySelector('.auth-panel form')`)
  assert.equal(await evaluate(`window.calls.filter(c=>c.path.endsWith('/reset-password')).at(-1).body.token`),'verified-reset-grant')
  for(const locale of ['vi','en']) {
    await evaluate(`localStorage.setItem('vygo.locale',${JSON.stringify(locale)})`)
    for(const mode of ['forgot-password','verify-email','reset-password']) {
      await go('/'+mode); await waitFor(`document.querySelector('${mode==='verify-email'?'#account-email':'#reset-email'}')`)
      if(mode!=='verify-email') {
        await fill('#reset-email','qa@example.test'); await submit(); await waitFor(`document.querySelector('#reset-code')`)
        if(mode==='reset-password') {
          await fill('#reset-code','012345'); await submit(); await waitFor(`document.querySelector('#new-password')`)
        }
      }
      for(const width of [1440,390,320]) {
        await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<600}); await new Promise(r=>setTimeout(r,100));
        assert.ok(await evaluate(`document.documentElement.scrollWidth<=${width}`),mode+' '+width)
        const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true}); await writeFile(`${root}/.local/account-${mode}-${locale}-${width}.png`,Buffer.from(shot.data,'base64'))
      }
    }
  }
  await evaluate(`localStorage.setItem('qa-auth','1')`); await go('/admin/account'); await waitFor(`document.querySelector('#account-security-title')`)
  await waitFor(`document.querySelector('[aria-labelledby="account-security-title"] li')`)
  assert.equal(await evaluate(`document.querySelectorAll('[aria-labelledby="account-security-title"] li').length`),2)
  await evaluate(`document.querySelectorAll('[aria-labelledby="account-security-title"] li button')[1].click()`)
  await evaluate(`document.querySelector('[aria-labelledby="account-security-title"] [role=group] button').click()`)
  await waitFor(`document.querySelectorAll('[aria-labelledby="account-security-title"] li').length===1`)
  await evaluate(`document.querySelector('[aria-labelledby="account-security-title"] > button').click()`)
  await evaluate(`document.querySelector('[aria-labelledby="account-security-title"] [role=group] button').click()`)
  await waitFor(`document.querySelector('a[href="/login"]')`)
  assert.equal(await evaluate(`window.calls.filter(c=>c.path==='/api/v1/auth/sessions'&&c.method==='DELETE').length`),1)
  await evaluate(`localStorage.setItem('qa-unverified','1')`); await go('/admin/account'); await waitFor(`document.querySelector('#account-security-title')`)
  assert.equal(await evaluate('location.pathname'),'/admin/account')
  assert.equal(await evaluate(`window.calls.filter(c=>c.path.endsWith('/resend-verification')||c.path.endsWith('/forgot-password')).length`),0)
  await go('/verify-email'); await waitFor(`document.querySelector('#account-email')?.value==='qa@example.test'`)
  assert.equal(await evaluate(`window.calls.filter(c=>c.path.endsWith('/resend-verification')).length`),0)
  await evaluate(`localStorage.setItem('qa-required','1')`); await go('/admin/account'); await waitFor(`location.pathname==='/verify-email'`)
  await waitFor(`document.querySelector('#account-email')?.value==='qa@example.test'`)
  assert.equal(await evaluate(`window.calls.filter(c=>c.path==='/api/v1/onboarding').length`),0)
  assert.deepEqual(errors,[])
  console.log('PASS: email OTP, countdown, expiry, resend, password mismatch, invalid-code retry, explicit verification, session revocation, VI/EN at 1440/390/320px')
} finally { socket?.close(); browser.kill() }
