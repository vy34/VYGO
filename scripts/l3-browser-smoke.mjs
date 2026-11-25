import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5197'
await mkdir(`${root}/.local`, { recursive: true })
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19486',
  `--user-data-dir=${root}/.local/chrome-l3-qa`, 'about:blank',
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
  socket.addEventListener('message', event => {
    if (JSON.parse(event.data).method === 'Page.javascriptDialogOpening') void send('Page.handleJavaScriptDialog', { accept: true })
  })
  const fixture = `${root}/.local/l3-browser-evidence.pdf`
  await writeFile(fixture, '%PDF-1.4\n% browser fixture\n%%EOF')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    if(location.protocol!=='http:'&&location.protocol!=='https:')return;
    const original=fetch.bind(window),json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
    const role=localStorage.getItem('l3-role')||'seller', user={id:role,displayName:'L3 QA',companyName:'VYGO L3 QA',email:role+'@example.test',roles:[role==='seller'?'Seller':'Admin']};
    const current=()=>JSON.parse(localStorage.getItem('l3-application')||'null');
    const persist=a=>localStorage.setItem('l3-application',JSON.stringify(a));
    function detail(a){a=structuredClone(a);a.allowedActions=role==='seller'?(a.state==='Draft'?['Save','Submit','Withdraw']:a.state==='ChangesRequested'?['Revise','Withdraw']:[]):role==='reviewer'?(a.state==='UnderReview'?['Review','RequestChanges','Reject']:[]):a.state==='ReadyForApproval'?['Approve','RequestChanges','Reject']:a.state==='Approved'?['Revoke']:[];if(role==='seller'){a.review=null;a.evidence=a.evidence.filter(f=>f.kind!=='ReferenceCheck')}return a}
    window.fetch=async(input,init={})=>{
      const path=new URL(typeof input==='string'?input:input.url,location.origin).pathname;
      if(!path.startsWith('/api/'))return original(input,init);
      if(path.endsWith('/csrf'))return json({token:'qa'});
      if(path.endsWith('/refresh'))return json({accessToken:'qa',expiresAt:'2099-01-01',user});
      if(path==='/api/v1/onboarding')return json([{role:role==='seller'?'Seller':'Admin',completed:true,version:'1',draft:{}}]);
      if(path==='/api/v1/seller/profile')return json({profile:{trustLevel:2}});
      if(path==='/api/v1/auth/l3-mfa')return json({enabled:true,recent:true,reviewer:role==='reviewer',approver:role==='approver'});
      if(path.endsWith('/l3/eligibility'))return json({enabled:true,policyApproved:true,issuanceReady:true,blockers:[],policy:{version:'qa-l3',tradeAgeMonths:24,referenceAgeDays:90,grantMonths:12}});
      if(path.endsWith('/l3/orders'))return json({items:[{id:'order-qa',number:'ORD-QA',buyerName:'Domestic buyer',destination:'VN',completedAt:'2026-11-20T00:00:00Z'}],totalCount:1,page:1,pageSize:20});
      if(path.endsWith('/l3/applications')){
        if(init.method==='POST'){
          const a={id:'app-qa',companyName:'VYGO L3 QA',revision:1,issuanceReady:true,state:'Draft',version:'1',draft:{category:'',tradeType:'Export',source:'External',orderId:null,agreementId:null,deliveryProofId:null,partnerCompany:'',country:'',contactName:'',contactRole:'',contactEmail:'',partnerWebsite:'',tradeReference:'',tradeDate:null,scope:'',billOfLadingId:null,certificateOfOriginId:null,consent:false},policy:null,review:null,reviewerId:null,approverId:null,validUntil:null,evidence:[],events:[],updatedAt:new Date().toISOString()};persist(a);return json(detail(a));
        }
        const a=current();return json({items:a?[a]:[],page:1,pageSize:20,totalCount:a?1:0});
      }
      if(path.includes('/l3/applications/')){
        const a=current();
        if(init.body instanceof FormData){const f=init.body.get('file'),kind=init.body.get('kind'),e={id:crypto.randomUUID(),kind,name:f.name,type:'application/pdf',size:f.size,scanState:'Clean'};a.evidence.push(e);persist(a);return json(e)}
        if(!init.method||init.method==='GET')return json(detail(a));
        const action=path.split('/').pop(),body=JSON.parse(init.body);
        if(action==='Approve'){const keys=JSON.parse(localStorage.getItem('l3-approve-keys')||'[]');keys.push(body.requestKey);localStorage.setItem('l3-approve-keys',JSON.stringify(keys));if(keys.length===1)return json({errorCode:'REQUEST_FAILED'},503)}
        if(action==='Save')a.draft=body.draft;
        if(action==='Submit')a.state='Submitted';
        if(action==='Claim'){a.state='UnderReview';a.reviewerId=user.id}
        if(action==='Review'){a.state='ReadyForApproval';a.review=body.review}
        if(action==='Approve'){a.state='Approved';a.approverId=user.id;a.validUntil=body.validUntil+'T23:59:59Z'}
        if(action==='Revoke')a.state='Revoked';
        a.version=String(Number(a.version)+1);a.events.push({action,details:body.reason||'',createdAt:new Date().toISOString()});persist(a);return json(detail(a));
      }
      if(path.includes('/onboarding/')&&path.endsWith('/verification'))return json([]);
      if(path.includes('/notices'))return json([]);
      return json({});
    };
  })()` })
  async function button(label) { await waitFor(`Array.from(document.querySelectorAll('.l3-workspace button')).some(b=>b.textContent.trim()===${JSON.stringify(label)}&&!b.disabled)`); await evaluate(`Array.from(document.querySelectorAll('.l3-workspace button')).find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`) }
  async function fill(label, value, tag='input') {
    await evaluate(`(()=>{const e=Array.from(document.querySelectorAll('.l3-detail label')).find(l=>l.textContent.includes(${JSON.stringify(label)}))?.querySelector(${JSON.stringify(tag)});if(!e)throw Error('missing '+${JSON.stringify(label)});const proto=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:e instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e instanceof HTMLSelectElement?'change':'input',{bubbles:true}));})()`)
  }
  async function navigate(role, locale='vi') {
    if(await evaluate(`location.origin===${JSON.stringify(origin)}`))await evaluate(`localStorage.setItem('l3-role',${JSON.stringify(role)});localStorage.setItem('vygo.locale',${JSON.stringify(locale)})`)
    await send('Page.navigate',{url:'about:blank'});await waitFor(`location.href==='about:blank'`)
    await send('Page.navigate',{url:origin+(role==='seller'?'/seller/verification':'/admin/verification')})
    await waitFor(`document.querySelector('[data-l3-navigation]')`)
    await evaluate(`Array.from(document.querySelectorAll('[data-l3-navigation] button')).find(b=>b.textContent.includes('L3')).click()`)
    await waitFor(`document.querySelector('.l3-workspace')&&!document.querySelector('.l3-workspace .l3-actions button')?.disabled`)
  }
  async function upload(index) {
    const doc=await send('DOM.getDocument');const found=await send('DOM.querySelectorAll',{nodeId:doc.root.nodeId,selector:'.l3-workspace input[type=file]'})
    await send('DOM.setFileInputFiles',{nodeId:found.nodeIds[index],files:[fixture]})
    await new Promise(resolve=>setTimeout(resolve,150))
  }
  await navigate('seller');await button('Tạo hồ sơ L3');await waitFor(`document.querySelector('.l3-detail')`)
  await fill('Loại giao dịch','Domestic','select');await fill('Nguồn giao dịch','VYGO','select')
  await waitFor(`Array.from(document.querySelectorAll('.l3-detail option')).some(o=>o.value==='order-qa')`)
  await fill('Đơn VYGO đã hoàn tất','order-qa','select')
  assert.ok((await evaluate(`document.querySelector('.l3-detail').innerText`)).includes('Bằng chứng giao nhận'))
  await fill('Nguồn giao dịch','External','select');await fill('Loại giao dịch','Export','select')
  await fill('Tên pháp nhân','EU Partner GmbH');await fill('Nhóm hàng đề nghị','coffee','select');await fill('Quốc gia giao dịch','DE','select');await fill('Số tham chiếu','EXPORT-001');await fill('Ngày giao dịch','2026-11-01');await fill('Ngành hàng','Coffee exports to Germany');await fill('Người liên hệ','Buyer Reference');await fill('Chức vụ','Purchasing Director');await fill('Email công việc','buyer@example.test')
  await upload(0);await upload(1)
  await evaluate(`document.querySelector('.l3-check input').click()`)
  await button('Lưu nháp');await waitFor(`document.querySelector('.vygo-toast[role=status]')?.textContent.includes('Đã lưu')`)
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('l3-application')).draft.country`),'DE')
  await button('Gửi thẩm định');await waitFor(`JSON.parse(localStorage.getItem('l3-application')).state==='Submitted'`)
  await navigate('reviewer');await button('Nhận thẩm định');await waitFor(`document.querySelector('.l3-detail')`)
  await fill('Nhóm hàng đã xác minh','coffee','select');await fill('Quốc gia đã xác minh','DE','select');await fill('Nguồn tìm','Independent corporate directory');await fill('Kênh liên hệ','Verified corporate phone');await fill('Người xác nhận','Director verified independently');await fill('Phương thức','Phone interview');await fill('Ngày xác minh','2026-11-16');await fill('Phạm vi đã','Coffee exports to Germany');await fill('Kết quả kiểm tra','The independent EU contact confirmed the stated export transaction.','textarea')
  await upload(0)
  await evaluate(`Array.from(document.querySelectorAll('.l3-detail input[type=checkbox]:not(:disabled)')).forEach(e=>{if(!e.checked)e.click()})`)
  await button('Hoàn tất thẩm định, chuyển phê duyệt');await waitFor(`JSON.parse(localStorage.getItem('l3-application')).state==='ReadyForApproval'`)
  await navigate('approver');await button('Xem hồ sơ');await waitFor(`document.querySelector('.l3-detail')`)
  await fill('Lý do','Verified independent reference and trade evidence','textarea');await fill('Ngày hết hạn','2027-01-01')
  await button('Phê duyệt L3');await waitFor(`document.querySelector('dialog[open][role=alertdialog]')`)
  assert.ok((await evaluate('document.body.innerText')).includes('nội dung đang nhập được giữ nguyên'))
  await evaluate(`document.querySelector('dialog[open][role=alertdialog] button').click()`)
  await button('Phê duyệt L3');await waitFor(`JSON.parse(localStorage.getItem('l3-application')).state==='Approved'`)
  const retryKeys=await evaluate(`JSON.parse(localStorage.getItem('l3-approve-keys'))`);assert.equal(retryKeys.length,2);assert.equal(retryKeys[0],retryKeys[1])
  for(const locale of ['vi','en']){
    await navigate('seller',locale);await button(locale==='vi'?'Xem hồ sơ':'Open application');await waitFor(`document.querySelector('.l3-detail')`)
    assert.equal(await evaluate(`document.querySelectorAll('.l3-detail input[type=file]').length`),0)
    assert.equal(await evaluate(`document.querySelector('.l3-detail').innerText.includes('Direct reference check')`),false)
    for(const width of [1440,390,320]){
      await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<600});await new Promise(r=>setTimeout(r,150))
      const bounds=await evaluate(`({scroll:document.documentElement.scrollWidth,right:document.querySelector('.l3-workspace').getBoundingClientRect().right})`)
      assert.ok(bounds.scroll<=width&&bounds.right<=width,JSON.stringify(bounds))
      const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});await writeFile(root+'/.local/l3-'+locale+'-'+width+'.png',Buffer.from(shot.data,'base64'))
    }
  }
  assert.deepEqual(errors,[])
  console.log('PASS: Seller draft/submit, Admin review/independent approval, retry key preserved, private review hidden, VI/EN at 1440/390/320px. Browser API is mocked; SQL invariants have separate backend tests.')
} finally { socket?.close(); browser.kill() }
