// Load test with the seeded marketplace accounts (see --seed-marketplace).
//
//   node scripts/marketplace-load-test.mjs --base http://127.0.0.1:5278 --password <seed password> \
//     [--users 41] [--concurrency 40] [--duration 60]
//
// Every virtual user signs in with one seeded seller/buyer account, then repeatedly
// browses the public catalogue and its own workspace until the duration ends.
// /auth/* is rate-limited per IP by design, so it is only used to sign in.
// Sign-ins are paced to respect the per-IP "auth" rate limit. Only GET requests are
// sent after sign-in: nothing is created or changed in the database.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, index, all) => {
    if (value.startsWith('--')) pairs.push([value.slice(2), all[index + 1]])
    return pairs
  }, []),
)
const base = (args.base ?? 'http://127.0.0.1:5278').replace(/\/$/, '') + '/api/v1'
const password = args.password ?? process.env.MARKETPLACE_SEED_PASSWORD
const duration = Number(args.duration ?? 60) * 1000
if (!password) {
  console.error('Pass --password or set MARKETPLACE_SEED_PASSWORD.')
  process.exit(1)
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const seed = JSON.parse(
  readFileSync(path.join(root, 'VYGO_BE/VYGO_BE/Data/marketplace-seed/marketplace-seed.json'), 'utf8'),
)
const accounts = [
  ...seed.sellers.map((s) => ({ email: `seller-${s.taxId}@seed.vygo.invalid`, role: 'seller' })),
  ...seed.buyers.map((b) => ({ email: `buyer-${b.taxId}@seed.vygo.invalid`, role: 'buyer' })),
].slice(0, Number(args.users ?? Infinity))
const concurrency = Math.min(Number(args.concurrency ?? accounts.length), accounts.length)

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const stats = new Map()
function record(name, ms, ok) {
  const entry = stats.get(name) ?? { times: [], errors: 0 }
  entry.times.push(ms)
  if (!ok) entry.errors++
  stats.set(name, entry)
}

async function timed(name, url, init = {}) {
  const started = performance.now()
  try {
    const response = await fetch(url, init)
    const body = await response.arrayBuffer()
    record(name, performance.now() - started, response.ok)
    return { response, body }
  } catch {
    record(name, performance.now() - started, false)
    return { response: null, body: null }
  }
}

async function signIn(account) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const csrf = await fetch(`${base}/auth/csrf`)
    const cookie = (csrf.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ')
    const { token } = await csrf.json()
    const started = performance.now()
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token, Cookie: cookie },
      body: JSON.stringify({ email: account.email, password }),
    })
    if (response.status === 429) {
      await sleep(Number(response.headers.get('retry-after') ?? 60) * 1000)
      continue
    }
    record('POST /auth/login', performance.now() - started, response.ok)
    if (!response.ok) throw new Error(`${account.email}: sign-in failed (${response.status})`)
    return (await response.json()).accessToken
  }
  throw new Error(`${account.email}: sign-in kept hitting the rate limit`)
}

async function virtualUser(account, token, deadline) {
  const auth = { headers: { Authorization: `Bearer ${token}` } }
  const queries = ['cà phê', 'gạo', 'sữa', 'trà', 'bánh', 'cá tra', 'tiêu', '']
  while (performance.now() < deadline) {
    const q = queries[Math.floor(Math.random() * queries.length)]
    const { body } = await timed('GET /products', `${base}/products?q=${encodeURIComponent(q)}`)
    await timed('GET /suppliers', `${base}/suppliers?q=${encodeURIComponent(q)}`)
    const items = body ? JSON.parse(Buffer.from(body).toString('utf8')).items ?? [] : []
    const product = items[Math.floor(Math.random() * items.length)]
    if (product) {
      await timed('GET /products/{id}', `${base}/products/${product.id}`)
      if (product.hasImage) await timed('GET /products/{id}/image', `${base}/products/${product.id}/image`)
    }
    await timed('GET /onboarding', `${base}/onboarding`, auth)
    await timed(`GET /workspaces/${account.role}`, `${base}/workspaces/${account.role}`, auth)
    await timed('GET /conversations', `${base}/conversations`, auth)
  }
}

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]

console.log(`Signing in ${concurrency} seeded accounts against ${base} …`)
const sessions = []
for (const account of accounts.slice(0, concurrency)) sessions.push([account, await signIn(account)])
console.log(`Running ${concurrency} virtual users for ${duration / 1000}s …`)
const started = performance.now()
const deadline = started + duration
await Promise.all(sessions.map(([account, token]) => virtualUser(account, token, deadline)))
const elapsed = (performance.now() - started) / 1000

let total = 0
const rows = [...stats.entries()].map(([name, { times, errors }]) => {
  const sorted = [...times].sort((a, b) => a - b)
  total += times.length
  return {
    endpoint: name,
    requests: times.length,
    errors,
    'p50 ms': Math.round(percentile(sorted, 50)),
    'p95 ms': Math.round(percentile(sorted, 95)),
    'max ms': Math.round(sorted.at(-1)),
  }
})
console.table(rows)
console.log(`${total} requests in ${elapsed.toFixed(1)}s ≈ ${(total / elapsed).toFixed(1)} req/s`)
