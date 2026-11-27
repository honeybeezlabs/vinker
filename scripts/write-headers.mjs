// Fills the per-deployment Supabase origin into the Content-Security-Policy.
//   __SUPABASE_ORIGIN__     -> https://<ref>.supabase.co   (REST, Auth, Storage, Functions, images)
//   __SUPABASE_WS_ORIGIN__  -> wss://<ref>.supabase.co     (Realtime)
// The origin comes from VITE_SUPABASE_URL, read exactly the way `vite build` reads it
// (environment first, then .env.production.local / .env.production / .env.local / .env).
// Usage:
//   node scripts/write-headers.mjs            fills dist/_headers (Cloudflare Pages, Netlify); run after the build
//   node scripts/write-headers.mjs --vercel   fills vercel.json in place (commit the result once per project)
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { loadEnv } from 'vite'

const root = process.cwd()
const fail = (msg) => {
  console.error(`write-headers: ${msg}`)
  process.exit(1)
}

const raw = process.env.VITE_SUPABASE_URL || loadEnv('production', root, 'VITE_').VITE_SUPABASE_URL
if (!raw) fail('VITE_SUPABASE_URL is not set (environment or .env.production[.local]).')

let url
try {
  url = new URL(raw)
} catch {
  fail(`VITE_SUPABASE_URL is not a URL: ${raw}`)
}
const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
if (url.protocol !== 'https:' && !local) fail(`VITE_SUPABASE_URL must be https:// (got ${url.protocol}//${url.host}).`)
if (local) console.warn(`write-headers: warning: ${url.origin} is a local stack. Fine for a preview, never for a real deployment.`)

const origin = url.origin
const wsOrigin = origin.replace(/^http/, 'ws')
const fill = (text) => text.replaceAll('__SUPABASE_WS_ORIGIN__', wsOrigin).replaceAll('__SUPABASE_ORIGIN__', origin)

const targets = process.argv.includes('--vercel') ? [join(root, 'vercel.json')] : [join(root, 'dist', '_headers')]
for (const file of targets) {
  if (!existsSync(file)) fail(`${file} does not exist. Run the build first.`)
  const before = await readFile(file, 'utf8')
  const after = fill(before)
  if (/__SUPABASE_[A-Z_]*__/.test(after)) fail(`${file} still has a placeholder after filling.`)
  if (before === after && !after.includes(origin)) fail(`${file} has no placeholder and does not mention ${origin}: was it filled for another project?`)
  if (file.endsWith('.json')) JSON.parse(after) // still valid JSON
  await writeFile(file, after)
  console.log(`write-headers: ${file.replace(root + '/', '')} -> connect-src/img-src ${origin} ${wsOrigin}`)
}
