import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5175'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19472', `--user-data-dir=${root}/.local/chrome-payment-attention-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19472/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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

  await send('Page.enable'); await send('Runtime.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    localStorage.setItem('vygo.locale', sessionStorage.getItem('qa.locale') || 'vi');
    const original = fetch.bind(window), json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json'}});
    const seller = () => location.pathname.startsWith('/seller');
    window.fetch = async (input, init = {}) => {
      const u = new URL(typeof input === 'string' ? input : input.url, location.origin), p = u.pathname;
      if (!p.startsWith('/api/')) return original(input, init);
      if (p.endsWith('/csrf')) return json({token:'qa'});
      if (p.endsWith('/refresh')) return json({accessToken:'qa',expiresAt:'2099-01-01',user:{id:seller()?'seller':'buyer',displayName:'QA',email:'qa@test.test',roles:[seller()?'Seller':'Buyer']}});
      if (p === '/api/v1/onboarding') return json([{role:seller()?'Seller':'Buyer',completed:true,version:'1',draft:{step:3,company:{companyName:'QA'},products:[],certificates:[],profile:{companyName:'QA'}}}]);
      if (p.includes('/workspaces/')) return json({});
      if (p.endsWith('/buyer-order-activity') || p.endsWith('/seller-order-activity')) {
        if(p.endsWith('/seller-order-activity') !== seller()) throw new Error('Chart requested for the wrong workspace');
        if(sessionStorage.getItem('qa.chartFail')) return json({title:'UNAVAILABLE'},500);
        const count=Number(u.searchParams.get('months')||6);
        const months=Array.from({length:count},(_,i)=>({month:new Date(Date.UTC(2026,11-count+i,1)).toISOString().slice(0,7),count:sessionStorage.getItem('qa.chartEmpty')?0:i%4}));
        const total=months.reduce((sum,row)=>sum+row.count,0);
        return json({months,total,statuses:[{status:'AwaitingConfirmation',count:total?1:0},{status:'InProgress',count:total?total-2-Math.floor(total/2):0},{status:'Completed',count:Math.floor(total/2)},{status:'Cancelled',count:total?1:0}]});
      }
      if (p.endsWith('/payment-attention')) {
        if(sessionStorage.getItem('qa.fail')) return json({title:'UNAVAILABLE'},500);
        if(sessionStorage.getItem('qa.empty')) return json([]);
        return json(['Overdue','Today','Upcoming','Pending'].filter(status => status !== 'Pending' || !sessionStorage.getItem('qa.automaticOnly')).flatMap((status,index) => Array.from({length:status==='Today'?7:1},(_,i)=>({orderId:status+i,orderNumber:'ORD-'+status+i,partnerName:'Cty TNHH DASUN',currency:status==='Upcoming'?'USD':'VND',installmentKey:status+i,label:'Đợt thanh toán',dueOn:'2026-11-21',overdueDays:status==='Overdue'?2:0,status,amount:(index+1)*1000000}))));
      }
      if (p.includes('/notices') || p.includes('/verification') || p.includes('/conversations')) return json([]);
      if (p.includes('/suppliers/me') || p.includes('/suppliers/own') || p.includes('/seller/profile')) return json({},404);
      if (p.includes('/membership')) return json({rfqLimit:10,rfqUsed:0});
      return json({items:[],totalCount:0,totalPages:0,page:1});
    };
  })();` })
  async function navigate(path) {
    const previous = await evaluate('performance.timeOrigin')
    await send('Page.navigate',{url:origin+path})
    await waitFor(`performance.timeOrigin !== ${previous} && document.readyState === 'complete'`)
    await waitFor(`document.querySelector('.payment-attention')`)
    await waitFor(`!document.getElementById('vygo-startup')`)
  }
  for (const role of ['seller','buyer']) {
    await navigate('/'+role)
    await waitFor(`document.querySelectorAll('.payment-attention-filters button').length === 4`)
    {
      await waitFor(`document.querySelectorAll('.buyer-month-column').length === 6`)
      assert.equal(await evaluate(`document.querySelectorAll('.ss-overview .ss-shortcuts').length`),0,'The old shortcut strip is replaced')
      assert.equal(await evaluate(`document.querySelector('.buyer-chart-controls a')`),null,'Chart header has no order link')
      assert.equal(await evaluate(`document.querySelectorAll('.buyer-status-row').length`),4)
      await evaluate(`(()=>{const select=document.querySelector('.buyer-chart-controls select');select.value='12';select.dispatchEvent(new Event('change',{bubbles:true}))})()`)
      await waitFor(`document.querySelectorAll('.buyer-month-column').length === 12`)
    }
    assert.equal(await evaluate(`document.querySelector('.payment-attention details, .payment-attention summary, .payment-attention-more')`),null,'Payment details have no collapse controls')
    assert.equal(await evaluate(`document.querySelector('.payment-attention li a').checkVisibility()`),true,'Payment rows are visible on arrival')
    await evaluate(`document.querySelector('[data-status=Today]').click()`)
    await waitFor(`document.querySelectorAll('.payment-attention li').length === 7`)
    assert.ok(await evaluate(`document.querySelector('[data-status=Today]').textContent.includes('7 khoản')`))
    assert.ok(await evaluate(`document.querySelector('[data-status=Today] small').textContent === new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND'}).format(14000000)`),'Installment totals are summed')
    assert.equal(await evaluate(`document.querySelector('.payment-attention li a').getAttribute('href')`),'/'+role+'/sales/Today0')
    for (const width of [1440,375]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<600})
      await new Promise(resolve=>setTimeout(resolve,150))
      assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'),'No horizontal overflow')
      assert.ok(await evaluate(`document.querySelector('.ss-overview > .payment-attention-compact') && !document.querySelector('.ss-next') && document.querySelector('.payment-attention').getBoundingClientRect().height < 700`),'Payments replace the suggestion panel in a compact layout')
      if(width===1440) assert.ok(await evaluate(`document.querySelector('.payment-attention').getBoundingClientRect().left >= document.querySelector('.ss-metrics').getBoundingClientRect().right && document.querySelector('.payment-attention').getBoundingClientRect().top < document.querySelector('.ss-metrics').getBoundingClientRect().bottom`),'Payments sit beside the overview metrics')
      assert.ok(await evaluate(`[...document.querySelectorAll('.payment-attention-filters button')].every(e=>getComputedStyle(e).borderColor === (e.getAttribute('aria-pressed') === 'true' ? 'rgb(32, 91, 70)' : 'rgb(205, 219, 191)'))`),'Payment frames retain green borders')
      assert.ok(await evaluate(`(() => {const [a,b]=document.querySelectorAll('.ss-metric');return a.getBoundingClientRect().right <= b.getBoundingClientRect().left})()`),'Original metrics stay side by side')
      assert.equal(await evaluate(`document.querySelector('.payment-attention header > a')`),null,'Payment header has no transaction link')
      const screenshot = await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})
      await writeFile(root+'/.local/payment-attention-'+role+'-'+width+'.png',Buffer.from(screenshot.data,'base64'))
    }
    await evaluate(`document.querySelector('[data-status=Pending]').click()`)
    await waitFor(`document.querySelector('.payment-attention-details').checkVisibility()`)
    await waitFor(`document.querySelectorAll('.payment-attention li').length === 1`)
    assert.ok(await evaluate(`document.querySelector('.payment-attention-help').textContent.includes(${JSON.stringify(role==='seller'?'xác nhận số tiền thực nhận':'chờ người bán xác nhận')})`))
    assert.ok(await evaluate(`document.querySelector('.payment-attention-guide').textContent.includes('tự động ghi nhận')`))
    await evaluate(`sessionStorage.setItem('qa.automaticOnly','1');window.dispatchEvent(new Event('vygo:bank-payment'))`)
    await waitFor(`document.querySelectorAll('.payment-attention-filters button').length === 3`)
    assert.equal(await evaluate(`document.querySelector('[data-status=Pending]')`),null,'Manual group disappears when no declarations remain')
    assert.equal(await evaluate(`document.querySelector('[aria-pressed=true][data-status]').dataset.status`),'Overdue','Selection falls back to a visible group after confirmation')
    await evaluate(`sessionStorage.removeItem('qa.automaticOnly')`)
  }
  await evaluate(`sessionStorage.setItem('qa.chartEmpty','1')`)
  await navigate('/buyer')
  await waitFor(`document.querySelector('.buyer-chart-empty')`)
  await evaluate(`sessionStorage.removeItem('qa.chartEmpty');sessionStorage.setItem('qa.chartFail','1')`)
  await navigate('/buyer')
  await waitFor(`document.querySelector('.buyer-order-charts [role=alert]')`)
  await evaluate(`sessionStorage.removeItem('qa.chartFail');document.querySelector('.buyer-order-charts [role=alert] button').click()`)
  await waitFor(`document.querySelectorAll('.buyer-month-column').length === 6`)
  await evaluate(`sessionStorage.setItem('qa.empty','1')`)
  await navigate('/buyer')
  await waitFor(`document.querySelector('.payment-attention-empty')`)
  assert.equal(await evaluate(`document.querySelectorAll('.payment-attention-filters button').length`),3)
  assert.ok(await evaluate(`document.querySelector('.payment-attention-empty').textContent.includes('7 ngày tới')`),'Empty state describes the tracking window')
  await evaluate(`sessionStorage.removeItem('qa.empty');sessionStorage.setItem('qa.fail','1')`)
  await navigate('/buyer')
  await waitFor(`document.querySelector('.payment-attention-error')`)
  await evaluate(`sessionStorage.removeItem('qa.fail');document.querySelector('.payment-attention-error button').click()`)
  await waitFor(`document.querySelectorAll('.payment-attention-filters button').length === 4`)
  await evaluate(`sessionStorage.setItem('qa.locale','en')`)
  await navigate('/seller')
  await waitFor(`document.querySelector('.payment-attention').textContent.includes('Due today')`)
  assert.equal(exceptions.length,0,JSON.stringify(exceptions))
  console.log('PASS payment overview: buyer/seller, installment groups, pending confirmation, currency totals, navigation, expansion, empty/error/retry, VI/EN, desktop/mobile; zero JS exceptions')
  await send('Browser.close').catch(()=>{})
} finally { socket?.close(); if(browser.exitCode===null)browser.kill() }

