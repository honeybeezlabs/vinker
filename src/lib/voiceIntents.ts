// What the instructor said → what they want. Pure and language-tolerant: Hebrew, Arabic and Russian
// phrasings, spoken-recogniser noise (punctuation, niqqud, Arabic diacritics), Hebrew/Arabic one-letter
// prefixes on names ("לנועה", "بعومر") and Russian case endings ("Омером"). Names are matched across
// scripts by a consonant skeleton, so "Омер" or "عومر" finds a student written "עומר".

export type Intent =
  | { kind: 'next' }
  | { kind: 'todayCount' }
  | { kind: 'schedule' }
  | { kind: 'studentNext'; name: string }
  | { kind: 'call'; name: string }
  | { kind: 'notes'; name: string }
  | { kind: 'unknown' }

/** Lower-case, strip niqqud / Arabic diacritics / punctuation, unify letter variants, collapse spaces. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[֑-ֽֿ-ׇ]/g, '') // niqqud and cantillation (maqaf ־ is U+05BE and becomes a space below)
    .replace(/[׳״'"`׳״]/g, '') // geresh, gershayim, quotes: לו״ז → לוז
    .replace(/[ً-ٰٟـ]/g, '') // Arabic harakat, dagger alif, tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const words = (list: string) => list.split('|').map((w) => normalize(w)).filter(Boolean)

// A trigger is a whole word ("הבא"), a phrase ("סדר היום") or a stem ending in "*" ("следующ*").
type Trigger = { tokens: string[]; stem: boolean }
const triggers = (list: string): Trigger[] => list.split('|').map((raw) => {
  const stem = raw.endsWith('*')
  return { tokens: normalize(stem ? raw.slice(0, -1) : raw).split(' '), stem }
}).filter((t) => t.tokens[0])

const CALL = triggers([
  'התקשר|תתקשר|תתקשרי|להתקשר|חייג|תחייג|תחייגי|לחייג|צלצל|תצלצל|תצלצלי|לצלצל|שיחה',
  'اتصل*|اتصال|رن|رني|دق|كلم|احكي مع',
  'позвон*|набер*|набра*|звонок|вызов*|звякни',
].join('|'))
const NOTES = triggers([
  'תזכיר*|תזכירי|להזכיר|הזכר|הערות|הערה|פתקים|לעבוד|לתרגל|נעבוד|נתרגל',
  'ذكرني|تذكرني|ذكر*|تذكير|ملاحظ*|نشتغل|اشتغل|نتمرن|نتدرب|نعمل',
  'напомн*|заметк*|работа*|отработ*|потренир*',
].join('|'))
const COUNT = triggers('כמה|كم|قديش|قدي|كام|сколько')
const WHEN = triggers('מתי|متى|امتى|ايمتى|وقتيش|когда')
const SCHEDULE = triggers([
  'לוז|סדר היום|יומן|היומן|תקריא|תקריאי|הקרא|להקריא|תוכנית|התוכנית|מה יש לי היום|מה יש היום|מה מחכה לי היום',
  'برنامج|البرنامج|جدول|الجدول|اقرا|اقرالي|شو عندي اليوم|ماذا لدي اليوم|ايش عندي اليوم|شو في اليوم',
  'расписан*|прочит*|прочти|зачитай|план*|что у меня сегодня|что сегодня',
].join('|'))
const NEXT = triggers([
  'הבא|הבאה|הבאים|אחרי זה|מי עכשיו',
  'التالي|التاليه|القادم|القادمه|الجاي|الجايه|بعدين',
  'следующ*|дальше|потом',
].join('|'))

// Words that are never a student's name: the lesson vocabulary, pronouns, fillers.
const STOP = new Set(words([
  'מי|מה|מתי|יש|לי|שלי|של|את|עם|על|אל|ל|לו|לה|הוא|היא|אני|אנחנו|בבקשה|רגע|תגיד|תגידי|תן|תני|לנו|היום|מחר|עכשיו|כבר|אם|גם|לגבי|שם|ה',
  'שיעור|השיעור|שיעורים|השיעורים|שיעורי|שיעורה|טסט|הטסט|נהיגה|יומן|התלמיד|התלמידה|תלמיד|תלמידה',
  'من|مين|شو|ماذا|ايش|متى|لي|الي|عندي|عنده|عندها|مع|على|في|هل|انا|هو|هي|اليوم|بكره|الان|لو|سمحت|فضلك|من فضلك|يا|ل|ب|و|ال',
  'الدرس|درس|درسي|دروسي|حصتي|دروس|الدروس|حصه|الحصه|حصص|التلميذ|الطالب|الطالبه|طالب|طالبه|السياقه|الامتحان|التست',
  'кто|что|когда|у|с|со|к|ко|мне|меня|мой|моя|мои|нам|над|чем|ему|ей|его|её|ее|сегодня|завтра|сейчас|пожалуйста|будет|есть|какой|какая|какие|скажи|ли|и|а|в|на|про|о|об|для',
  'урок|урока|уроку|уроков|уроки|уроком|занятие|занятия|занятий|экзамен|ученик|ученика|ученику|ученица|ученицу|вождение|вождения',
].join('|')))

function tokens(n: string) { return n ? n.split(' ') : [] }

/** Indexes of the tokens a trigger matches (empty when it does not). */
function hit(toks: string[], t: Trigger): number[] {
  for (let i = 0; i + t.tokens.length <= toks.length; i++) {
    const ok = t.tokens.every((w, j) => (t.stem && j === t.tokens.length - 1 ? toks[i + j]!.startsWith(w) : toks[i + j] === w))
    if (ok) return t.tokens.map((_, j) => i + j)
  }
  return []
}
function matchAny(toks: string[], list: Trigger[]): number[] {
  const out: number[] = []
  for (const t of list) out.push(...hit(toks, t))
  return out
}
/** What is left once the trigger words and the stop words are gone: the name, if there is one. */
function rest(toks: string[], used: Set<number>): string {
  return toks.filter((w, i) => !used.has(i) && !STOP.has(w) && !matchAny([w], NEXT).length && !matchAny([w], WHEN).length).join(' ')
}

