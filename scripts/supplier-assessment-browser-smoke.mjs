import { spawn } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
import { unzipSync, strFromU8 } from '../VYGO_FE/node_modules/fflate/esm/index.mjs'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5192'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19469', `--user-data-dir=${root}/.local/chrome-supplier-assessment-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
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
      try { if (await evaluate(`Boolean(${expression})`)) return } catch (error) { if (!/context|navigated|closed/i.test(error.message)) throw error }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new Error(`Condition failed: ${expression}; URL: ${await evaluate('location.href')}; text: ${await evaluate('document.body.innerText.slice(-1200)')}`)
  }
  async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); await new Promise(resolve => setTimeout(resolve, 90)) }
  async function exportedDocument() {
    await waitFor('window.qaBlob && window.qaFilename.endsWith(".docx")');
    const data = await evaluate('window.qaBlob.arrayBuffer().then(buffer => Array.from(new Uint8Array(buffer)))');
    const bytes = new Uint8Array(data);
    const entries = unzipSync(bytes);
    assert.ok(entries['[Content_Types].xml']);
    const xml = strFromU8(entries['word/document.xml']);
    assert.ok(xml.includes('<w:tbl>'), 'Word summary contains formatted tables');
    assert.ok(xml.includes('w:w="11906"'), 'Word summary uses A4 paper');
    assert.ok(!xml.includes('PRIVATE_CONTACT_MARKER'), 'Private data is excluded');
    assert.equal(await evaluate('window.qaBlob.type'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    return { bytes, xml };
  }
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



  await send('Page.enable');await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument',{source:String.raw`(()=>{
    const original=fetch.bind(window),json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
    const report=()=>({supplierId:'10000000-0000-0000-0000-000000000001',supplierName:'VietAgri Coffee',level:sessionStorage.qaExpired?0:2,generatedAt:'2026-11-19T12:00:00Z',selfDeclaredFields:['PublicProfile','Products','Capacity','Facilities','Markets','Experience','CommercialTerms','LaboratoryReports'],checks:sessionStorage.qaExpired?[]:[
      {kind:'LegalIdentity',name:'',level:1,subjectName:'VietAgri Coffee Company',scope:null,reviewedAt:'2026-11-01T12:00:00Z',validUntil:null,method:'AdminReview',issuer:null,certificateNumber:null,facilityAddress:null},
      {kind:'Certificate',name:'ISO 22000',level:2,subjectName:'VietAgri Coffee Company',scope:'Coffee packing at processing plant A only. Coverage does not include other products.',reviewedAt:'2026-11-10T12:00:00Z',validUntil:'2027-11-10T12:00:00Z',method:'SourceCrossCheck',issuer:'Reviewed certification body',certificateNumber:'ISO-123',facilityAddress:'Processing plant A, Dak Lak'}]});
    const profile=()=>({id:'10000000-0000-0000-0000-000000000001',displayName:'VietAgri Coffee',sellerType:'Company',province:'Dak Lak',descriptionVi:'Supplier profile for the public trust report browser check.',descriptionEn:'Supplier profile for the public trust report browser check.',monthlyCapacityTons:100,trustLevel:2,verifiedAt:'2026-11-01T12:00:00Z',createdAt:'2026-11-01T12:00:00Z',updatedAt:'2026-11-19T12:00:00Z',categories:[{code:'coffee',nameVi:'Coffee',nameEn:'Coffee'}],markets:[],certificates:[],trustReport:report(),storefront:{taxId:'Public tax ID',contactName:'PRIVATE_CONTACT_MARKER',facilities:sessionStorage.qaNoMedia?'':'Seller-declared processing facilities',growingRegions:'Dak Lak',gallery:sessionStorage.qaNoMedia?[]:[{dataUrl:'/images/connection/rice.jpg',caption:'Processing plant overview',location:'Seller-declared location A'},{dataUrl:'/images/connection/rice.jpg',caption:'Packaging area',location:'Seller-declared location B'}],videoAssetId:sessionStorage.qaNoMedia?null:'public-video-asset'}});
    window.qaBlob=null;window.qaFilename='';
    URL.createObjectURL=blob=>{window.qaBlob=blob;return 'blob:qa-export'};URL.revokeObjectURL=()=>{};
    const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download){window.qaFilename=this.download;return}return click.call(this)};
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.qaClipboard=text}}});
    window.fetch=async(input,init={})=>{
      const path=new URL(typeof input==='string'?input:input.url,location.origin).pathname;
      if(!path.startsWith('/api/'))return original(input,init);
      if(path.endsWith('/csrf'))return json({token:'qa'});
      if(path.endsWith('/refresh'))return json({},401);
      if(path.endsWith('/trust-report')){window.qaReportFetches=(window.qaReportFetches||0)+1;if(sessionStorage.qaExportFailure)return json({},404);return json(report());}
      if(path.startsWith('/api/v1/suppliers/'))return json(profile());
      return json({});
    }
  })()`});

  const path='/suppliers/10000000-0000-0000-0000-000000000001#verification';
  await navigate(path);await waitFor('document.querySelector(".assessment-open-report")');
  await evaluate('localStorage.setItem("vygo.locale","vi");sessionStorage.clear()');await reload();await waitFor('document.querySelector(".assessment-open-report")');
  assert.equal(await evaluate('location.hash'),'#verification');
  assert.equal(await evaluate('document.querySelectorAll(".sd-trust-tag").length'),1);
  assert.equal(await evaluate('document.querySelectorAll("#verification > .trust-report .facility-review").length'),0);
  assert.equal(await evaluate('document.querySelectorAll("#verification > .trust-report .trust-report-actions").length'),0);
  assert.equal(await evaluate('document.querySelectorAll("#verification > .trust-report .trust-check[open]").length'),0);
  await click('#verification > .trust-report .trust-check > summary');
  assert.equal(await evaluate('document.querySelectorAll("#verification > .trust-report .trust-check[open]").length'),1);
  await click('#verification > .trust-report .trust-check > summary');
  for(const width of [1440,768,390,320])await screenshot(width,`supplier-assessment-summary-${width}`);
  await click('.assessment-open-report');
  await waitFor('document.querySelector(".assessment-report-dialog[open] .trust-report")');
  assert.equal(await evaluate('document.querySelectorAll(".assessment-report-dialog .trust-check").length'),2);
  assert.equal(await evaluate('document.querySelectorAll(".assessment-report-dialog .facility-record").length'),1);
  assert.equal(await evaluate('location.hash'),'#verification');
  assert.ok(await evaluate('window.qaReportFetches >= 1'));
  assert.equal(await evaluate('document.querySelectorAll(".assessment-report-dialog .trust-report-actions button").length'),2);
  assert.equal(await evaluate('document.querySelector(".assessment-report-dialog").textContent.includes("Sao chép liên kết")'),false);
  const beforeExport = await evaluate('window.qaReportFetches');
  await click('.assessment-report-dialog .trust-report-actions button:first-child');
  const exportedVi = await exportedDocument();
  assert.ok(exportedVi.xml.includes('TÓM TẮT XÁC MINH CÔNG KHAI'));
  assert.ok(exportedVi.xml.includes('Danh tính pháp lý doanh nghiệp'));
  assert.ok(exportedVi.xml.includes('ISO-123'));
  assert.ok(exportedVi.xml.includes('Coffee packing at processing plant A only.'));
  assert.ok(exportedVi.xml.includes('Giới hạn xác minh &amp; quyền riêng tư'));
  assert.ok(await evaluate(`window.qaReportFetches > ${beforeExport}`));
  await writeFile(`${root}/.local/supplier-trust-summary-vi.docx`, exportedVi.bytes);
  await evaluate('window.qaBlob=null;window.qaFilename="";sessionStorage.qaExportFailure="1"');
  await click('.assessment-report-dialog .trust-report-actions button:first-child');
  await waitFor('document.querySelector(".assessment-report-dialog").textContent.includes("Chưa tải được bản tóm tắt")');
  assert.equal(await evaluate('window.qaBlob'),null);
  await evaluate('sessionStorage.removeItem("qaExportFailure")');
  await click('.assessment-report-dialog .trust-report-actions button:nth-child(2)');
  assert.equal(await evaluate('document.activeElement.id'),'assessment-report-heading-facilities');
  await click('.assessment-report-dialog .facility-source-link');
  assert.equal(await evaluate('document.activeElement.id'),'assessment-report-heading-check-1');
  await click('.assessment-report-dialog .facility-media > summary');
  await waitFor('document.querySelectorAll(".assessment-report-dialog .facility-media-gallery > button").length===2');
  assert.equal(await evaluate('document.querySelectorAll(".assessment-report-dialog .facility-media-videos video").length'),1);
  assert.equal(await evaluate('document.querySelectorAll(".assessment-report-dialog iframe").length'),0);
  for(const width of [1440,390,320]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
    await evaluate('document.querySelector(".assessment-report-dialog").scrollTo(0,0)');
    await screenshot(width,`supplier-assessment-report-${width}`);
    const screen = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(`${root}/.local/supplier-assessment-report-${width}.png`, Buffer.from(screen.data, 'base64'));
  }
  for(const width of [1440,390]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
    await evaluate('document.querySelector(".assessment-report-dialog .facility-review").scrollIntoView({block:"start"})');
    const screen=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`${root}/.local/supplier-assessment-facilities-${width}.png`,Buffer.from(screen.data,'base64'));
  }
  await click('.assessment-report-dialog .facility-media-gallery > button:first-child');
  await waitFor('document.querySelector(".facility-photo-dialog[open]")');
  await waitFor('document.querySelector(".facility-photo-dialog > img").naturalWidth > 0');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight'});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight'});
  assert.ok(await evaluate('document.querySelector(".facility-photo-dialog header span").textContent.includes("2 / 2")'));
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitFor('!document.querySelector(".facility-photo-dialog")');
  assert.equal(await evaluate('!!document.querySelector(".assessment-report-dialog[open]")'),true);
  await click('.assessment-dialog-close');await waitFor('!document.querySelector(".assessment-report-dialog")');
  assert.equal(await evaluate('document.body.style.overflow'),'');
  await evaluate('sessionStorage.qaExportFailure="1"');
  await click('.assessment-badge-button');await waitFor('document.querySelector(".assessment-dialog-state[role=alert]")');
  assert.equal(await evaluate('document.querySelectorAll(".assessment-report-dialog .trust-report").length'),0);
  await evaluate('sessionStorage.removeItem("qaExportFailure")');await click('.assessment-dialog-state button');await waitFor('document.querySelector(".assessment-report-dialog .trust-report")');
  await click('.assessment-dialog-close');
  await evaluate('sessionStorage.qaExpired="1"');await click('.assessment-open-report');await waitFor('document.querySelector(".assessment-report-dialog .trust-report")');
  assert.equal(await evaluate('document.querySelectorAll(".assessment-report-dialog .facility-record").length'),0);
  assert.ok(await evaluate('document.querySelector(".assessment-summary .supplier-trust").textContent.includes("L0")'));
  await evaluate('window.qaBlob=null;window.qaFilename=""');
  await click('.assessment-report-dialog .trust-report-actions button:first-child');
  const exportedL0 = await exportedDocument();
  assert.ok(exportedL0.xml.includes('Chưa có kết quả đối chiếu chi tiết được công bố.'));
  assert.ok(!exportedL0.xml.includes('ISO-123'));
  await click('.assessment-dialog-close');
  await evaluate('sessionStorage.clear();localStorage.setItem("vygo.locale","en")');await reload();await waitFor('document.querySelector(".assessment-open-report")?.textContent.includes("View assessment")');
  await click('.assessment-open-report');await waitFor('document.querySelector(".assessment-report-dialog .trust-report")');
  assert.ok(await evaluate('document.querySelector(".assessment-dialog-heading").textContent.includes("SUPPLIER ASSESSMENT REPORT")'));
  await click('.assessment-report-dialog .trust-report-actions button:first-child');
  const exportedEn = await exportedDocument();
  assert.ok(exportedEn.xml.includes('PUBLIC VERIFICATION SUMMARY'));
  assert.ok(exportedEn.xml.includes('Verification limitations &amp; privacy'));
  await writeFile(`${root}/.local/supplier-trust-summary-en.docx`, exportedEn.bytes);
  await click('.assessment-report-dialog .facility-media > summary');await waitFor('document.querySelector(".facility-media-notice")');
  assert.ok(await evaluate('document.querySelector(".assessment-report-dialog .facility-media").textContent.includes("Self-declared")'));
  await click('.assessment-dialog-close');await evaluate('sessionStorage.qaNoMedia="1"');await reload();await waitFor('document.querySelector(".assessment-open-report")');
  await click('.assessment-open-report');await waitFor('document.querySelector(".assessment-report-dialog .trust-report")');await click('.assessment-report-dialog .facility-media > summary');
  assert.equal(await evaluate('document.querySelectorAll(".assessment-report-dialog .facility-media-gallery img").length'),0);
  assert.equal(exceptions.length,0,JSON.stringify(exceptions));
  console.log('PASS assessment UX: Word DOCX export (A4 tables, VI/EN text, latest report, L0, export failure, privacy), no copy button, modal keyboard/focus, facility-to-certificate links, declared media/photo viewer, nested Escape, errors/retry, missing media, 1440/768/390/320px, no uncaught JS exceptions');
  await send('Browser.close').catch(()=>{});
} finally { socket?.close(); if(browser.exitCode===null)browser.kill() }
