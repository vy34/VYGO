import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from '../VYGO_FE/node_modules/typescript/lib/typescript.js'

const source = await readFile(new URL('../VYGO_FE/src/shared/api/client.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source.replaceAll('import.meta.env', '({})'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } })
const client = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
const csrfRequests = []
const posts = []
let generation = 1
globalThis.fetch = async (path, options = {}) => {
  const authorization = options.headers?.Authorization ?? null
  const csrf = `csrf:${authorization ?? 'anonymous'}:${generation}`
  if (path.endsWith('/auth/csrf')) {
    csrfRequests.push(authorization)
    return Response.json({ token: csrf })
  }
  if (options.method === 'POST') {
    posts.push(authorization)
    if (options.headers['X-CSRF-TOKEN'] !== csrf) return Response.json({ errorCode: 'CSRF_INVALID' }, { status: 400 })
  }
  return Response.json({ ok: true })
}

client.setAccessToken('admin-token')
assert.deepEqual(await client.request('/api/v1/admin/businesses/test/moderation', { method: 'POST', body: { action: 'Suspend' } }), { ok: true })
assert.deepEqual(csrfRequests, ['Bearer admin-token'], 'CSRF token must be issued for the authenticated administrator')
await client.request('/api/v1/admin/businesses/test/moderation', { method: 'POST', body: { action: 'Restore' } })
assert.equal(csrfRequests.length, 1, 'Same authentication context can reuse a token')
await client.request('/api/v1/auth/login', { method: 'POST', auth: false, body: {} })
assert.equal(csrfRequests.at(-1), null, 'Anonymous requests must use an anonymous CSRF token')
await client.request('/api/v1/admin/businesses/test/moderation', { method: 'POST', body: {} })
assert.equal(csrfRequests.at(-1), 'Bearer admin-token', 'Switching back to authenticated requests must replace the anonymous token')
generation++
await client.request('/api/v1/admin/businesses/test/moderation', { method: 'POST', body: {} })
assert.equal(csrfRequests.at(-1), 'Bearer admin-token', 'CSRF retry must retain the authenticated context')
client.setAccessToken('second-admin-token')
await client.request('/api/v1/admin/businesses/test/moderation', { method: 'POST', body: {} })
assert.equal(csrfRequests.at(-1), 'Bearer second-admin-token', 'Changing access tokens must not reuse another identity’s CSRF token')
client.setAccessToken(null)
await client.request('/api/v1/auth/login', { method: 'POST', auth: false, body: {} })
assert.equal(csrfRequests.at(-1), null)
assert.ok(posts.includes('Bearer admin-token'))
console.log('PASS: authenticated CSRF, cache reuse, anonymous/authenticated transitions, retry and identity change.')
