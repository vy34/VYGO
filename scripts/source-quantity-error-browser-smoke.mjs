import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const root = new URL('../', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')
await mkdir(new URL('../.local/', import.meta.url), { recursive: true })
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19479', `--user-data-dir=${root}/.local/chrome-source-quantity-error`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let target
  for (let i = 0; i < 70; i++) {
    try { target = (await fetch('http://127.0.0.1:19479/json').then(r => r.json())).find(p => p.type === 'page'); if (target) break } catch {}
    await new Promise(r => setTimeout(r, 100))
  }
  assert.ok(target, 'Chrome started')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise(r => socket.addEventListener('open', r, { once: true }))
  let sequence = 0
  const pending = new Map(), errors = []
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params)
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id); clearTimeout(entry.timer)
    message.error ? entry.reject(Error(JSON.stringify(message.error))) : entry.resolve(message.result)
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => reject(Error(method)), 15000)
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }))
  })
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  async function wait(expression) {
    for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await new Promise(r => setTimeout(r, 100)) }
    throw Error(`Failed ${expression}: ${await evaluate('document.body.innerText.slice(-1000)')}`)
  }
  function mockApi() {
    localStorage.setItem('vygo.locale', 'en')
    const original = window.fetch.bind(window)
    const line = { id: 'line', name: 'Rice', unit: 'kg', quantity: 10, unitPrice: 100, net: 1000, discount: 0 }
    const source = { id: 'source', kind: 'Quotation', rfqId: 'rfq', state: 'Accepted', version: '1', number: 'QUO-QA', organizationId: 'seller', buyerId: 'buyer', buyerName: 'Buyer', sellerName: 'Seller', isBuyer: false, total: 1000, paid: 0, paidAmount: 0, fee: 0, lines: [line], approvals: [], events: [], files: [], holds: [], sources: [], allowedActions: [] }
    window.fetch = async (input, options = {}) => {
      const path = new URL(typeof input === 'string' ? input : input.url, location.origin).pathname
      if (!path.startsWith('/api/')) return original(input, options)
      if (path.endsWith('/auth/csrf')) return Response.json({ token: 'mock' })
      if (path.endsWith('/auth/refresh')) return Response.json({ accessToken: 'mock', user: { id: 'seller', displayName: 'Seller', roles: ['Seller'] } })
      if (path === '/api/v1/onboarding') return Response.json([{ role: 'Seller', completed: true, version: '1', draft: { completed: true } }])
      if (path === '/api/v1/sales/team' || path.endsWith('/notices')) return Response.json([])
      if (path === '/api/v1/sales/documents/source') return Response.json(source)
      if (path.endsWith('/source-lines')) return Response.json([{ lineId: 'line', available: 0 }])
      if (path === '/api/v1/sales/documents') {
        window.quantityListQuery = new URL(typeof input === 'string' ? input : input.url, location.origin).search
        return Response.json({ items: [], page: 1, totalPages: 0, totalCount: 0 })
      }
      return Response.json({})
    }
  }
  await send('Page.enable'); await send('Runtime.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${mockApi.toString()})()` })
  const origin = process.env.VYGO_UI_ORIGIN || 'http://127.0.0.1:5174'
  for (const kind of ['Contract', 'Order']) {
    for (const dismiss of ['button', 'escape']) {
      await send('Page.navigate', { url: `${origin}/seller/sales?source=source&kind=${kind}` })
      await wait("!!document.querySelector('.vygo-notice-dialog[open]')")
      assert.ok(await evaluate("document.querySelector('.vygo-notice-body').textContent.includes('SOURCE_QUANTITY_EXCEEDED')"), 'Quantity error is visible')
      assert.equal(await evaluate("document.querySelectorAll('dialog[open]').length"), 2, 'Notice overlays failed document form')
      if (dismiss === 'button') await evaluate("document.querySelector('.vygo-notice-dialog footer button').click()")
      else {
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
      }
      await wait("location.pathname === '/seller/sales' && !location.search && !document.querySelector('dialog[open]') && !!document.querySelector('.marketplace-sales-list')")
      if (kind === 'Contract') {
        await wait("new URLSearchParams(window.quantityListQuery).get('kind') === 'Contract'")
        assert.equal(await evaluate("new URLSearchParams(window.quantityListQuery).has('validUntilFrom')"), false, 'Contract register has no implicit expiry date filter')
        assert.equal(await evaluate("document.querySelector('.list-clear-filters').disabled"), true, 'No hidden filters remain')
      }
      assert.equal(errors.length, 0, JSON.stringify(errors))
    }
  }
  console.log('PASS: exhausted source quantity closes Contract/Order form on acknowledgement or Escape, returning to the register. Mock APIs only.')
} finally { socket?.close(); chrome.kill() }
