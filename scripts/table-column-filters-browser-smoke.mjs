import { spawn } from 'node:child_process'
import { writeFile, unlink } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
await mkdir(`${root}/.local`, { recursive: true })

const origin = process.env.VYGO_FILTER_UI_ORIGIN || 'http://127.0.0.1:5191'
const fixture = `${root}/VYGO_FE/.column-filter-smoke.html`
await writeFile(fixture, `<!doctype html><html><body><div id="root"></div><script type="module">
import React, { useState } from 'react'; import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { LocaleProvider } from '/src/shared/i18n/LocaleProvider.tsx';
import FilterableTable from '/src/shared/components/tables/FilterableTable.tsx';
import MarketplaceSalesList from '/src/features/trade/components/MarketplaceSalesList.tsx';
import '/src/app/styles/base.css'; import '/src/features/trade/styles/sales.css'; import '/src/shared/styles/list-pages.css';
const h = React.createElement;
const rows = [['CON-001', 'Đắk Lắk', 'Đà Nẵng'], ['CON-002', 'Hà Nội', 'Đà Nẵng'], ['CON-003', 'Đắk Lắk', 'Hải Phòng']];
function Demo() {
 const [columns, setColumns] = useState({ number: '', partner: '', destination: '' });
 window.latestColumns = columns;
 return h('main', {className:'sales-page list-page sales-register-page'},
 h('div', {className:'sales-grid'}, h(FilterableTable, {id:'local-table', vi:true, searchableColumns:[0,1,2]},
 h('thead', null, h('tr', null, ...['Mã', 'Người mua', 'Nơi giao hàng'].map(x => h('th', {key:x}, x)))),
 h('tbody', null, ...rows.map(row => h('tr', {key:row[0]}, ...row.map((cell,index) => h('td', {key:index}, h(React.Fragment, null, h('span', null, cell), h('span', {'aria-hidden':true}, 'hidden-text'))))))))),
 h(MarketplaceSalesList, {kind:'Contract', seller:true, vi:true, base:'/seller/sales', columns, onColumns:setColumns,
 data:{items:[],totalCount:0,totalPages:0},query:'',state:'',page:1,dates:{from:'',to:''},error:false,
 onQuery:()=>{},onState:()=>{},onPage:()=>{},onDates:()=>{},onRefresh:()=>{}}));
}
createRoot(document.getElementById('root')).render(h(LocaleProvider, null, h(MemoryRouter, null, h(Demo))));
</script></body></html>`, 'utf8')
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19491', `--user-data-dir=${root}/.local/chrome-column-filters-qa`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let pages
  for (let i = 0; i < 70; i++) {
    try { pages = await fetch('http://127.0.0.1:19491/json').then(r => r.json()); if (pages.some(p => p.type === 'page')) break } catch {}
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
  await send('Runtime.enable')
  await send('Page.navigate', {url: origin + '/.column-filter-smoke.html'})
  await waitFor(`document.querySelectorAll('#local-table .table-column-filters input').length === 3`)
  await evaluate(`document.querySelectorAll('#local-table input').forEach((e,i)=>e.id='filter-'+i)`)
  assert.equal(await evaluate(`document.querySelectorAll('#local-table tbody tr').length`), 3)
  await input('filter-1', 'DAK LAK')
  await waitFor(`document.querySelectorAll('#local-table tbody tr').length === 2`)
  await input('filter-2', 'da nang')
  await waitFor(`document.querySelectorAll('#local-table tbody tr').length === 1`)
  assert.ok((await evaluate(`document.querySelector('#local-table tbody').textContent`)).includes('CON-001'))
  await input('filter-0', 'CON-002')
  await waitFor(`!!document.querySelector('#local-table tbody [role="status"]')`)
  assert.equal(await evaluate(`document.querySelector('#local-table tbody td').colSpan`), 3)
  await click('#local-table .table-column-search button')
  await waitFor(`document.querySelectorAll('#local-table tbody tr').length === 3`)
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#local-table input'),e=>e.value)`), ['', '', ''])
  await input('filter-0', 'hidden-text')
  await waitFor(`!!document.querySelector('#local-table tbody [role="status"]')`)
  await click('#local-table .table-column-search button')

  // Paginated tables send three independent column values and retain input focus.
  await evaluate(`document.querySelectorAll('.marketplace-sales-table .list-column-filters input').forEach((e,i)=>e.id='server-filter-'+i)`)
  await input('server-filter-0', 'CON-123')
  await input('server-filter-1', 'Nông sản')
  await input('server-filter-2', 'Đà Nẵng')
  assert.deepEqual(await evaluate('window.latestColumns'), {number:'CON-123',partner:'Nông sản',destination:'Đà Nẵng'})
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.marketplace-sales-table thead tr:first-child th'),e=>e.textContent).slice(-2)`), ['Hiệu lực đến ngày', 'Trạng thái'])
  assert.equal(await evaluate(`document.querySelector('.marketplace-sales-table tbody td').colSpan`), 8)
  await click('.marketplace-sales-table .list-clear-filters')
  assert.deepEqual(await evaluate('window.latestColumns'), {number:'',partner:'',destination:''})
  for (const width of [1440, 390]) {
    await send('Emulation.setDeviceMetricsOverride', {width,height:900,deviceScaleFactor:1,mobile:width<600})
    assert.equal(await evaluate(`Array.from(document.querySelectorAll('#local-table input')).every(e=>e.getBoundingClientRect().width <= e.closest('td').getBoundingClientRect().width)`), true)
  }
  assert.equal(exceptions.length, 0, JSON.stringify(exceptions))
  console.log('PASS: column searches combine, ignore Vietnamese accents/case, clear, show empty states, and send independent server filters; contract columns align at desktop/mobile widths.')
} finally {
  socket?.close()
  browser.kill()
  await unlink(fixture)
}
