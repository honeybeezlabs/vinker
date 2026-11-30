// Link the signed-in instructor to a licensed driving school from the Ministry of Transport's public
// registry on data.gov.il, and mark it "verified" when their name matches the school's manager.
// POST { code: number } with the user's JWT. The registry is read here, never trusted from the browser.
import { createClient } from 'npm:@supabase/supabase-js@2'

const RESOURCE = '3f06e2f2-e2ad-41ac-9665-37d0625537f2'
const CORS = {
  'Access-Control-Allow-Origin': Deno.env.get('APP_URL') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS })

/** Name words without niqqud, punctuation or order: "שמש אלון" equals "אלון שמש". */
export function nameKey(s: string): string {
  return s.normalize('NFKD').replace(/[֑-ׇ]/g, '').replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/).filter(Boolean).map((w) => w.toLowerCase()).sort().join(' ')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: who } = await admin.auth.getUser(jwt)
  const uid = who?.user?.id
  if (!uid) return json({ error: 'hege:forbidden' }, 401)

  let code = 0
  try { code = Number((await req.json())?.code) } catch { /* below */ }
  if (!Number.isInteger(code) || code <= 0 || code > 999999) return json({ error: 'hege:invalid_school' }, 400)

  const [{ data: instructor }, { data: profile }] = await Promise.all([
    admin.from('instructors').select('id').eq('id', uid).maybeSingle(),
    admin.from('profiles').select('full_name').eq('id', uid).maybeSingle(),
  ])
  if (!instructor) return json({ error: 'hege:forbidden' }, 403)

  const q = new URL('https://data.gov.il/api/3/action/datastore_search')
  q.searchParams.set('resource_id', RESOURCE)
  q.searchParams.set('filters', JSON.stringify({ cod_beit_sefer: code }))
  const res = await fetch(q, { headers: { 'User-Agent': 'Winker/1.0 (+https://vinker.honeybeez.io)' } })
  if (!res.ok) return json({ error: 'hege:registry_unavailable' }, 502)
  const rec = (await res.json())?.result?.records?.[0]
  if (!rec) return json({ error: 'hege:school_not_found' }, 404)

  const classes = [['prati', 'B'], ['ofnoa', 'A'], ['masa', 'C'], ['otobus', 'D'], ['traktor', '1'], ['grar', 'CE']]
    .filter(([k]) => Number(rec[k]) > 0).map(([, c]) => c)
  const manager = String(rec.menahel ?? '').trim()
  const verified = !!manager && !!profile?.full_name && nameKey(manager) === nameKey(profile.full_name)
  const row = {
    instructor_id: uid, school_code: code, school_name: String(rec.shem_beit_sefer ?? '').trim(), manager,
    region: String(rec.ezor ?? '').trim() || null, permit_code: Number(rec.cod_hiter) || null, classes,
    status: verified ? 'verified' : 'linked', checked_at: new Date().toISOString(),
  }
  const { error } = await admin.from('instructor_registry').upsert(row)
  if (error) return json({ error: error.message }, 500)
  return json(row)
})
