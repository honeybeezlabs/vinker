#!/usr/bin/env node
// Creates a ready-to-use Winker account (instructor or student) on a Supabase project, so it can be
// handed to a pilot user. Every step goes through the app's own rules: the account signs in and
// runs the same functions the app runs (setup_instructor, join_school, accept_invitation); only the
// bits an instructor would do by hand (adding the student, writing the invite) use the server key.
//
//   npm run user:create -- --env <file> --role instructor --email a@b.co --name "דנה לוי" [--phone 0521234567]
//        [--price 180] [--minutes 40] [--locale he|ar|ru] [--business-id 123456782] [--school-owner owner@x.co --as employee|partner]
//   npm run user:create -- --env <file> --role student --email s@b.co --name "נועה כהן" --instructor a@b.co
//        [--phone …] [--class B] [--locale …]
//   (--app <url> only changes the sign-in address printed at the end.)
//
// Password: typed twice (hidden), or --generate to print a strong one ONCE on this terminal. Never
// stored, never logged. The account is confirmed (no email needed). The person accepts the terms
// themselves on first sign-in.
// Keys come from --env <file> (KEY=VALUE lines) or the environment: the project URL
// (SUPABASE_URL / VITE_SUPABASE_URL / supabase_project_id), the browser key (VITE_SUPABASE_ANON_KEY /
// supabase_api_key) and the server key (SUPABASE_SECRET_KEY / supabase_secret_key). The server key
// stays on this machine: it is only sent to the project itself.
import { readFileSync, existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { randomInt } from 'node:crypto'
import { homedir } from 'node:os'

const USAGE = `Usage:
  npm run user:create -- --env <file> --role instructor --email <e> --name "<full name>" [--phone <p>] [--price 180] [--minutes 40] [--business-id <ח.פ / עוסק>]
                         [--locale he|ar|ru] [--school-owner <owner email> --as employee|partner] [--generate]
  npm run user:create -- --env <file> --role student --email <e> --name "<full name>" --instructor <instructor email>
                         [--phone <p>] [--class B] [--locale he|ar|ru] [--generate]`

// ---- arguments and keys ------------------------------------------------------------------------
export function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) throw new Error(`Unexpected argument: ${a}`)
    const k = a.slice(2)
    if (k === 'generate' || k === 'help') { out[k] = true; continue }
    const v = argv[i + 1]
    if (v === undefined || v.startsWith('--')) throw new Error(`--${k} needs a value`)
    out[k] = v; i++
  }
  return out
}

export function parseEnvFile(text) {
  const env = {}
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
  }
  return env
}

export function resolveKeys(env) {
  const pick = (...names) => names.map((n) => env[n]).find((v) => v && String(v).trim())
  const ref = pick('supabase_project_id', 'SUPABASE_PROJECT_ID')
  const url = (pick('SUPABASE_URL', 'VITE_SUPABASE_URL') ?? (ref ? `https://${ref}.supabase.co` : '')).replace(/\/+$/, '')
  return { url, anon: pick('SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY', 'supabase_api_key'), secret: pick('SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'supabase_secret_key') }
}

// Israeli mobile to E.164, the form the app stores (+9725XXXXXXXX). Anything else is refused.
export function normalizePhone(raw) {
  if (!raw) return null
  const d = String(raw).replace(/[^\d+]/g, '').replace(/^\+972/, '0').replace(/^972/, '0')
  if (!/^05\d{8}$/.test(d)) throw new Error(`Phone must be an Israeli mobile like 0521234567 (got ${raw})`)
  return `+972${d.slice(1)}`
}

// The Israeli check digit (תעודת זהות, עוסק מורשה, ח.פ); 5 to 9 digits, stored padded to nine.
export function normalizeBusinessId(raw) {
  if (raw === undefined || raw === null || raw === '') return null
  const d = String(raw).replace(/\D/g, '')
  if (d.length < 5 || d.length > 9) throw new Error(`Business ID must be 5 to 9 digits (got ${raw})`)
  const p = d.padStart(9, '0')
  let sum = 0
  for (let i = 0; i < 9; i++) { const v = Number(p[i]) * ((i % 2) + 1); sum += v > 9 ? v - 9 : v }
  if (sum % 10 !== 0) throw new Error(`Business ID ${raw} fails the check digit: check the number`)
  return p
}

// 20 characters from an alphabet without look-alikes (0/O, 1/l/I), at least one of each kind.
export function generatePassword(len = 20) {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '!@#$%*-_=+']
  const all = sets.join('')
  const chars = sets.map((s) => s[randomInt(s.length)])
  while (chars.length < len) chars.push(all[randomInt(all.length)])
  for (let i = chars.length - 1; i > 0; i--) { const j = randomInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]] }
  return chars.join('')
}