export function parseIntent(text: string): Intent {
  const toks = tokens(normalize(text))
  if (!toks.length) return { kind: 'unknown' }
  const used = (list: Trigger[]) => new Set(matchAny(toks, list))

  const call = used(CALL)
  if (call.size) return { kind: 'call', name: rest(toks, call) }
  const notes = used(NOTES)
  if (notes.size) return { kind: 'notes', name: rest(toks, notes) }
  if (used(COUNT).size) return { kind: 'todayCount' }
  const when = used(WHEN)
  const next = used(NEXT)
  if (when.size) {
    const name = rest(toks, new Set([...when, ...next]))
    return name ? { kind: 'studentNext', name } : { kind: 'next' }
  }
  if (used(SCHEDULE).size) return { kind: 'schedule' }
  if (next.size) {
    const name = rest(toks, next)
    return name ? { kind: 'studentNext', name } : { kind: 'next' }
  }
  return { kind: 'unknown' }
}

// ---- names -----------------------------------------------------------------

// Consonant skeleton: vowels and vowel-letters drop, look-alike sounds share a class (v/b, f/p, sh/s).
const SKELETON: Record<string, string> = {
  // Hebrew (א ה ו י ע drop)
  'ב': 'b', 'ג': 'g', 'ד': 'd', 'ז': 'z', 'ח': 'h', 'ט': 't', 'כ': 'k', 'ך': 'k', 'ל': 'l', 'מ': 'm', 'ם': 'm', 'נ': 'n', 'ן': 'n',
  'ס': 's', 'פ': 'p', 'ף': 'p', 'צ': 'c', 'ץ': 'c', 'ק': 'k', 'ר': 'r', 'ש': 's', 'ת': 't',
  // Arabic (ا و ي ع ه ء drop)
  'ب': 'b', 'ت': 't', 'ث': 's', 'ج': 'g', 'ح': 'h', 'خ': 'h', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 's', 'ص': 's',
  'ض': 'd', 'ط': 't', 'ظ': 'z', 'غ': 'g', 'ف': 'p', 'ق': 'k', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n',
  // Cyrillic (vowels, й ь ъ drop)
  'б': 'b', 'в': 'b', 'г': 'g', 'д': 'd', 'ж': 'z', 'з': 'z', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'п': 'p', 'р': 'r', 'с': 's',
  'т': 't', 'ф': 'p', 'х': 'h', 'ц': 'c', 'ч': 'c', 'ш': 's', 'щ': 's',
  // Latin
  'b': 'b', 'v': 'b', 'w': 'b', 'g': 'g', 'j': 'g', 'd': 'd', 'z': 'z', 'h': 'h', 't': 't', 'k': 'k', 'c': 'k', 'q': 'k', 'x': 'k',
  'l': 'l', 'm': 'm', 'n': 'n', 's': 's', 'p': 'p', 'f': 'p', 'r': 'r',
}
export function skeleton(word: string): string {
  return [...word].map((ch) => SKELETON[ch] ?? '').join('').replace(/(.)\1+/g, '$1')
}

