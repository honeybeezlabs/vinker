// Writes functions/_supabase.js for the Cloudflare Pages function that fills a business page's link
// preview (functions/[slug].js). The values are the PUBLIC ones the browser bundle already carries:
// the project URL and the publishable (anon) key. The file is generated per deployment and ignored by git.
import { writeFile } from 'node:fs/promises'
import { loadEnv } from 'vite'

const env = { ...loadEnv('production', process.cwd(), 'VITE_'), ...process.env }
const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_ANON_KEY
if (!url || !key) { console.error('write-page-config: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are required'); process.exit(1) }
if (/service_role|sb_secret_/.test(key)) { console.error('write-page-config: refusing a secret key'); process.exit(1) }
await writeFile('functions/_supabase.js', `export const SUPABASE_URL = ${JSON.stringify(url)}\nexport const SUPABASE_KEY = ${JSON.stringify(key)}\n`)
console.log('write-page-config: functions/_supabase.js written (public URL + publishable key)')
