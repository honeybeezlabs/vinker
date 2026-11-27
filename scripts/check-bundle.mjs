// Scans the built bundle (dist/) for secrets that must never ship to a browser.
// Allowed: the anon / publishable key (JWT with role "anon", or sb_publishable_…).
// Refused: a JWT with any other role (service_role, supabase_admin…), sb_secret_ keys,
// private keys, database connection strings, the local stack's default JWT secret, and the
// value of any secret-looking variable found in the environment or in .env files.
// Usage: node scripts/check-bundle.mjs [dir]   (exit 1 on any finding; values are never printed in full)
import { readdir, readFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const root = process.cwd()
const dir = resolve(root, process.argv[2] ?? 'dist')
const TEXT = /\.(js|mjs|cjs|css|html|json|webmanifest|txt|map|svg|xml)$/i

// The well-known default JWT secret of `supabase start`. Harmless locally, fatal in a bundle.
const LOCAL_JWT_SECRET = 'super-secret-jwt-token-with-at-least-32-characters-long'
const SECRET_NAME = /(SERVICE_ROLE|SECRET|PRIVATE|PASSWORD|DB_URL|DATABASE_URL|ACCESS_TOKEN|JWT)/i

const redact = (v) => (v.length <= 10 ? '***' : `${v.slice(0, 6)}…(${v.length} chars)`)

async function walk(d) {
  const out = []
  for (const name of await readdir(d)) {
    const p = join(d, name)
    const s = await stat(p)
    if (s.isDirectory()) out.push(...(await walk(p)))
    else out.push(p)
  }
  return out
}

function decodeJwtPayload(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(Buffer.from(part, 'base64').toString('utf8'))
  } catch {
    return null
  }
}

// Secret values we know about: environment variables and .env files with a secret-looking name.
async function knownSecrets() {
  const values = new Map()
  const add = (name, value, from) => {
    const v = String(value ?? '').trim().replace(/^['"]|['"]$/g, '')
    if (name.startsWith('VITE_')) return // VITE_* is meant for the browser by definition
    if (SECRET_NAME.test(name) && v.length >= 16) values.set(v, `${name} (${from})`)
  }
  for (const [k, v] of Object.entries(process.env)) add(k, v, 'environment')
  for (const f of ['.env', '.env.local', '.env.production', '.env.production.local', 'supabase/.env', 'supabase/functions/.env']) {
    const p = join(root, f)
    if (!existsSync(p)) continue
    for (const line of (await readFile(p, 'utf8')).split('\n')) {
      const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
      if (m) add(m[1], m[2], f)
    }
  }
  return values
}

async function main() {
  if (!existsSync(dir)) {
    console.error(`check-bundle: ${relative(root, dir) || dir} does not exist. Run the build first.`)
    process.exit(2)
  }
  const files = (await walk(dir)).filter((f) => TEXT.test(f))
  const secrets = await knownSecrets()
  const findings = []
  const allowed = new Set()

  for (const f of files) {
    const rel = relative(root, f)
    const body = await readFile(f, 'utf8')

    for (const m of body.matchAll(/eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g)) {
      const payload = decodeJwtPayload(m[0])
      const role = payload?.role ?? '(no role)'
      if (role === 'anon') allowed.add(`anon JWT${payload.ref ? ` for project ${payload.ref}` : ''} in ${rel}`)
      else findings.push(`${rel}: JWT with role "${role}" (${redact(m[0])}). Only the anon key may ship.`)
    }
    for (const m of body.matchAll(/sb_secret_[A-Za-z0-9_-]{8,}/g)) findings.push(`${rel}: Supabase secret key ${redact(m[0])}`)
    for (const m of body.matchAll(/sb_publishable_[A-Za-z0-9_-]{8,}/g)) allowed.add(`publishable key ${redact(m[0])} in ${rel}`)
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(body)) findings.push(`${rel}: a PEM private key`)
    for (const m of body.matchAll(/postgres(?:ql)?:\/\/[^\s'"`]+:[^\s'"`@]+@[^\s'"`]+/g)) findings.push(`${rel}: a database connection string ${redact(m[0])}`)
    if (body.includes(LOCAL_JWT_SECRET)) findings.push(`${rel}: the local Supabase JWT secret`)
    for (const [value, name] of secrets) if (body.includes(value)) findings.push(`${rel}: the value of ${name}`)
  }

  console.log(`check-bundle: scanned ${files.length} files in ${relative(root, dir) || dir}`)
  for (const a of allowed) console.log(`  ok    ${a}`)
  if (!allowed.size) console.log('  note  no Supabase key found in the bundle (was VITE_SUPABASE_ANON_KEY set at build time?)')
  if (findings.length) {
    for (const f of findings) console.error(`  FAIL  ${f}`)
    console.error(`check-bundle: ${findings.length} secret(s) in the bundle. Do not deploy.`)
    process.exit(1)
  }
  console.log('check-bundle: PASS (no service-role key, JWT secret, sb_secret_ key, private key or connection string)')
  const headers = join(dir, '_headers')
  if (existsSync(headers) && (await readFile(headers, 'utf8')).includes('__SUPABASE_')) {
    console.log('  note  _headers still has the __SUPABASE_ORIGIN__ placeholder: deploy the output of `npm run build:deploy`, not `npm run build`.')
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(2)
})
