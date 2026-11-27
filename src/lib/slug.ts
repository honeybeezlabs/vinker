// The join-page address: /t/<slug>. Lower-case Latin letters, digits and dashes, 3–40 long,
// starting with a letter or digit (the same check as the database).
//
// A suggestion comes from the instructor's name. Hebrew and Arabic are written without most
// vowels, so the transliteration reads the vowel letters (ו/י/א/ע, و/ي/ا) and puts an "a" between
// two consonants that meet: "דנה לוי" → "dana-loi", "Дана Леви" → "dana-levi". It is a starting
// point the instructor edits, not a romanisation standard.

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,39}$/
export const isValidSlug = (s: string) => SLUG_RE.test(s)

type Unit = { out: string; vowel: boolean; abjad: boolean }

// Hebrew consonants: [initial, elsewhere]. Final forms map like their base letters.
const HE: Record<string, [string, string]> = {
  ב: ['b', 'v'], ג: ['g', 'g'], ד: ['d', 'd'], ה: ['h', 'h'], ז: ['z', 'z'], ח: ['h', 'h'], ט: ['t', 't'],
  כ: ['k', 'ch'], ך: ['ch', 'ch'], ל: ['l', 'l'], מ: ['m', 'm'], ם: ['m', 'm'], נ: ['n', 'n'], ן: ['n', 'n'],
  ס: ['s', 's'], פ: ['p', 'f'], ף: ['f', 'f'], צ: ['tz', 'tz'], ץ: ['tz', 'tz'], ק: ['k', 'k'], ר: ['r', 'r'],
  ש: ['sh', 'sh'], ת: ['t', 't'],
}
const HE_GERESH: Record<string, string> = { ג: 'j', ז: 'zh', צ: 'ch', ץ: 'ch', ת: 't' }

const AR: Record<string, string> = {
  ب: 'b', ت: 't', ث: 'th', ج: 'j', ح: 'h', خ: 'kh', د: 'd', ذ: 'dh', ر: 'r', ز: 'z', س: 's', ش: 'sh',
  ص: 's', ض: 'd', ط: 't', ظ: 'z', غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h',
}

const RU: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l',
  м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
}

const isHe = (c: string) => /[א-ת]/.test(c)
const isAr = (c: string) => /[ء-ي]/.test(c)

function hebrewUnits(word: string): Unit[] {
  const chars = [...word.replace(/[֑-ׇ]/g, '')] // drop niqqud and cantillation
  const units: Unit[] = []
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]!
    const next = chars[i + 1]
    if (!isHe(c)) continue
    const first = units.length === 0
    const last = !chars.slice(i + 1).some(isHe)
    if ((next === "'" || next === '׳') && HE_GERESH[c]) { units.push({ out: HE_GERESH[c], vowel: false, abjad: true }); i++; continue }
    if (c === 'א' || c === 'ע') {
      // A silent carrier before ו/י at the start: "עומר" → omer, "איתי" → iti.
      if (first && (next === 'ו' || next === 'י')) continue
      units.push({ out: 'a', vowel: true, abjad: true })
    } else if (c === 'ו') {
      if (next === 'ו') { units.push({ out: 'v', vowel: false, abjad: true }); i++ } else if (i === 0) units.push({ out: 'v', vowel: false, abjad: true })
      else units.push({ out: 'o', vowel: true, abjad: true })
    } else if (c === 'י') {
      if (next === 'י') { units.push({ out: 'y', vowel: false, abjad: true }); i++ } else if (i === 0) units.push({ out: 'y', vowel: false, abjad: true })
      else units.push({ out: 'i', vowel: true, abjad: true })
    } else if (c === 'ה' && last && !first) {
      units.push({ out: 'a', vowel: true, abjad: true })
    } else {
      const pair = HE[c]
      if (pair) units.push({ out: first ? pair[0] : pair[1], vowel: false, abjad: true })
    }
  }
  return units
}

function arabicUnits(word: string): Unit[] {
  const chars = [...word.replace(/[ً-ٰٟـ]/g, '')] // drop harakat and tatweel
  const units: Unit[] = []
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]!
    if (!isAr(c)) continue
    const first = units.length === 0
    const last = !chars.slice(i + 1).some(isAr)
    if ('اأإآ'.includes(c)) units.push({ out: 'a', vowel: true, abjad: true })
    else if (c === 'ع') units.push({ out: 'a', vowel: true, abjad: true })
    else if (c === 'ة' || c === 'ى') units.push({ out: 'a', vowel: true, abjad: true })
    else if (c === 'و') units.push(first ? { out: 'w', vowel: false, abjad: true } : { out: 'u', vowel: true, abjad: true })
    else if (c === 'ي') units.push(first ? { out: 'y', vowel: false, abjad: true } : { out: 'i', vowel: true, abjad: true })
    else if (c === 'ه' && last && !first) units.push({ out: 'a', vowel: true, abjad: true })
    else if (c === 'ء' || c === 'ئ' || c === 'ؤ') continue
    else if (AR[c]) units.push({ out: AR[c], vowel: false, abjad: true })
  }
  return units
}

function otherUnits(word: string): Unit[] {
  const units: Unit[] = []
  for (const ch of word.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()) {
    if (/[a-z0-9]/.test(ch)) units.push({ out: ch, vowel: false, abjad: false })
    else if (RU[ch] !== undefined) units.push({ out: RU[ch], vowel: false, abjad: false })
  }
  return units
}

function wordToLatin(word: string): string {
  const units = [...word].some(isHe) ? hebrewUnits(word) : [...word].some(isAr) ? arabicUnits(word) : otherUnits(word)
  let out = ''
  units.forEach((u, i) => {
    const prev = units[i - 1]
    // Two consonants of an abjad in a row: there was a vowel nobody wrote.
    if (prev && u.abjad && prev.abjad && !u.vowel && !prev.vowel) out += 'a'
    out += u.out
  })
  return out.replace(/([aeiou])\1+/g, '$1')
}

/** Latin letters for a name in Hebrew, Arabic, Russian or a Latin script. */
export function transliterate(name: string): string {
  return name.trim().split(/[\s\-_.·,]+/).map(wordToLatin).filter(Boolean).join('-')
}

/** Keep what the user types inside the slug alphabet: lower-case, spaces to dashes, nothing else. */
export function cleanSlugInput(input: string): string {
  return input.toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-{2,}/g, '-').replace(/^-+/, '').slice(0, 40)
}

/** A valid slug from a name, else from the fallback ("" when nothing usable is left). Under 3 letters gets the year: "li-26". */
export function suggestSlug(name: string, opts: { fallback?: string } = {}): string {
  let s = cleanSlugInput(transliterate(name)).replace(/-+$/, '')
  if (s.length > 40) s = s.slice(0, 40).replace(/-+$/, '')
  if (!s && opts.fallback) s = cleanSlugInput(transliterate(opts.fallback)).replace(/-+$/, '')
  if (s && s.length < 3) s = `${s}-${new Date().getFullYear() % 100}`.slice(0, 40)
  return isValidSlug(s) ? s : ''
}

/** The next candidate after a taken slug: "dana-levi" → "dana-levi-2" → "dana-levi-3". */
export function nextSlug(slug: string): string {
  const m = slug.match(/^(.*?)-(\d{1,3})$/)
  const base = m ? m[1]! : slug
  const n = m ? Number(m[2]) + 1 : 2
  const suffix = `-${n}`
  return `${base.slice(0, 40 - suffix.length).replace(/-+$/, '')}${suffix}`
}