const HE = /[֐-׿]/
const AR = /[؀-ۿ]/
const CY = /[Ѐ-ӿ]/
const script = (w: string) => (HE.test(w) ? 'he' : AR.test(w) ? 'ar' : CY.test(w) ? 'ru' : 'latin')

/** A spoken name token and the forms it may hide: "לנועה" → "נועה", "بعومر" → "عومر", "Омером" → "Омер". */
function variants(word: string): string[] {
  const out = new Set([word])
  const s = script(word)
  if (s === 'he' && word.length > 2) {
    for (const p of ['של', 'וה', 'ול', 'ל', 'ב', 'ש', 'ה', 'ו', 'מ', 'כ']) if (word.startsWith(p) && word.length - p.length >= 2) out.add(word.slice(p.length))
  }
  if (s === 'ar' && word.length > 2) {
    for (const p of ['وال', 'بال', 'لل', 'ال', 'ل', 'ب', 'و']) if (word.startsWith(p) && word.length - p.length >= 2) out.add(word.slice(p.length))
  }
  if (s === 'ru' && word.length > 3) {
    for (const e of ['ой', 'ей', 'ом', 'ем', 'ою', 'ею', 'ам', 'ям', 'у', 'ю', 'е', 'а', 'я', 'и', 'ы']) if (word.endsWith(e)) { out.add(word.slice(0, -e.length)); break }
  }
  return [...out]
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]!
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return row[b.length]!
}

/** How well one spoken token fits one name token: 3 exact, 2 a near miss, 1 same consonants. */
function similarity(spoken: string, name: string): number {
  let best = 0
  for (const v of variants(spoken)) {
    if (v === name) return 3
    if (script(v) === script(name) && Math.min(v.length, name.length) >= 3 && levenshtein(v, name) <= 1) best = Math.max(best, 2)
    const sv = skeleton(v)
    if (sv && sv === skeleton(name)) best = Math.max(best, sv.length >= 2 ? 1.5 : 1)
  }
  return best
}

/**
 * The student a spoken name points at. `match` is set when one student fits best;
 * `options` lists the tied candidates when several do (ask which one).
 */
export function findStudent<T extends { full_name: string }>(spoken: string, students: T[]): { match: T | null; options: T[] } {
  const said = tokens(normalize(spoken)).filter((w) => !STOP.has(w))
  if (!said.length) return { match: null, options: [] }
  let top = 0
  let best: T[] = []
  for (const s of students) {
    const nameToks = tokens(normalize(s.full_name))
    const score = nameToks.reduce((sum, nt) => sum + Math.max(0, ...said.map((w) => similarity(w, nt))), 0)
    if (score <= 0) continue
    if (score > top) { top = score; best = [s] } else if (score === top) best.push(s)
  }
  if (best.length === 1) return { match: best[0]!, options: [] }
  return { match: null, options: best.slice(0, 4) }
}
