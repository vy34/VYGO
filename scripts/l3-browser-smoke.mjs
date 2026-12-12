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
    if(!localStorage.getItem('vygo.locale'))localStorage.setItem('vygo.locale','vi');
    const original=fetch.bind(window),json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
    const role=localStorage.getItem('l3-role')||'seller', user={id:role,displayName:'L3 QA',companyName:'VYGO L3 QA',email:role+'@example.test',roles:[role==='seller'?'Seller':role==='buyer'?'Buyer':'Admin']};
    const current=()=>JSON.parse(localStorage.getItem('l3-application')||'null');
    const persist=a=>localStorage.setItem('l3-application',JSON.stringify(a));
    const history=a=>({...a,id:'app-history',state:'Revoked'});
    function detail(a){a=structuredClone(a);a.allowedActions=role==='seller'?(a.state==='Draft'?['Save','Submit','Withdraw']:a.state==='ChangesRequested'?['Revise','Withdraw']:a.state==='Revoked'?['Revise']:[]):a.state==='UnderReview'&&(role==='reviewer'||role==='admin')?['SaveReview','Review','RequestChanges','Reject']:a.state==='ReadyForApproval'&&(role==='approver'||role==='admin')?[...(a.issuanceReady?['Approve']:[]),'RequestChanges','Reject']:a.state==='Approved'&&(role==='approver'||role==='admin')?['Revoke']:[];if(role==='seller'){a.review=null;a.evidence=a.evidence.filter(f=>f.kind!=='ReferenceCheck')}return a}
    window.fetch=async(input,init={})=>{
      const path=new URL(typeof input==='string'?input:input.url,location.origin).pathname;
      if(!path.startsWith('/api/'))return original(input,init);
      if(path.endsWith('/csrf'))return json({token:'qa'});
      if(path.endsWith('/refresh'))return json({accessToken:'qa',expiresAt:'2099-01-01',user});
      if(path==='/api/v1/onboarding')return json([{role:role==='seller'?'Seller':role==='buyer'?'Buyer':'Admin',completed:true,version:'1',draft:role==='buyer'?{profile:{category:'coffee',categories:['coffee'],country:'DE',verificationLevel:'3',requireVerifiedL3Scope:false},step:3,completed:true}:{}}]);
      if(path==='/api/v1/seller/profile')return json({profile:{trustLevel:2}});
      if(path==='/api/v1/auth/l3-mfa')return json({enabled:true,recent:true,reviewer:role==='reviewer'||role==='admin',approver:role==='approver'||role==='admin'});
      if(path.endsWith('/l3/eligibility')){
        const a=current();
        const activeApplication=a&&['Draft','Submitted','UnderReview','ReadyForApproval','ChangesRequested'].includes(a.state)?{id:a.id,state:a.state}:null;
        return json({enabled:true,policyApproved:true,issuanceReady:true,blockers:[],activeApplication,policy:{version:'qa-l3',tradeAgeMonths:24,referenceAgeDays:90,grantMonths:12}});
      }
      if(path.endsWith('/l3/orders'))return json({items:[{id:'order-qa',number:'ORD-QA',buyerName:'Domestic buyer',destination:'VN',completedAt:'2026-11-20T00:00:00Z'}],totalCount:1,page:1,pageSize:20});
      if(path.endsWith('/l3/applications')){
        if(init.method==='POST'){
          const a={id:'app-qa',companyName:'VYGO L3 QA',revision:1,issuanceReady:true,state:'Draft',version:'1',draft:{category:'',tradeType:'Export',source:'External',orderId:null,agreementId:null,deliveryProofId:null,partnerCompany:'',country:'',contactName:'',contactRole:'',contactEmail:'',partnerWebsite:'',tradeReference:'',tradeDate:null,scope:'',billOfLadingId:null,certificateOfOriginId:null,consent:false},policy:null,review:null,reviewerId:null,approverId:null,validUntil:null,evidence:[],events:[],updatedAt:new Date().toISOString()};persist(a);return json(detail(a));
        }
        const a=current();
        if(a&&localStorage.getItem('l3-history-page'))return json({items:[history(a)],page:1,pageSize:20,totalCount:21});
        return json({items:a?[a]:[],page:1,pageSize:20,totalCount:a?1:0});
      }
      if(path.includes('/l3/applications/')){
        const a=current();
        if(path.endsWith('/app-history/Revise'))return json({errorCode:'L3_ACTIVE_APPLICATION_EXISTS'},409);
        if(path.endsWith('/app-history'))return json(detail(history(a)));
        if(init.body instanceof FormData){const f=init.body.get('file'),kind=init.body.get('kind'),e={id:crypto.randomUUID(),kind,name:f.name,type:'application/pdf',size:f.size,scanState:'Clean'};a.evidence.push(e);persist(a);return json(e)}
        if(!init.method||init.method==='GET')return json(detail(a));
        const action=path.split('/').pop(),body=JSON.parse(init.body);
        if(action==='Approve'){const keys=JSON.parse(localStorage.getItem('l3-approve-keys')||'[]');keys.push(body.requestKey);localStorage.setItem('l3-approve-keys',JSON.stringify(keys));if(keys.length===1)return json({errorCode:'REQUEST_FAILED'},503)}
        if(action==='Save')a.draft=body.draft;
        if(action==='Submit'){
          if(!a.draft.category)return json({errorCode:'L3_SUBMISSION_INCOMPLETE',errors:{category:['L3_SUBMISSION_INCOMPLETE']}},400);
          if(!a.draft.billOfLadingId)return json({errorCode:'L3_EVIDENCE_REQUIRED',errors:{billOfLadingId:['L3_EVIDENCE_REQUIRED']}},400);
          if(!a.draft.consent)return json({errorCode:'L3_SUBMISSION_INCOMPLETE',errors:{consent:['L3_SUBMISSION_INCOMPLETE']}},400);
          a.state='Submitted';
        }
        if(action==='Claim'){a.state='UnderReview';a.reviewerId=user.id}
        if(action==='SaveReview')a.review=body.review;
        if(action==='Review'){a.state='ReadyForApproval';a.review=body.review}
        if(action==='Approve'){a.state='Approved';a.approverId=user.id;a.validUntil=body.validUntil+'T23:59:59Z'}
        if(action==='Revoke')a.state='Revoked';
        a.version=String(Number(a.version)+1);a.events.push({action,details:body.reason||'',createdAt:new Date().toISOString()});persist(a);return json(detail(a));
      }
      if(path.includes('/onboarding/')&&path.endsWith('/verification')){
        if(role!=='seller'||!localStorage.getItem('l3-timeline'))return json([]);
        const base={sellerProfileId:'seller',companyName:'VYGO L3 QA',status:'Revoked',snapshot:{company:{taxId:'',address:''},certificates:[]},validUntil:null,version:'1',decisions:[]};
        return json([
          {...base,id:'case-l2',requestedLevel:2,createdAt:'2026-12-11T02:59:55Z'},
          {...base,id:'case-l1',requestedLevel:1,createdAt:'2026-12-11T03:00:05Z'},
        ]);
      }
      if(path==='/api/v1/membership')return json({plan:'Free',demo:false,validUntil:null,rfqUsed:0,rfqLimit:5,matchingLimit:5,advancedMatching:false,period:'2026-11'});
      if(path==='/api/v1/matching'){
        const url=new URL(typeof input==='string'?input:input.url,location.origin),strict=url.searchParams.get('requireVerifiedL3Scope')==='true';
        localStorage.setItem('l3-last-strict',String(strict));
        const common={province:'Đắk Lắk',trustLevel:3,score:100,reviewedScope:null,validUntil:null,activeL3ScopeCount:2,reasons:[{code:'Category',value:'coffee',reviewed:false}]};
        const items=[{...common,sellerId:'full-supplier',name:'Coffee Germany',l3Match:'Full',reasons:[...common.reasons,{code:'L3ScopeMatch',value:'coffee · DE',reviewed:true}],warnings:[]}];
        if(!strict)items.push({...common,sellerId:'category-supplier',name:'Coffee Japan',l3Match:'Category',reasons:[...common.reasons,{code:'L3CategoryMatch',value:'coffee · JP',reviewed:true}],warnings:['L3ScopeNotConfirmed']});
        return json({items,totalCount:items.length,limit:5,advanced:false,policyVersion:'qa-scopes',category:'coffee',categories:['coffee'],minimumLevel:3,requireVerifiedL3Scope:strict});
      }
      if(path.includes('/notices'))return json([]);
      return json({});
    };
  })()` })
  async function button(label) {
    if (['Xem hồ sơ', 'Open application'].includes(label) && await evaluate(`localStorage.getItem('l3-role')==='seller' || !localStorage.getItem('l3-role')`)) {
      await waitFor(`Array.from(document.querySelectorAll('.verification-list button')).some(b=>b.querySelector('.verification-entry-level')?.textContent==='L3'&&!b.disabled)`)
      await evaluate(`Array.from(document.querySelectorAll('.verification-list button')).find(b=>b.querySelector('.verification-entry-level')?.textContent==='L3').click()`)
      return
    }
    await waitFor(`Array.from(document.querySelectorAll('.l3-workspace button')).some(b=>b.textContent.trim()===${JSON.stringify(label)}&&!b.disabled)`)
    await evaluate(`Array.from(document.querySelectorAll('.l3-workspace button')).find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`)
  }
  async function fill(label, value, tag='input') {
    await evaluate(`(()=>{const e=Array.from(document.querySelectorAll('.l3-detail label')).find(l=>l.textContent.includes(${JSON.stringify(label)}))?.querySelector(${JSON.stringify(tag)});if(!e)throw Error('missing '+${JSON.stringify(label)});const proto=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:e instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e instanceof HTMLSelectElement?'change':'input',{bubbles:true}));})()`)
  }
  async function navigate(role, locale='vi') {
    if(await evaluate(`location.origin===${JSON.stringify(origin)}`))await evaluate(`localStorage.setItem('l3-role',${JSON.stringify(role)});localStorage.setItem('vygo.locale',${JSON.stringify(locale)})`)
    await send('Page.navigate',{url:'about:blank'});await waitFor(`location.href==='about:blank'`)
    await send('Page.navigate',{url:origin+(role==='seller'?'/seller/verification':'/admin/verification')})
    await waitFor(`document.querySelector('[data-l3-navigation]')`)
    if(role!=='seller')await evaluate(`Array.from(document.querySelectorAll('[data-l3-navigation] button')).find(b=>b.textContent.includes('L3')).click()`)
    await waitFor(`document.querySelector('.l3-workspace')&&!document.querySelector('.l3-workspace .l3-actions button')?.disabled`)
  }
  async function upload(index) {
    const doc=await send('DOM.getDocument');const found=await send('DOM.querySelectorAll',{nodeId:doc.root.nodeId,selector:'.l3-workspace input[type=file]'})
    await send('DOM.setFileInputFiles',{nodeId:found.nodeIds[index],files:[fixture]})
    await new Promise(resolve=>setTimeout(resolve,150))
  }
  async function expectSubmissionIssue(field, message) {
    await button('Gửi thẩm định')
    const notice = '.vygo-notice-dialog[open]'
    await waitFor(`document.querySelector(${JSON.stringify(notice)})`)
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(notice + ' .vygo-notice-body')}).textContent.trim()`),message)
    await evaluate(`document.querySelector(${JSON.stringify(notice + ' button')}).click()`)
    assert.equal(await evaluate(`document.activeElement.name`),field)
    assert.ok(await evaluate(`(() => { const bounds = document.activeElement.getBoundingClientRect(); return bounds.top >= 0 && bounds.bottom <= innerHeight })()`))
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('l3-application')).state`),'Draft')
  }
  await navigate('seller');await button('Tạo hồ sơ L3');await waitFor(`document.querySelector('.l3-detail')`)
  await evaluate(`(() => {
    const application = JSON.parse(localStorage.getItem('l3-application'));
    application.updatedAt = '2026-12-11T03:00:00Z';
    localStorage.setItem('l3-application', JSON.stringify(application));
    localStorage.setItem('l3-timeline','1');
  })()`)
  await navigate('seller')
  await waitFor(`document.querySelectorAll('.verification-list button').length === 3`)
  const timeline = await evaluate(`[...document.querySelectorAll('.verification-list button')].map(row => ({
    level: row.querySelector('.verification-entry-level').textContent,
    time: row.querySelector('time').textContent,
  }))`)
  assert.deepEqual(timeline.map(row => row.level), ['L1', 'L3', 'L2'])
  assert.ok(timeline.every(row => /\d{2}:\d{2}:\d{2}/.test(row.time)))
  await evaluate(`localStorage.removeItem('l3-timeline');localStorage.setItem('l3-history-page','1')`)
  await navigate('seller')
  await button('Mở bản nháp L3')
  await waitFor(`document.querySelector('.l3-detail .verification-case-state.is-draft')`)
  await button('Xem hồ sơ')
  await waitFor(`document.querySelector('.l3-detail .verification-case-state.is-revoked')`)
  await button('Tạo bản bổ sung / gia hạn')
  await waitFor(`document.querySelector('.l3-detail .verification-case-state.is-draft') && document.body.innerText.includes('Đã mở bản nháp L3 đang có.')`)
  assert.equal(await evaluate(`document.querySelector('dialog[open][role=alertdialog]')!==null`),false)
  await evaluate(`localStorage.removeItem('l3-history-page')`)
  await expectSubmissionIssue('category','Chọn nhóm hàng đề nghị.')
  await fill('Loại giao dịch','Domestic','select');await fill('Nguồn giao dịch','VYGO','select')
  await waitFor(`Array.from(document.querySelectorAll('.l3-detail option')).some(o=>o.value==='order-qa')`)
  await fill('Đơn VYGO đã hoàn tất','order-qa','select')
  assert.equal(await evaluate(`document.querySelector('#l3-trade-date').value`),'20/11/2026')
  assert.equal(await evaluate(`document.querySelector('#l3-trade-date').readOnly`),true)
  assert.equal(await evaluate(`document.querySelector('#l3-trade-date').disabled`),false)
  await fill('Đơn VYGO đã hoàn tất','','select')
  assert.equal(await evaluate(`document.querySelector('#l3-trade-date').value`),'')
  await fill('Đơn VYGO đã hoàn tất','order-qa','select')
  assert.ok((await evaluate(`document.querySelector('.l3-detail').innerText`)).includes('Bằng chứng giao nhận'))
  await fill('Nguồn giao dịch','External','select');await fill('Loại giao dịch','Export','select')
  assert.equal(await evaluate(`document.querySelector('.l3-detail input[type=date]').disabled`),false)
  assert.equal(await evaluate(`document.querySelector('.l3-detail input[type=date]').value`),'')
  await fill('Tên pháp nhân','EU Partner GmbH');await fill('Nhóm hàng đề nghị','coffee','select');await fill('Quốc gia giao dịch','DE','select');await fill('Số tham chiếu','EXPORT-001');await fill('Ngày giao dịch','2026-11-01');await fill('Ngành hàng','Coffee exports to Germany');await fill('Người liên hệ','Buyer Reference');await fill('Chức vụ','Purchasing Director');await fill('Email công việc','buyer@example.test')
  await expectSubmissionIssue('billOfLadingId','Chọn hoặc tải lên vận đơn (Bill of Lading).')
  await upload(0);await upload(1)
  await expectSubmissionIssue('consent','Xác nhận bạn có quyền cung cấp chứng từ và thông tin liên hệ.')
  await evaluate(`document.querySelector('.l3-check input').click()`)
  await button('Lưu nháp');await waitFor(`document.querySelector('.vygo-toast[role=status]')?.textContent.includes('Đã lưu')`)
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('l3-application')).draft.country`),'DE')
  await button('Gửi thẩm định');await waitFor(`JSON.parse(localStorage.getItem('l3-application')).state==='Submitted'`)
  await navigate('admin');await button('Nhận thẩm định');await waitFor(`document.querySelector('.l3-detail')`)
  assert.ok((await evaluate(`document.querySelector('.l3-review-summary').innerText`)).includes('EXPORT-001'))
  assert.equal(await evaluate(`document.querySelectorAll('.l3-review-check [role=radiogroup]').length`),3)
  assert.equal(await evaluate(`document.querySelectorAll('.l3-review-check input:checked').length`),0)
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('.l3-review-panel input')).some(e=>e.value==='buyer@example.test')`),true)
  const contactDate = await evaluate(`document.querySelector('.l3-review-contact-edit .localized-date-picker').value`)
  assert.equal(await evaluate(`document.querySelector('.l3-review-contact-edit .localized-date-input input[type=text]').value`),contactDate.split('-').reverse().join('/'))
  const previousDate = new Date(Date.parse(contactDate) - 86_400_000).toISOString().slice(0, 10)
  await fill('Ngày liên hệ thực tế',previousDate.split('-').reverse().join('/'),'input[type=text]')
  assert.equal(await evaluate(`document.querySelector('.l3-review-contact-edit .localized-date-picker').value`),previousDate)
  async function expectReviewIssue(field, control, message) {
    await button('Chuyển phê duyệt')
    const target = `[data-review-field="${field}"]`
    await waitFor(`document.querySelector(${JSON.stringify(`${target} [role=alert]`)})`)
    assert.ok(await evaluate(`document.activeElement.matches(${JSON.stringify(`${target} ${control}`)})`))
    assert.ok((await evaluate(`document.querySelector(${JSON.stringify(`${target} [role=alert]`)}).textContent`)).includes(message))
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('l3-application')).state`),'UnderReview')
  }
  await expectReviewIssue('identityResult','input[type=radio]','chủ thể và đối tác')
  for(const label of ['Chủ thể & đối tác','Chứng từ giao dịch','Mặt hàng & nơi giao dịch'])await evaluate(`document.querySelector('[role=radiogroup][aria-label="${label}"] input[value=Matched]').click()`)
  await expectReviewIssue('independentSource','input','nguồn liên hệ độc lập')
  await fill('Nguồn liên hệ độc lập','Independent corporate directory')
  await expectReviewIssue('evidenceId','select','bằng chứng xác nhận')
  const formattedDate = previousDate.split('-').reverse().join('/')
  const generatedFindings = await evaluate(`document.querySelector('.l3-review-internal textarea').value`)
  assert.ok(generatedFindings.includes(`ngày ${formattedDate}.`))
  await upload(0)
  await waitFor(`!document.querySelector('.l3-review-field-error')`)
  assert.equal(await evaluate(`document.querySelector('button[data-action=Review]').disabled`),false)
  assert.equal(await evaluate(`document.querySelectorAll('.l3-review-panel details, .l3-mfa details').length`),0)
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('.l3-review-contact-edit input, .l3-review-notes textarea, .l3-review-internal textarea, .l3-review-conclusion')).every(e=>e.checkVisibility())`),true)
  await fill('Kết quả xác nhận','Partner confirmed EXPORT-001 by email. Evidence attached.','textarea')
  assert.equal(await evaluate(`document.querySelector('.l3-review-internal textarea').value`),'Partner confirmed EXPORT-001 by email. Evidence attached.')
  await button('Lưu tiến độ');await waitFor(`JSON.parse(localStorage.getItem('l3-application')).review?.findings==='Partner confirmed EXPORT-001 by email. Evidence attached.'`)
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('l3-application')).review.checkedOn`),previousDate)
  await navigate('admin');await button('Xem hồ sơ');await waitFor(`document.querySelector('.l3-review-panel')`)
  assert.equal(await evaluate(`document.querySelector('.l3-review-internal textarea').value`),'Partner confirmed EXPORT-001 by email. Evidence attached.')
  const legacyFindings = generatedFindings.replace(`ngày ${formattedDate}.`,`ngày ${previousDate}.`)
  await evaluate(`(() => {
    const stored = JSON.parse(localStorage.getItem('l3-application'));
    stored.review.findings = ${JSON.stringify(legacyFindings)};
    localStorage.setItem('l3-application', JSON.stringify(stored));
  })()`)
  await navigate('admin');await button('Xem hồ sơ');await waitFor(`document.querySelector('.l3-review-panel')`)
  assert.equal(await evaluate(`document.querySelector('.l3-review-internal textarea').value`),generatedFindings)
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('.l3-review-check input:checked')).filter(e=>e.value==='Matched').length`),3)
  assert.equal(await evaluate(`document.querySelector('button[data-action=Review]').disabled`),false)
  for(const width of [1440,390,320]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<600})
    await new Promise(r=>setTimeout(r,150))
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),'Review layout fits viewport')
    assert.ok(await evaluate(`(() => {
      const field = document.querySelector('.l3-review-reference');
      const select = field.querySelector('select').getBoundingClientRect();
      const preview = field.querySelector('.l3-review-preview').getBoundingClientRect();
      return preview.left >= select.right && Math.abs(preview.top + preview.height / 2 - select.top - select.height / 2) < 1;
    })()`),'Confirmation evidence preview stays beside the selector')
    await evaluate(`document.activeElement.blur();window.scrollTo({top:0,behavior:'instant'})`)
    const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});await writeFile(root+'/.local/l3-review-'+width+'.png',Buffer.from(shot.data,'base64'))
  }
  await button('Chuyển phê duyệt');await waitFor(`JSON.parse(localStorage.getItem('l3-application')).state==='ReadyForApproval'`)
  await evaluate(`(() => {
    const application = JSON.parse(localStorage.getItem('l3-application'));
    application.issuanceReady = false;
    application.maximumValidUntil = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    localStorage.setItem('l3-application', JSON.stringify(application));
  })()`)
  await navigate('admin');await button('Xem hồ sơ');await waitFor(`document.querySelector('.l3-detail')`)
  assert.equal(await evaluate(`document.querySelector('.l3-detail').innerText.includes('Chưa đủ cấu hình')`),false)
  assert.equal(await evaluate(`document.querySelector('.l3-record-expiry').textContent.trim()`),'')
  assert.equal(await evaluate(`!!document.querySelector('button[data-action=Approve]')`),false)
  const expiryDate = await evaluate(`document.querySelector('.l3-review-decision .localized-date-picker').max`)
  assert.equal(await evaluate(`document.querySelector('.l3-review-decision .localized-date-input input[type=text]').value`),expiryDate.split('-').reverse().join('/'))
  await button('Phê duyệt L3 (thử)');await waitFor(`document.querySelector('.vygo-confirm-dialog[open]')`)
  for (const width of [1440, 320]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600})
    await waitFor(`innerWidth === ${width}`)
    const bounds = await evaluate(`(() => {
      const dialog = document.querySelector('.vygo-confirm-dialog[open]');
      const { width, left, right } = dialog.getBoundingClientRect();
      const footer = dialog.querySelector('footer');
      return { width, left, right, overflow: footer.scrollWidth > footer.clientWidth };
    })()`)
    assert.ok(bounds.width <= Math.min(420, width - 32) && bounds.left >= 16 && bounds.right <= width - 16 && !bounds.overflow, JSON.stringify(bounds))
  }
  await evaluate(`document.querySelector('.vygo-confirm-dialog button[data-tone=primary]').click()`)
  await waitFor(`document.querySelector('.verification-case-state.is-approved')?.textContent.trim() === 'Đã cấp L3 (mô phỏng)'`)
  assert.equal(await evaluate(`document.querySelector('.l3-record-state').textContent.trim()`),'Đã cấp L3 (mô phỏng)')
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('l3-application')).state`),'ReadyForApproval')
  assert.equal(await evaluate(`localStorage.getItem('l3-approve-keys')`),null)
  await button('Kết thúc mô phỏng')
  await waitFor(`document.querySelector('.verification-case-state.is-readyforapproval')?.textContent.trim() === 'Chờ phê duyệt'`)
  await evaluate(`(() => {
    const application = JSON.parse(localStorage.getItem('l3-application'));
    application.issuanceReady = true;
    delete application.maximumValidUntil;
    localStorage.setItem('l3-application', JSON.stringify(application));
  })()`)
  await navigate('admin');await button('Xem hồ sơ');await waitFor(`document.querySelector('.l3-detail')`)
  assert.ok(await evaluate(`!!document.querySelector('.l3-review-reference .l3-review-preview:enabled')`))
  assert.ok(await evaluate(`!!document.querySelector('.l3-review-reference select:disabled')`))
  await fill('Lý do','Verified independent reference and trade evidence','textarea');await fill('Ngày hết hạn','23/01/2027','input[type=text]')
  await button('Phê duyệt L3');await waitFor(`document.querySelector('.vygo-confirm-dialog[open]')`)
  await evaluate(`document.querySelector('.vygo-confirm-dialog button[data-tone=primary]').click()`)
  await waitFor(`document.querySelector('dialog[open][role=alertdialog]')`)
  assert.ok((await evaluate('document.body.innerText')).includes('nội dung đang nhập được giữ nguyên'))
  await evaluate(`document.querySelector('dialog[open][role=alertdialog] button').click()`)
  await button('Phê duyệt L3');await waitFor(`document.querySelector('.vygo-confirm-dialog[open]')`)
  await evaluate(`document.querySelector('.vygo-confirm-dialog button[data-tone=primary]').click()`)
  await waitFor(`JSON.parse(localStorage.getItem('l3-application')).state==='Approved'`)
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('l3-application')).validUntil`),'2027-01-23T23:59:59Z')
  await waitFor(`document.querySelector('.l3-record-expiry time')?.textContent === '23/01/2027'`)
  assert.equal(await evaluate(`(()=>{const a=JSON.parse(localStorage.getItem('l3-application'));return a.reviewerId===a.approverId})()`),true)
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
  for(const locale of ['vi','en']){
    await evaluate(`localStorage.setItem('l3-role','buyer');localStorage.setItem('vygo.locale',${JSON.stringify(locale)})`)
    await send('Page.navigate',{url:origin+'/buyer/matching'})
    await waitFor(`document.querySelectorAll('.matching-card').length===2`)
    assert.ok((await evaluate(`document.querySelector('.matching-scope-filter').textContent`)).includes(locale==='vi'?'Chỉ tìm phạm vi':'Only matching'))
    assert.equal(await evaluate(`document.querySelector('.matching-card h3').textContent`),'Coffee Germany')
    await evaluate(`document.querySelector('.matching-scope-filter input').click()`)
    await waitFor(`document.querySelectorAll('.matching-card').length===1 && localStorage.getItem('l3-last-strict')==='true'`)
    await evaluate(`document.querySelector('.matching-scope-filter input').click()`)
    await waitFor(`document.querySelectorAll('.matching-card').length===2 && localStorage.getItem('l3-last-strict')==='false'`)
    for(const width of [1440,390,320]){
      await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<600})
      await new Promise(r=>setTimeout(r,150))
      assert.ok(await evaluate(`document.documentElement.scrollWidth<=${width}`),'Matching page overflow at '+width)
      const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})
      await writeFile(root+'/.local/l3-matching-'+locale+'-'+width+'.png',Buffer.from(shot.data,'base64'))
    }
  }
  assert.deepEqual(errors,[])
  console.log('PASS: Seller draft/submit, single Admin review then approval, retry key preserved, private review hidden, relaxed/strict matching, VI/EN at 1440/390/320px. Browser API is mocked; SQL invariants have separate backend tests.')
} finally { socket?.close(); browser.kill() }
