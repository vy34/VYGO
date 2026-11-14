import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5174'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19429', `--user-data-dir=${root}/.local/chrome-onboarding-redesign-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19429/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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
  await send('Page.addScriptToEvaluateOnNewDocument', { source: String.raw`(() => {
    const original=fetch.bind(window), json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
    const user=()=>JSON.parse(sessionStorage.getItem('qaUser')||'null');
    const records=()=>JSON.parse(localStorage.getItem('qa.remote.'+user()?.id)||'[]');
    const save=record=>{const list=records().filter(r=>r.role!==record.role);list.push(record);localStorage.setItem('qa.remote.'+user().id,JSON.stringify(list));};
    const cases=()=>JSON.parse(localStorage.getItem('qa.cases')||'[]');
    window.qaRequests=[];
    window.fetch=async(input,init={})=>{
      const path=new URL(typeof input==='string'?input:input.url,location.origin).pathname;
      if(!path.startsWith('/api/'))return original(input,init);
      qaRequests.push({path,method:init.method||'GET'});
      if(path.endsWith('/csrf'))return json({token:'qa'});
      if(path.endsWith('/refresh'))return user()?json({accessToken:'qa-token',expiresAt:'2099-01-01',user:user()}):json({},401);
      if(path.endsWith('/logout')){sessionStorage.removeItem('qaUser');return new Response(null,{status:204})}
      if(path.includes('/workspaces/'))return json({});
      if(path==='/api/v1/seller/profile')return json({profile:{trustLevel:Number(localStorage.getItem('qa.trust.'+user().id)||0)}});
      if(path==='/api/v1/onboarding')return json(records());
      if(path==='/api/v1/onboarding/files' && init.method==='POST'){
        const f=init.body.get('file'),id=user().id+'/'+crypto.randomUUID();
        const data=new Uint8Array(await f.arrayBuffer());let binary='';for(const byte of data)binary+=String.fromCharCode(byte);
        localStorage.setItem('qa.file.'+id.split('/')[1],JSON.stringify({type:f.type,data:btoa(binary)}));
        return json({id,name:f.name,size:f.size,type:f.type});
      }
      if(path.endsWith('/business-check')){
        if(sessionStorage.getItem('qaBusinessCheckFailure'))return json({errorCode:'INTERNAL_ERROR'},500);
        window.qaCheckStarted=Date.now();
        await new Promise(resolve=>setTimeout(resolve,2500));
        if(sessionStorage.getItem('qaBusinessCheckMatched'))return json({status:'Matched',taxId:'1600192619',matchPercent:100,checkedAt:new Date().toISOString(),sourceUrl:'https://dichvuthongtin.dkkd.gov.vn/inf/default.aspx?search=1600192619',fields:[{field:'taxId',documentValue:'1600192619',registryValue:'1600192619',matches:true},{field:'companyName',documentValue:'CÔNG TY CP TẬP ĐOÀN LỘC TRỜI',registryValue:'CÔNG TY CP TẬP ĐOÀN LỘC TRỜI',matches:true},{field:'address',documentValue:'Số 23 Hà Hoàng Hổ, Phường Long Xuyên, Tỉnh An Giang, Việt Nam',registryValue:'Số 23 Hà Hoàng Hổ, Phường Long Xuyên, Tỉnh An Giang, Việt Nam',matches:true}],identity:{status:'Mismatch',fields:[]}});
        return json({status:'PartialMatch',taxId:'0312345678',matchPercent:33,checkedAt:new Date().toISOString(),sourceUrl:'https://dichvuthongtin.dkkd.gov.vn/inf/default.aspx?search=0312345678',fields:[{field:'taxId',documentValue:'0312345678',registryValue:'0312345678',matches:true},{field:'companyName',documentValue:null,registryValue:'Test company',matches:null},{field:'address',documentValue:null,registryValue:'Test address',matches:null}]});
      }
      if(path.endsWith('/business-check/progress'))return json({stage:Date.now()-(window.qaCheckStarted||Date.now())<800?'Ocr':'Lookup'});
      if(path.endsWith('/certificate-ocr')){await new Promise(resolve=>setTimeout(resolve,2500));return json({status:'Read',fileSha256:'a'.repeat(64),checkedAt:new Date().toISOString(),fields:{number:'TEST-001',issuer:'Certification body',companyName:'VietAgri Export',scope:'Rice processing and packing'},text:'Certificate number: TEST-001\nCompany name: VietAgri Export'});}
      if(path.startsWith('/api/v1/onboarding/certificate-sources'))return json({name:'GLOBALG.A.P. Supply Chain Portal',lookupUrl:'https://globalgap.org/supply-chain-portal/',registrationOnly:false});
      if(path.startsWith('/api/v1/onboarding/files/')){
        const f=JSON.parse(localStorage.getItem('qa.file.'+path.split('/').pop())||'null');
        return f?new Response(Uint8Array.from(atob(f.data),c=>c.charCodeAt(0)),{headers:{'Content-Type':f.type}}):json({},404);
      }
      if(path.endsWith('/verification'))return json(path.includes('/admin/')?cases():cases().filter(c=>c.snapshot.license?.id.startsWith(user().id+'/')));
      if(path.match(/\/admin\/verification\/[^/]+\/certificates$/)){
        const body=JSON.parse(init.body),all=cases(),c=all.find(c=>c.id===path.split('/').at(-2));
        if(body.expectedVersion!==c.version)return json({errorCode:'CASE_CHANGED'},409);
        if(!body.evidenceFileId||!body.sourceUrl||!body.recordId||!body.sourceChecked||!body.identityChecked||!body.scopeChecked)return json({errorCode:'CERTIFICATE_CHECKLIST_REQUIRED'},400);
        const record={...body,id:crypto.randomUUID(),fileId:c.snapshot.certificates[0].file.id,fileSha256:'a'.repeat(64),evidenceSha256:'b'.repeat(64),evidenceFile:{id:body.evidenceFileId,name:'source-record.pdf',size:100,type:'application/pdf'},method:'ManualOfficialSource',reviewerId:user().id,checkedAt:new Date().toISOString(),ocr:{status:'Read',fields:{},text:'',fileSha256:'a'.repeat(64),checkedAt:new Date().toISOString()}};
        c.certificateReviews=[...(c.certificateReviews||[]),record];c.certificateStatuses=[record];c.version='source-reviewed';
        localStorage.setItem('qa.cases',JSON.stringify(all));return json(c);
      }
      if(path.includes('/decisions')){
        const body=JSON.parse(init.body),all=cases(),c=all.find(c=>c.id===path.split('/').at(-2));
        if(body.expectedVersion!==c.version)return json({errorCode:'CASE_CHANGED'},409);
        if(body.action==='Approve'&&(!body.documentsChecked||!body.identityChecked||!body.scopeChecked||body.sourceNotes.trim().length<10))return json({errorCode:'REVIEW_CHECKLIST_REQUIRED'},400);
        if(body.action==='Approve'&&c.requestedLevel===2&&!all.some(b=>b.requestedLevel===1&&b.status==='Approved'&&b.snapshot.license.id===c.snapshot.license.id))return json({errorCode:'BASIC_VERIFICATION_REQUIRED'},400);
        const owner=c.snapshot.license.id.split('/')[0],previousLevel=Number(localStorage.getItem('qa.trust.'+owner)||0);
        c.status=body.action==='Approve'?'Approved':body.action==='RequestChanges'?'ChangesRequested':'Rejected';
        const resultingLevel=Math.max(0,...all.filter(v=>v.snapshot.license.id.startsWith(owner+'/')&&v.status==='Approved').map(v=>v.requestedLevel));
        localStorage.setItem('qa.trust.'+owner,String(resultingLevel));
        c.version='reviewed';c.decisions.push({actorType:'Admin',action:body.action,reason:body.reason,sourceNotes:body.sourceNotes,previousLevel,resultingLevel,createdAt:new Date().toISOString()});
        localStorage.setItem('qa.cases',JSON.stringify(all));return json(c);
      }
      if(path.match(/\/onboarding\/(Buyer|Seller)(\/complete)?$/)){
        if(sessionStorage.getItem('qaSaveFailure'))return json({errorCode:'REQUEST_FAILED'},503);
        const body=JSON.parse(init.body),role=path.split('/')[4],complete=path.endsWith('/complete');
        if(complete&&sessionStorage.getItem('qaCompleteFailure'))return json({},503);
        const previous=records().find(r=>r.role===role);
        const record={role,draft:body.draft,completed:complete||previous?.completed||false,updatedAt:new Date().toISOString(),version:String(Number(previous?.version||0)+1)};
        save(record);
        if(!complete)return json(record);
        let verification=null;const trustLevel=role==='Seller'?Number(localStorage.getItem('qa.trust.'+user().id)||0):0;
        if(role==='Seller'&&body.draft.license){
          const all=cases(),levels=body.draft.certificates.length?[1,2]:[1];
          for(const level of levels){
            const snapshot={...body.draft,requestedLevel:String(level),certificates:level===1?[]:body.draft.certificates};
            verification=all.find(c=>c.requestedLevel===level&&['Submitted','Approved'].includes(c.status)&&c.snapshot.license.id===snapshot.license.id&&JSON.stringify(c.snapshot.company)===JSON.stringify(snapshot.company));
            if(!verification){verification={id:crypto.randomUUID(),sellerProfileId:'profile',companyName:snapshot.company.companyName,requestedLevel:level,status:'Submitted',snapshot,createdAt:new Date().toISOString(),validUntil:level===1?null:'2028-11-10T23:59:59Z',version:'1',decisions:[]};all.push(verification);}
          }
          localStorage.setItem('qa.cases',JSON.stringify(all));
        }
        return json({onboarding:record,trustLevel,verification});
      }
      return json({});
    };
  })()` })
  await navigate('/')
  await evaluate(`localStorage.clear();sessionStorage.clear();localStorage.setItem('vygo.locale','vi');sessionStorage.setItem('qaUser',JSON.stringify({id:'10000000-0000-0000-0000-000000000001',displayName:'Seller QA',companyName:'VietAgri Export',email:'seller@example.test',roles:['Seller']}));`)
  await navigate('/seller/onboarding'); await step(1)
  await click('.seller-primary'); assert.ok(await evaluate('!!document.querySelector("#seller-taxId-error")'))
  await input('seller-taxId','0312345678'); await input('seller-businessType','limited'); await input('seller-foundedYear','2018'); await input('seller-province','Ho Chi Minh City'); await input('seller-address','720A Dien Bien Phu, Ho Chi Minh City')
  for(const width of [1440,768,375,320])await screenshot(width,`onboarding-v2-seller-company-${width}`)
  await next(2); await click('.seller-add-product'); await waitFor('document.querySelector(".seller-product-dialog[open]")')
  await click('.seller-suggestions button'); await click('.seller-product-dialog button[type=submit]'); await waitFor('!document.querySelector("dialog[open]")')
  await next(3)
  assert.ok(await evaluate('!document.querySelector("input[name=requestedLevel]")'))
  assert.ok(await evaluate('document.querySelector(".seller-verification-summary-title").textContent.includes("L0")'))
  await click('#seller-license .seller-file-button'); await waitFor('document.querySelector(".business-process-dialog[open]")')
  assert.ok(await evaluate('document.querySelector(".business-process-notice").textContent.includes("Sẵn sàng kiểm tra")'))
  await screenshot(1440,'onboarding-ocr-dialog-ready-1440')
  await evaluate('sessionStorage.setItem("qaBusinessCheckFailure","1")')
  await chooseFile('#seller-license input[type=file]','service-error.jpg','image/jpeg')
  await waitFor('document.querySelector(".business-scan-glass")?.textContent.includes("Dịch vụ kiểm tra đang gặp lỗi")')
  assert.ok(await evaluate('!document.querySelector(".business-scan-glass").textContent.includes("Chưa thể đọc giấy tờ tự động")'), 'An API error must not be shown as an OCR failure')
  await evaluate('sessionStorage.removeItem("qaBusinessCheckFailure")')
  await chooseFile('#seller-license input[type=file]','ERC.jpg','image/jpeg')
  await waitFor('document.querySelector(".business-scan-glass").textContent.includes("Đang đọc từng chi tiết")')
  await screenshot(1440,'onboarding-ocr-dialog-reading-1440')
  await waitFor('document.querySelector(".business-scan-glass").textContent.includes("Đang tra cứu doanh nghiệp")')
  await screenshot(1440,'onboarding-ocr-dialog-lookup-1440')
  await waitFor('document.querySelector("#seller-license .seller-preview-button")')
  await waitFor('document.querySelector(".business-process-dialog .business-document-check-tax")')
  assert.ok(await evaluate('document.querySelector("#seller-license .business-document-check-status").textContent.includes("còn trường chưa đọc được")'))
  assert.ok(await evaluate('!document.querySelector("#seller-license .business-document-check.is-matched")'))
  assert.ok(await evaluate('!!document.querySelector(".business-scan-glass.is-attention")'))
  assert.equal(await evaluate('document.querySelectorAll(".business-process-dialog .business-document-field").length'),3)
  for(const width of [1440,375,320])await screenshot(width,`onboarding-ocr-dialog-result-${width}`)
  await evaluate('sessionStorage.setItem("qaBusinessCheckMatched","1")')
  await chooseFile('#seller-license input[type=file]','140526040503462_cbtt-giay-chung-nhan-dk-doanh-nghiep-lan-thu-32-ltg.pdf','application/pdf')
  await waitFor('document.querySelector("#seller-license .business-document-check.is-matched")')
  assert.equal(await evaluate('document.querySelector("#seller-license .business-document-check-status span").textContent'),'100% thông tin khớp với Cổng Quốc gia (MST: 1600192619)')
  await click('.business-process-footer > button'); await waitFor('!document.querySelector(".business-process-dialog[open]")')
  for(const width of [1440,768,375,320]){
    await screenshot(width,`onboarding-legal-document-matched-${width}`)
    assert.ok(await evaluate('!document.querySelector("#seller-license .business-document-identity-status")'))
  }
  await evaluate('sessionStorage.removeItem("qaBusinessCheckMatched")')
  assert.ok(await evaluate('document.body.style.overflow!=="hidden"'))
  await click('#seller-license .seller-file-replace'); await waitFor('document.querySelector(".business-process-dialog[open]")')
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27}); await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27}); await waitFor('!document.querySelector(".business-process-dialog[open]")')
  assert.ok(await evaluate('document.querySelector(".seller-verification-summary-title").textContent.includes("L1")'))
  await click('#seller-license .seller-preview-button'); await waitFor('document.querySelector(".document-preview[open]")')
  await screenshot(1440,'onboarding-v2-document-preview-1440'); await screenshot(375,'onboarding-v2-document-preview-375')
  await click('.document-preview-close'); await waitFor('!document.querySelector("dialog[open]")')
  await click('.seller-certificate-suggestions button:first-child')
  await waitFor('document.querySelector(".seller-certificate-dialog[open]")')
  const certificate=await evaluate('document.querySelector(".seller-certificate-dialog input").id.split("-")[1]')
  await input('certificate-'+certificate+'-number','TEST-001'); await input('certificate-'+certificate+'-issuer','Certification body'); await input('certificate-'+certificate+'-scope','Rice processing and packing'); await input('certificate-'+certificate+'-expiry','10/11/2028')
  await chooseFile('.seller-certificate-dialog input[type=file]','certificate.jpg','image/jpeg'); await waitFor('document.querySelector(".seller-certificate-dialog .seller-preview-button")')
  await waitFor('document.querySelector(".seller-certificate-dialog .certificate-ocr-overlay")')
  assert.ok(await evaluate('document.querySelector(".seller-certificate-dialog .certificate-form-content").inert'))
  assert.ok(await evaluate('document.querySelector(".seller-certificate-dialog .certificate-form-content").disabled'))
  for(const width of [1440,320])await screenshot(width,`certificate-ocr-loading-${width}`)
  await waitFor('!document.querySelector(".seller-certificate-dialog .certificate-ocr-overlay") && document.querySelector(".seller-certificate-dialog .certificate-ocr-tag.is-read")')
  assert.equal(await evaluate('document.querySelector(".seller-certificate-dialog .certificate-ocr-tag").textContent'),'Đã đọc OCR')
  assert.ok(await evaluate('!document.querySelector(".seller-certificate-dialog .certificate-ocr-check")'))
  assert.ok(await evaluate('!document.querySelector(".seller-certificate-dialog .certificate-form-content").inert'))
  for(const width of [1440,375,320])await screenshot(width,`certificate-ocr-tag-${width}`)
  await click('.seller-certificate-dialog button[type=submit]'); await waitFor('!document.querySelector(".seller-certificate-dialog[open]")')
  assert.ok(await evaluate('getComputedStyle(document.querySelector(".seller-certificate-quick-add")).display!=="none"'))
  assert.ok(await evaluate('document.querySelector(".seller-verification-summary-title").textContent.includes("L2")'))
  await click('#seller-declaration')
  for(const width of [1440,375,320])await screenshot(width,`onboarding-v2-seller-documents-${width}`)
  await next(4); await click('#seller-confirm')
  await evaluate('sessionStorage.setItem("qaCompleteFailure","1")'); await click('.seller-primary'); await waitFor('document.querySelector(".onboarding-submit-error")')
  assert.equal(await evaluate('location.pathname'),'/seller/onboarding'); assert.ok(await evaluate('document.querySelector("#seller-confirm").checked'))
  await evaluate('sessionStorage.removeItem("qaCompleteFailure")'); await click('.seller-primary'); await waitFor('location.pathname==="/seller" && document.querySelector(".verification-workspace")')
  await waitFor('document.querySelector(".setup-current-level")?.textContent.includes("L0")')
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("qa.cases")).filter(c=>c.status==="Submitted").length'),2)
  assert.ok(await evaluate('JSON.parse(localStorage.getItem("qa.cases")).every(c=>c.decisions.length===0)'), 'Submission does not auto-approve L1')
  await screenshot(1440,'onboarding-v2-seller-workspace-1440')
  await evaluate('localStorage.removeItem("vygo.seller-onboarding.v1."+JSON.parse(sessionStorage.qaUser).id)')
  await reload(); await waitFor('document.querySelector(".verification-workspace")'); assert.equal(await evaluate('location.pathname'),'/seller')
  await click('a[href="/seller/onboarding?edit=1"]'); await step(4); await click('.seller-review-section .seller-text-button'); await step(1)
  assert.equal(await evaluate('document.querySelector("#seller-taxId").value'),'0312345678')
  console.log('PASS Seller: validation, original preview, L2 request, failure/retry, cross-device restoration, edit')

  await evaluate(`sessionStorage.setItem('qaUser',JSON.stringify({id:'20000000-0000-0000-0000-000000000002',displayName:'Buyer QA',companyName:'Global Sourcing',email:'buyer@example.test',roles:['Buyer']}));`)
  await navigate('/buyer/onboarding'); await waitFor('document.querySelector("#buyer-country")')
  await click('.buyer-next'); assert.ok(await evaluate('document.querySelector("#buyer-country").getAttribute("aria-invalid")==="true"'))
  await input('buyer-country','Viet'); await click('#buyer-country-VN')
  for(const width of [1440,375,320])await screenshot(width,`onboarding-v2-buyer-company-${width}`)
  await click('.buyer-next'); await waitFor('document.querySelector("#buyer-category")'); await input('buyer-category','rice'); await input('buyer-quantity','5'); await input('buyer-frequency','monthly')
  await click('.buyer-next'); await waitFor('document.querySelector("#buyer-verificationLevel")'); await input('buyer-verificationLevel','1')
  for(const width of [1440,375,320])await screenshot(width,`onboarding-v2-buyer-criteria-${width}`)
  await evaluate('sessionStorage.setItem("qaSaveFailure","1")'); await input('buyer-otherCriteria','Test requirements'); await waitFor('document.querySelector(".onboarding-save-status.is-error")')
  await reload(); await waitFor('document.querySelector("#buyer-otherCriteria")'); assert.equal(await evaluate('document.querySelector("#buyer-otherCriteria").value'),'Test requirements'); await waitFor('document.querySelector(".onboarding-save-status.is-error")')
  await evaluate('sessionStorage.removeItem("qaSaveFailure")'); await click('.onboarding-save-status button'); await waitFor('!document.querySelector(".onboarding-save-status")')
  await reload(); await waitFor('document.querySelector("#buyer-verificationLevel")'); assert.ok(await evaluate('document.querySelector("#buyer-verificationLevel").value.startsWith("L1")'))
  await click('.buyer-next'); await waitFor('document.querySelector("#buyer-confirm")'); await click('#buyer-confirm'); await click('.buyer-next'); await waitFor('location.pathname==="/buyer" && document.querySelector(".setup-summary")')
  await screenshot(1440,'onboarding-v2-buyer-workspace-1440'); assert.ok(await evaluate('document.querySelector(".setup-summary-actions a").href.includes("category=rice")'))
  await click('a[href="/buyer/onboarding?edit=1"]'); await waitFor('document.querySelector(".buyer-review")'); await navigate('/buyer'); await waitFor('document.querySelector(".setup-summary")')
  console.log('PASS Buyer: minimal required fields, supplier criteria, autosave failure/retry, restore, completion and edit')

  await evaluate(`sessionStorage.setItem('qaUser',JSON.stringify({id:'30000000-0000-0000-0000-000000000003',displayName:'Admin QA',email:'admin@example.test',roles:['Admin']}));`)
  await navigate('/admin'); await waitFor('document.querySelector(".verification-review")')
  await evaluate(`Array.from(document.querySelectorAll('.verification-list button')).find(e=>e.textContent.includes('L1')).click()`)
  await waitFor('document.querySelector(".verification-detail h3")?.textContent.includes("L1")')
  assert.equal(await evaluate('document.querySelector(".verification-review select").selectedOptions[0].textContent'),'Duyệt L1')
  assert.ok(await evaluate('!document.querySelector(".verification-decision-button").disabled'), 'L1 can be reviewed without certificates')
  for(const width of [1440,375,320])await screenshot(width,`onboarding-l1-admin-review-${width}`)
  await click('.verification-decision-button'); assert.ok(await evaluate('!!document.querySelector(".verification-review [role=alert]")'))
  await evaluate(`document.querySelectorAll('.verification-review .verification-checks input').forEach(e=>e.click());document.querySelectorAll('.verification-review textarea').forEach(e=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Reviewed legal originals, tax ID and official business register');e.dispatchEvent(new Event('input',{bubbles:true}));});`)
  await click('.verification-decision-button')
  await waitFor('document.querySelector(".verification-detail h3")?.textContent.includes("L2")')
  assert.equal(await evaluate('Number(localStorage.getItem("qa.trust.10000000-0000-0000-0000-000000000001"))'),1)
  console.log('PASS L1: submission stays L0, Admin checklist and source notes required, approval grants L1')
  await waitFor('document.querySelector(".certificate-source-guide a")')
  assert.ok(await evaluate('document.querySelector(".verification-decision-button").disabled'), 'L2 cannot be approved before source verification')
  await click('.certificate-source-entry > summary')
  await click('.certificate-source-form .certificate-no-expiry input')
  assert.ok(await evaluate('!document.querySelector(".certificate-source-form .localized-date-input")'))
  await click('.certificate-source-form .certificate-no-expiry input')
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".certificate-source-form .localized-date-picker")).opacity'),'0')
  for(const [key,value] of Object.entries({sourceUrl:'https://globalgap.org/certificate/TEST-001',recordId:'SOURCE-001',number:'TEST-001',issuer:'Certification body',companyName:'VietAgri Export',address:'720A Dien Bien Phu, Ho Chi Minh City',scope:'Rice processing and packing',notes:'Company and facility match the seller; scope covers rice packing',validUntil:'10/11/2028'})){
    const id=await evaluate(`document.querySelector('.certificate-source-form [id$="-${key}"]').id`);await input(id,value);
  }
  await input(await evaluate(`document.querySelector('.certificate-source-form select[id$="-status"]').id`),'Active')
  for(const width of [1440,375,320])await screenshot(width,`certificate-source-review-${width}`)
  await click('.certificate-source-form button[type=submit]');assert.ok(await evaluate('!!document.querySelector(".certificate-source-form [role=alert]")'))
  await evaluate(`document.querySelectorAll('.certificate-source-form .verification-checks input').forEach(e=>e.click());`)
  await chooseFile('.certificate-source-form input[type=file]','source-record.pdf','application/pdf')
  await waitFor('document.querySelector(".certificate-source-form .seller-file-info").textContent.includes("source-record.pdf")')
  await click('.certificate-source-form button[type=submit]')
  await waitFor('document.querySelector(".certificate-review-status.is-verified")')
  await waitFor('!document.querySelector(".verification-decision-button").disabled')
  await click('.certificate-review-history > summary');await waitFor('document.querySelector(".certificate-hash")')
  for(const width of [1440,375,320])await screenshot(width,`certificate-source-evidence-${width}`)
  for(const width of [1440,375,320])await screenshot(width,`onboarding-v2-admin-review-${width}`)
  await click('.verification-decision-button'); assert.ok(await evaluate('!!document.querySelector(".verification-review [role=alert]")'))
  await evaluate(`document.querySelectorAll('.verification-review .verification-checks input').forEach(e=>e.click());`)
  await evaluate(`document.querySelectorAll('.verification-review textarea').forEach(e=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Reviewed original documents and issuer reference');e.dispatchEvent(new Event('input',{bubbles:true}));});`)
  await click('.verification-decision-button'); await waitFor('!document.querySelector(".verification-review")')
  console.log('PASS Admin: queue, original evidence, checklist, decision')
  assert.equal(exceptions.length,0,JSON.stringify(exceptions))
  console.log('PASS responsive screenshots at 320/375/768/1440px, zero uncaught JS errors')
  await send('Browser.close').catch(()=>{})
} finally { socket?.close(); if(browser.exitCode===null)browser.kill() }
