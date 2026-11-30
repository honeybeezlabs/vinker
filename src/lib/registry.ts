// The Ministry of Transport's public registry of licensed driving schools (data.gov.il). Searching
// happens in the browser; linking and verifying happen on the server (verify-school), which reads
// the registry itself.
import { supabase } from './supabase'

const RESOURCE = '3f06e2f2-e2ad-41ac-9665-37d0625537f2'
export interface RegistrySchool { code: number; name: string; manager: string; region: string; classes: string[] }
export interface RegistryLink { school_code: number; school_name: string; manager: string | null; region: string | null; classes: string[]; status: 'linked' | 'verified'; checked_at: string }

const CLASSES: Array<[string, string]> = [['prati', 'B'], ['ofnoa', 'A'], ['masa', 'C'], ['otobus', 'D'], ['traktor', '1'], ['grar', 'CE']]

export async function searchSchools(q: string): Promise<RegistrySchool[]> {
  const term = q.trim()
  if (term.length < 2) return []
  const url = new URL('https://data.gov.il/api/3/action/datastore_search')
  url.searchParams.set('resource_id', RESOURCE)
  url.searchParams.set('q', term)
  url.searchParams.set('limit', '12')
  const res = await fetch(url)
  if (!res.ok) throw new Error('hege:registry_unavailable')
  const records = ((await res.json())?.result?.records ?? []) as Array<Record<string, unknown>>
  return records.map((r) => ({
    code: Number(r.cod_beit_sefer), name: String(r.shem_beit_sefer ?? '').trim(), manager: String(r.menahel ?? '').trim(),
    region: String(r.ezor ?? '').trim(), classes: CLASSES.filter(([k]) => Number(r[k]) > 0).map(([, c]) => c),
  }))
}

export async function myRegistryLink(): Promise<RegistryLink | null> {
  const { data } = await supabase.from('instructor_registry').select('school_code, school_name, manager, region, classes, status, checked_at').maybeSingle()
  return (data as RegistryLink | null) ?? null
}

export async function linkSchool(code: number): Promise<RegistryLink> {
  const { data, error } = await supabase.functions.invoke('verify-school', { body: { code } })
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
    throw new Error(body?.error ?? error.message)
  }
  return data as RegistryLink
}

export async function unlinkSchool(): Promise<void> {
  const { error } = await supabase.from('instructor_registry').delete().not('school_code', 'is', null)
  if (error) throw error
}