// ---- HTTP --------------------------------------------------------------------------------------
async function call(url, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const msg = (data && (data.msg || data.message || data.error_description || data.error)) || text || res.statusText
    throw new Error(`${method} ${new URL(url).pathname} → ${res.status}: ${msg}`)
  }
  return data
}

function client(keys) {
  const server = { apikey: keys.secret, Authorization: `Bearer ${keys.secret}` }
  const admin = { apikey: keys.secret, Authorization: `Bearer ${keys.secret}` }
  return {
    async findUserByEmail(email) {
      const want = email.toLowerCase()
      for (let page = 1; page < 50; page++) {
        const r = await call(`${keys.url}/auth/v1/admin/users?page=${page}&per_page=200`, { headers: admin })
        const hit = r.users.find((u) => (u.email ?? '').toLowerCase() === want)
        if (hit) return hit
        if (r.users.length < 200) return null
      }
      return null
    },
    createUser: (email, password, meta) => call(`${keys.url}/auth/v1/admin/users`, {
      method: 'POST', headers: admin, body: { email, password, email_confirm: true, user_metadata: meta },
    }),
    deleteUser: (id) => call(`${keys.url}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: admin }),
    // A one-time sign-in link minted with the server key and redeemed at once: no password crosses
    // the wire again, and it works when the project demands a CAPTCHA for password sign-ins.
    async signIn(email) {
      const link = await call(`${keys.url}/auth/v1/admin/generate_link`, { method: 'POST', headers: admin, body: { type: 'magiclink', email } })
      const tokenHash = link.hashed_token ?? link.properties?.hashed_token
      if (!tokenHash) throw new Error('Could not mint a sign-in link for the new account')
      const r = await call(`${keys.url}/auth/v1/verify`, { method: 'POST', headers: { apikey: keys.anon }, body: { type: 'magiclink', token_hash: tokenHash } })
      return r.access_token
    },
    insertAs: (token, table, row) => call(`${keys.url}/rest/v1/${table}`, { method: 'POST', headers: { apikey: keys.anon, Authorization: `Bearer ${token}` }, body: row }),
    rpc: (token, fn, args) => call(`${keys.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: keys.anon, Authorization: `Bearer ${token}` }, body: args }),
    select: (path) => call(`${keys.url}/rest/v1/${path}`, { headers: server }),
    insert: async (table, row) => (await call(`${keys.url}/rest/v1/${table}`, { method: 'POST', headers: { ...server, Prefer: 'return=representation' }, body: row }))[0],
  }
}

// ---- password prompt -----------------------------------------------------------------------------
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (s) => { if (s.startsWith(question)) process.stdout.write(question) }
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer) })
  })
}

async function choosePassword(generate) {
  if (generate) return { password: generatePassword(), generated: true }
  if (!process.stdin.isTTY) throw new Error('No terminal to type a password in: run it in a terminal, or pass --generate')
  const a = await askHidden('Password for the new account (8+ characters): ')
  const b = await askHidden('Again, to confirm: ')
  if (a !== b) throw new Error('The two passwords do not match')
  if (a.length < 8) throw new Error('Too short: at least 8 characters')
  return { password: a, generated: false }
}

