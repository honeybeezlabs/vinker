// Three app languages: Hebrew (source), Arabic, Russian.
//
// Messages live in src/i18n/<locale>/<namespace>.json; a key is "<namespace>.<path>", e.g.
// t('auth.signIn'). Hebrew is the source of truth: a key missing in ar/ru falls back to Hebrew,
// and a key missing everywhere shows the key itself (and warns in dev).
//
// Plurals: a message may be an object keyed by Intl.PluralRules categories
// ({ "one": "שיעור אחד", "two": "שני שיעורים", "other": "{count} שיעורים" }); pass { count }.
// Interpolation: "{name}" is replaced by params.name.
import { computed, ref, watch } from 'vue'

export const LOCALES = ['he', 'ar', 'ru'] as const
export type Locale = (typeof LOCALES)[number]
export const LOCALE_NAMES: Record<Locale, string> = { he: 'עברית', ar: 'العربية', ru: 'Русский' }
export const RTL: Record<Locale, boolean> = { he: true, ar: true, ru: false }

type Tree = { [k: string]: string | Tree }
const files = import.meta.glob<{ default: Tree }>('./*/*.json', { eager: true })
const catalogs: Record<Locale, Tree> = { he: {}, ar: {}, ru: {} }
for (const [path, mod] of Object.entries(files)) {
  const m = path.match(/^\.\/(he|ar|ru)\/([\w-]+)\.json$/)
  if (m) catalogs[m[1] as Locale][m[2]!] = mod.default
}

const STORAGE_KEY = 'hege:locale'
const initial = (): Locale => {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
  return (LOCALES as readonly string[]).includes(saved ?? '') ? (saved as Locale) : 'he'
}
export const locale = ref<Locale>(initial())
export const isRtl = computed(() => RTL[locale.value])

export function setLocale(l: Locale) {
  locale.value = l
}

function apply(l: Locale) {
  if (typeof document === 'undefined') return
  document.documentElement.lang = l
  document.documentElement.dir = RTL[l] ? 'rtl' : 'ltr'
  try { localStorage.setItem(STORAGE_KEY, l) } catch { /* private mode */ }
}
watch(locale, apply, { immediate: true })

function lookup(tree: Tree, key: string): string | Tree | undefined {
  let node: string | Tree | undefined = tree
  for (const part of key.split('.')) {
    if (node == null || typeof node === 'string') return undefined
    node = node[part]
  }
  return node
}

export type Params = Record<string, string | number | null | undefined>
const pluralRules = new Map<Locale, Intl.PluralRules>()

function resolve(l: Locale, key: string, params?: Params): string | undefined {
  const node = lookup(catalogs[l], key)
  if (typeof node === 'string') return node
  if (node && typeof node === 'object' && params && typeof params.count === 'number') {
    let pr = pluralRules.get(l)
    if (!pr) pluralRules.set(l, (pr = new Intl.PluralRules(l)))
    const cat = params.count === 0 && typeof node.zero === 'string' ? 'zero' : pr.select(params.count)
    const msg = node[cat] ?? node.other
    return typeof msg === 'string' ? msg : undefined
  }
  return undefined
}

const warned = new Set<string>()
/** Translate. Reactive: reading it inside a render re-renders when the language changes. */
export function t(key: string, params?: Params): string {
  const l = locale.value
  let msg = resolve(l, key, params) ?? (l !== 'he' ? resolve('he', key, params) : undefined)
  if (msg === undefined) {
    if (import.meta.env.DEV && !warned.has(key)) { warned.add(key); console.warn(`[i18n] missing key: ${key}`) }
    msg = key
  }
  if (!params) return msg
  return msg.replace(/\{(\w+)\}/g, (_, name: string) => (params[name] ?? '').toString())
}

/** Does the key exist (in the current language or Hebrew)? */
export const te = (key: string) => lookup(catalogs[locale.value], key) !== undefined || lookup(catalogs.he, key) !== undefined

/** A label table backed by translations: LABELS[k] reads t(`${prefix}.${k}`) on access. */
export function labels<K extends string>(prefix: string, keys: readonly K[]): Record<K, string> & Record<string, string> {
  return new Proxy({} as Record<string, string>, {
    get: (_, k) => (typeof k === 'string' ? (te(`${prefix}.${k}`) ? t(`${prefix}.${k}`) : undefined) : undefined),
    has: (_, k) => typeof k === 'string' && te(`${prefix}.${k}`),
    ownKeys: () => [...keys],
    getOwnPropertyDescriptor: (_, k) => (typeof k === 'string' && (keys as readonly string[]).includes(k)
      ? { enumerable: true, configurable: true, value: t(`${prefix}.${k}`) } : undefined),
  }) as Record<K, string> & Record<string, string>
}

/** For tests and tooling: every flattened key of a locale. */
export function flatKeys(l: Locale): string[] {
  const out: string[] = []
  const walk = (node: Tree, path: string) => {
    for (const [k, v] of Object.entries(node)) {
      const p = path ? `${path}.${k}` : k
      if (typeof v === 'string') out.push(p)
      else if (['zero', 'one', 'two', 'few', 'many', 'other'].some((c) => c in v) && Object.values(v).every((x) => typeof x === 'string')) out.push(p)
      else walk(v, p)
    }
  }
  walk(catalogs[l], '')
  return out
}

export function useI18n() {
  return { t, te, locale, isRtl, setLocale }
}