// ---- the work ------------------------------------------------------------------------------------
// Sunday to Thursday 08:00 to 20:00, Friday 08:00 to 13:00: the instructor changes it in settings.
const DEFAULT_DAYS = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '08:00', end: '20:00' })).concat({ weekday: 5, start: '08:00', end: '13:00' })

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) { console.log(USAGE); return }
  let env = { ...process.env }
  const envPath = args.env ? args.env.replace(/^~(?=\/)/, homedir()) : null
  if (envPath) {
    if (!existsSync(envPath)) throw new Error(`No such env file: ${envPath}`)
    env = { ...env, ...parseEnvFile(readFileSync(envPath, 'utf8')) }
  }
  if (existsSync('.env.production.local')) env = { ...parseEnvFile(readFileSync('.env.production.local', 'utf8')), ...env }
  const keys = resolveKeys(env)
  if (!keys.url || !keys.anon || !keys.secret) throw new Error('Missing keys: need the project URL, the browser key and the server key (see --env)')
  if (!/^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(keys.url)) throw new Error('The project URL must be https (http only for a local stack)')

  const role = args.role
  const email = (args.email ?? '').trim().toLowerCase()
  const name = (args.name ?? '').trim()
  const locale = args.locale ?? 'he'
  if (!['instructor', 'student'].includes(role)) throw new Error(`--role must be instructor or student\n${USAGE}`)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('--email is missing or not an email')
  if (name.length < 2) throw new Error('--name is required (the full name)')
  if (!['he', 'ar', 'ru'].includes(locale)) throw new Error('--locale must be he, ar or ru')
  const phone = normalizePhone(args.phone)
  const businessId = normalizeBusinessId(args['business-id'])
  if (businessId && role !== 'instructor') throw new Error('--business-id is for instructors')
  if (role === 'student' && !args.instructor) throw new Error('A student needs --instructor <instructor email>')
  if (args['school-owner'] && !['employee', 'partner'].includes(args.as ?? '')) throw new Error('--school-owner needs --as employee or --as partner')

  const api = client(keys)
  if (await api.findUserByEmail(email)) throw new Error(`${email} already has an account`)

  // Everything the new account will attach to is checked before the account exists.
  let instructorId = null
  let school = null
  if (role === 'student') {
    const inst = await api.findUserByEmail(args.instructor)
    const row = inst && (await api.select(`instructors?id=eq.${inst.id}&select=id`))[0]
    if (!row) throw new Error(`${args.instructor} is not an instructor on this project`)
    instructorId = row.id
  }
  if (args['school-owner']) {
    const owner = await api.findUserByEmail(args['school-owner'])
    school = owner && (await api.select(`schools?owner_id=eq.${owner.id}&select=id,name,owner_id`))[0]
    if (!school) throw new Error(`${args['school-owner']} does not own a school (open one in the app: More → School)`)
  }

  const { password, generated } = await choosePassword(args.generate)
  const user = await api.createUser(email, password, { full_name: name, phone: phone ?? '', locale })
  try {
    const token = await api.signIn(email)
    if (role === 'instructor') {
      await api.rpc(token, 'setup_instructor', {
        p_full_name: name, p_phone: phone ?? '', p_lesson_minutes: Number(args.minutes ?? 40), p_days: DEFAULT_DAYS,
        p_lesson_price: Number(args.price ?? 0),
      })
      // As the instructor themselves: the table is theirs alone, and the database checks the digit again.
      if (businessId) await api.insertAs(token, 'instructor_business', { instructor_id: user.id, business_id: businessId })
      if (school) {
        const invite = await api.insert('school_invites', { school_id: school.id, created_by: school.owner_id, role: args.as === 'employee' ? 'employee' : 'instructor' })
        await api.rpc(token, 'join_school', { p_token: invite.token })
      }
    } else {
      const student = await api.insert('students', { instructor_id: instructorId, full_name: name, phone, email, licence_category: args.class ?? 'B' })
      const invite = await api.insert('invitations', { instructor_id: instructorId, student_id: student.id })
      await api.rpc(token, 'accept_invitation', { p_token: invite.token })
    }
  } catch (e) {
    // Half an account helps nobody: remove it so the command can simply be run again.
    await api.deleteUser(user.id).catch(() => undefined)
    throw e
  }

  console.log(`\n✓ ${role === 'instructor' ? 'Instructor' : 'Student'} ready: ${name} <${email}>`)
  if (businessId) console.log('  Business ID saved (visible to them only)')
  if (school) console.log(`  In the school "${school.name}" as ${args.as}`)
  if (role === 'student') console.log(`  Student of ${args.instructor}, licence class ${args.class ?? 'B'}`)
  console.log(`  Sign in at ${(args.app ?? env.APP_URL ?? 'https://vinker.honeybeez.io').replace(/\/+$/, '')}/auth with this email.`)
  if (generated) console.log(`  Password (shown once, not saved anywhere): ${password}`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(`✗ ${e.message}`); process.exit(1) })
}
