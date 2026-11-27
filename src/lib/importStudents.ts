// Student import: turn a table an instructor already has (pasted from Excel, Google Sheets or
// Numbers, or a .csv file) into rows for `import_students(p_rows jsonb)`.
//
// Pure functions, no UI and no network, so the whole path is unit-tested:
//   bytes → decodeCsvBytes → text → parseTable → cells → autoMap → mapping
//   cells + mapping → buildDrafts → drafts (editable) → validateDrafts → rows with a status
//   ok rows → toRpcRows → the RPC payload.
// Header recognition is language-agnostic on purpose: a Russian-speaking instructor may paste a
// Hebrew sheet, so every alias table is checked regardless of the UI language.
import { CATEGORY_KEYS, isValidIsraeliId, normalizeIsraeliId } from './domain'
import { normalizeIsraeliPhone } from './phone'

export const MAX_IMPORT_ROWS = 500
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024

export type CategoryKey = (typeof CATEGORY_KEYS)[number]

/** What a column can hold. `first_name` + `last_name` merge into `full_name`. */
export const IMPORT_FIELDS = [
  'full_name', 'first_name', 'last_name', 'phone', 'id_number', 'birth_date',
  'licence_category', 'transmission', 'address', 'pickup_location', 'email', 'notes',
] as const
export type ImportField = (typeof IMPORT_FIELDS)[number]
export type ColumnField = ImportField | 'ignore'

// ------------------------------------------------------------------ decoding

/**
 * A CSV file as text. UTF-8 first (with or without a BOM); if the bytes are not valid UTF-8 the
 * file came from an old Hebrew Excel, which writes Windows-1255.
 */
export function decodeCsvBytes(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(view)
  } catch {
    text = new TextDecoder('windows-1255').decode(view)
  }
  return stripBom(text)
}

const stripBom = (s: string) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s)

// ------------------------------------------------------------------ parsing

export type Delimiter = '\t' | ',' | ';'

/** Count a character on the first non-empty line, outside quotes. */
function countOutsideQuotes(line: string, ch: string): number {
  let n = 0
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    // A quote opens a field only at its start (ת"ז in the middle of a cell is a character).
    if (c === '"' && !quoted && (i === 0 || '\t,;'.includes(line[i - 1]!))) quoted = true
    else if (c === '"' && quoted) { if (line[i + 1] === '"') i++; else quoted = false }
    else if (c === ch && !quoted) n++
  }
  return n
}

/** Tab when the text came from a spreadsheet clipboard; otherwise whichever of `;` and `,` the header row uses more. */
export function detectDelimiter(text: string): Delimiter {
  const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim()).slice(0, 5)
  if (!lines.length) return ','
  const score = (ch: string) => lines.reduce((sum, l) => sum + countOutsideQuotes(l, ch), 0)
  const tabs = score('\t')
  const semis = score(';')
  const commas = score(',')
  if (tabs && tabs >= semis && tabs >= commas) return '\t'
  if (semis > commas) return ';'
  return ','
}

/**
 * RFC 4180 with the leniency real files need: quoted fields may hold the delimiter, doubled quotes
 * and line breaks; a quote in the middle of an unquoted field (ת"ז) is just a character; CRLF, LF
 * and CR all end a row.
 */
export function parseDelimited(text: string, delimiter: Delimiter): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let atFieldStart = true
  const src = stripBom(text)
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++ } else quoted = false
      } else field += c
      continue
    }
    if (c === '"' && atFieldStart) { quoted = true; atFieldStart = false; continue }
    if (c === delimiter) { row.push(field); field = ''; atFieldStart = true; continue }
    if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field); rows.push(row)
      row = []; field = ''; atFieldStart = true
      continue
    }
    field += c
    atFieldStart = false
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows
}

/** Text → trimmed cells, blank rows and trailing empty columns dropped, every row the same width. */
export function parseTable(text: string): string[][] {
  const raw = parseDelimited(text, detectDelimiter(text))
    .map((r) => r.map((c) => c.replace(/ /g, ' ').trim()))
    .filter((r) => r.some((c) => c !== ''))
  let width = 0
  for (const r of raw) for (let i = r.length - 1; i >= 0; i--) if (r[i]) { width = Math.max(width, i + 1); break }
  return raw.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''))
}

// ------------------------------------------------------------------ header recognition

/** Lowercase, no quotes/geresh/dots/brackets, single spaces: `ת"ז` and `ת.ז.` both become `תז`. */
export function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/[׳״"'`´’‘“”.()[\]{}:*#№_]/g, '')
    .replace(/[-/\\|,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// he, ar, ru and en, already normalised. Order inside a list does not matter; the longest match wins.
const HEADER_ALIASES: Record<ImportField, string[]> = {
  full_name: [
    'שם', 'שם מלא', 'שם התלמיד', 'שם תלמיד', 'שם התלמידה', 'שם ומשפחה', 'שם פרטי ומשפחה', 'שם ושם משפחה', 'תלמיד', 'תלמידה', 'לקוח', 'שם לקוח',
    'الاسم', 'اسم', 'الاسم الكامل', 'الاسم الثلاثي', 'اسم الطالب', 'اسم الطالبة', 'الطالب', 'الطالبة',
    'фио', 'имя и фамилия', 'фамилия и имя', 'фамилия имя', 'полное имя', 'ученик', 'ученица', 'имя ученика',
    'name', 'full name', 'fullname', 'student', 'student name', 'client', 'customer',
  ],
  first_name: ['שם פרטי', 'פרטי', 'الاسم الأول', 'الاسم الاول', 'الاسم الشخصي', 'имя', 'first name', 'firstname', 'first', 'given name'],
  last_name: ['שם משפחה', 'משפחה', 'اسم العائلة', 'العائلة', 'الكنية', 'фамилия', 'last name', 'lastname', 'last', 'surname', 'family name'],
  phone: [
    'טלפון', 'טל', 'נייד', 'טלפון נייד', 'הטלפון', 'פלאפון', 'פלאפון נייד', 'סלולרי', 'סלולר', 'מספר טלפון', 'מס טלפון', 'טלפון תלמיד', 'מספר נייד', 'וואטסאפ',
    'هاتف', 'الهاتف', 'رقم الهاتف', 'جوال', 'الجوال', 'رقم الجوال', 'موبايل', 'المحمول', 'هاتف محمول', 'واتساب',
    'телефон', 'тел', 'мобильный', 'мобильный телефон', 'номер телефона', 'сотовый', 'ватсап',
    'phone', 'phone number', 'mobile', 'mobile phone', 'cell', 'cellphone', 'cell phone', 'tel', 'telephone', 'whatsapp',
  ],
  id_number: [
    'תז', 'תעודת זהות', 'מספר זהות', 'מס זהות', 'מספר תז', 'מס תז', 'זהות', 'מספר תעודת זהות',
    'رقم الهوية', 'الهوية', 'هوية', 'رقم الهوية الشخصية', 'بطاقة الهوية',
    'теудат зеут', 'удостоверение личности', 'номер удостоверения', 'удостоверение', 'номер теудат зеут', 'тз',
    'id', 'id number', 'id no', 'teudat zehut', 'national id', 'identity number',
  ],
  birth_date: [
    'תאריך לידה', 'ת לידה', 'לידה', 'יום הולדת',
    'تاريخ الميلاد', 'الميلاد', 'تاريخ الولادة',
    'дата рождения', 'день рождения', 'др',
    'birth date', 'birthdate', 'date of birth', 'dob', 'birthday',
  ],
  licence_category: [
    'דרגה', 'דרגת רישיון', 'דרגת רשיון', 'סוג רישיון', 'סוג רשיון', 'רישיון', 'רשיון', 'סוג', 'קטגוריה', 'סוג כלי', 'כלי', 'כלי רכב', 'דרגה מבוקשת',
    'الدرجة', 'درجة', 'درجة الرخصة', 'نوع الرخصة', 'الرخصة', 'رخصة', 'فئة', 'الفئة', 'نوع المركبة',
    'категория', 'категория прав', 'класс', 'права', 'тип прав', 'тип', 'транспортное средство', 'тс',
    'class', 'licence', 'license', 'category', 'licence class', 'license class', 'licence category', 'license category', 'type', 'vehicle',
  ],
  transmission: [
    'הילוכים', 'תיבת הילוכים', 'גיר', 'תיבה', 'ידני אוטומט', 'אוטומט ידני',
    'ناقل الحركة', 'القير', 'الجير', 'غيار',
    'коробка', 'коробка передач', 'кпп', 'трансмиссия',
    'transmission', 'gear', 'gearbox', 'gears',
  ],
  address: [
    'כתובת', 'כתובת מגורים', 'עיר', 'ישוב', 'יישוב', 'מגורים', 'עיר מגורים',
    'العنوان', 'عنوان', 'المدينة', 'مدينة', 'البلد', 'السكن',
    'адрес', 'город', 'населённый пункт', 'населенный пункт', 'адрес проживания',
    'address', 'city', 'town', 'home address',
  ],
  pickup_location: [
    'מקום איסוף', 'איסוף', 'נקודת איסוף', 'מקום מפגש',
    'مكان الالتقاء', 'مكان اللقاء', 'نقطة الالتقاء', 'مكان الاستلام',
    'место встречи', 'место посадки', 'точка встречи',
    'pickup', 'pickup location', 'pick up', 'meeting point',
  ],
  email: [
    'אימייל', 'מייל', 'דואל', 'דואר אלקטרוני', 'אי מייל', 'כתובת מייל',
    'البريد الإلكتروني', 'البريد الالكتروني', 'البريد', 'ايميل', 'إيميل', 'الإيميل',
    'почта', 'эл почта', 'электронная почта', 'емейл', 'имейл', 'e mail',
    'email', 'mail', 'email address',
  ],
  notes: [
    'הערות', 'הערה', 'הערות נוספות', 'פרטים נוספים',
    'ملاحظات', 'ملاحظة', 'تعليقات',
    'примечания', 'примечание', 'заметки', 'комментарий', 'комментарии',
    'notes', 'note', 'comments', 'comment', 'remarks',
  ],
}

const ALIAS_INDEX: Array<[string[], ImportField]> = Object.entries(HEADER_ALIASES)
  .flatMap(([field, list]) => list.map((a) => [a.split(' '), field as ImportField] as [string[], ImportField]))
  .sort((a, b) => b[0].join(' ').length - a[0].join(' ').length)

/** The field a header names, or null. Exact match first, then the longest alias found as whole words. */
export function fieldFromHeader(header: string): ImportField | null {
  const h = normalizeHeader(header)
  if (!h) return null
  for (const [tokens, field] of ALIAS_INDEX) if (tokens.join(' ') === h) return field
  const words = h.split(' ')
  for (const [tokens, field] of ALIAS_INDEX) {
    for (let i = 0; i + tokens.length <= words.length; i++) {
      if (tokens.every((t, j) => words[i + j] === t)) return field
    }
  }
  return null
}

// ------------------------------------------------------------------ values

/** Any day-month-year (`dd/mm/yyyy`, `d.m.yy`, `dd-mm-yyyy`) or ISO (`yyyy-mm-dd`) → `yyyy-mm-dd`, else null. */
export function normalizeDate(input: string, now = new Date()): string | null {
  const s = input.trim()
  if (!s) return null
  let y: number, m: number, d: number
  let iso = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[T\s].*)?$/)
  if (iso) {
    y = Number(iso[1]); m = Number(iso[2]); d = Number(iso[3])
  } else {
    iso = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{2}|\d{4})(?:\s.*)?$/)
    if (!iso) return null
    let a = Number(iso[1]); let b = Number(iso[2])
    // Israel writes day first. Only a month above 12 in the first place proves a US sheet.
    if (b > 12 && a <= 12) [a, b] = [b, a]
    d = a; m = b
    y = Number(iso[3])
    if (iso[3]!.length === 2) {
      const yy = now.getFullYear() % 100
      y += y > yy ? 1900 : 2000
    }
  }
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > now.getFullYear()) return null
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/**
 * A class as people write it. `ambiguous` means a family with several grades and no grade given
 * ("אופנוע", "motorcycle", "משאית"): never guess a motorcycle or truck grade; the instructor picks.
 * `category` null and `ambiguous` false means the text is not a class at all.
 */
export function parseCategory(input: string): { category: CategoryKey | null; ambiguous: boolean } {
  const raw = input.trim()
  if (!raw) return { category: null, ambiguous: false }
  const code = raw.toUpperCase().replace(/\s+/g, '').replace(/[״"'׳]/g, '')
  const CODES: Record<string, CategoryKey> = {
    B: 'B', A2: 'A2', A1: 'A1', A: 'A', C1: 'C1', C: 'C', CE: 'CE', 'C+E': 'CE', 'E+C': 'CE',
    D: 'D', D1: 'D1', D2: 'D2', D3: 'D3', '1': '1',
    // Cyrillic look-alikes typed on a Russian keyboard.
    'В': 'B', 'А': 'A', 'А1': 'A1', 'А2': 'A2', 'С': 'C', 'С1': 'C1', 'СЕ': 'CE', 'С+Е': 'CE',
  }
  // "B · רכב פרטי", "דרגה B", "A2 (אופנוע קל)": a code that stands as its own word wins.
  if (CODES[code]) return { category: CODES[code], ambiguous: false }
  const token = raw.match(/(?:^|[\s·(\-–:])((?:C\s*\+\s*E)|[ABCDАВСЕ][0-9ЕE]?)(?=$|[\s·)\-–,:])/i)
  if (token) {
    const key = token[1]!.toUpperCase().replace(/\s+/g, '')
    if (CODES[key]) return { category: CODES[key], ambiguous: false }
  }
  const w = normalizeHeader(raw)
  // A phrase matches anywhere; a single word only as a whole word ("car" must not match "Carmel").
  const tokens = w.split(' ')
  const has = (...words: string[]) => words.some((x) => (x.includes(' ') ? w.includes(x) : tokens.includes(x)))
  // Specific grades named in words come first.
  if (has('אופנוע קל', 'دراجة نارية خفيفة', 'лёгкий мотоцикл', 'легкий мотоцикл', 'light motorcycle')) return { category: 'A2', ambiguous: false }
  if (has('אופנוע בינוני', 'دراجة نارية متوسطة', 'средний мотоцикл', 'medium motorcycle')) return { category: 'A1', ambiguous: false }
  if (has('משאית קלה', 'شاحنة خفيفة', 'лёгкий грузовик', 'легкий грузовик', 'light truck')) return { category: 'C1', ambiguous: false }
  if (has('גרור', 'נתמך', 'סמיטריילר', 'مقطورة', 'прицеп', 'trailer')) return { category: 'CE', ambiguous: false }
  if (has('מונית', 'سيارة أجرة', 'تاكسي', 'такси', 'taxi')) return { category: 'D1', ambiguous: false }
  if (has('אוטובוס', 'حافلة', 'باص', 'автобус', 'bus')) return { category: 'D', ambiguous: false }
  if (has('טרקטור', 'جرار', 'جرّار', 'трактор', 'tractor')) return { category: '1', ambiguous: false }
  if (has('אופנוע', 'קטנוע', 'دراجة نارية', 'دراجة', 'موتور', 'мотоцикл', 'мопед', 'скутер', 'motorcycle', 'motorbike', 'moto', 'scooter')) return { category: null, ambiguous: true }
  if (has('משאית', 'רכב כבד', 'شاحنة', 'грузовик', 'truck', 'lorry')) return { category: null, ambiguous: true }
  if (has('פרטי', 'רכב', 'מכונית', 'אוטו', 'خصوصي', 'خصوصية', 'سيارة', 'легковой', 'легковая', 'автомобиль', 'машина', 'car', 'private')) return { category: 'B', ambiguous: false }
  return { category: null, ambiguous: false }
}

export function parseTransmission(input: string): 'automatic' | 'manual' | null {
  const w = normalizeHeader(input)
  if (!w) return null
  if (/^(ידני|ידנית|גיר|הילוכים|يدوي|عادي|механика|механическая|ручная|мкпп|manual|stick|m)$/.test(w)) return 'manual'
  if (/^(אוטומט|אוטומטי|אוטומטית|أوتوماتيك|اوتوماتيك|أوتوماتيكي|автомат|автоматическая|акпп|automatic|auto|a)$/.test(w)) return 'automatic'
  return null
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const LETTERS_RE = /[\p{L}]/u

function looksLikePhone(v: string): boolean {
  const compact = v.replace(/[\s\-().]/g, '')
  if (!/^\+?\d{8,12}$/.test(compact)) return false
  if (!normalizeIsraeliPhone(compact)) return false
  return compact.startsWith('+') || compact.startsWith('0') || compact.startsWith('972') || (compact.length === 9 && compact.startsWith('5'))
}
function looksLikeId(v: string): boolean {
  return /^\d{9}$/.test(v.trim()) && isValidIsraeliId(v)
}
const looksLikeName = (v: string) => LETTERS_RE.test(v) && !/\d/.test(v) && v.length <= 60
const wordCount = (v: string) => v.trim().split(/\s+/).length

/** Content-based guess for a header-less column. */
export function fieldFromValues(values: string[]): ImportField | null {
  const vs = values.map((v) => v.trim()).filter(Boolean)
  if (!vs.length) return null
  const share = (pred: (v: string) => boolean) => vs.filter(pred).length / vs.length
  if (share(looksLikeId) >= 0.6) return 'id_number'
  if (share(looksLikePhone) >= 0.6) return 'phone'
  if (share((v) => EMAIL_RE.test(v)) >= 0.6) return 'email'
  if (share((v) => !!normalizeDate(v)) >= 0.6) return 'birth_date'
  if (share((v) => parseTransmission(v) !== null) >= 0.6) return 'transmission'
  if (share((v) => { const c = parseCategory(v); return !!c.category || c.ambiguous }) >= 0.6) return 'licence_category'
  if (share(looksLikeName) >= 0.6) return 'full_name'
  if (share((v) => LETTERS_RE.test(v) && /\d/.test(v)) >= 0.5) return 'address'
  return null
}

// ------------------------------------------------------------------ mapping

export interface Mapping {
  hasHeader: boolean
  columns: ColumnField[]
}

/** Is the first row a header? Yes when one of its cells names a field and none of them holds a phone or an ID. */
export function detectHeader(rows: string[][]): boolean {
  const first = rows[0]
  if (!first) return false
  if (first.some((c) => looksLikePhone(c) || looksLikeId(c) || !!normalizeDate(c) || EMAIL_RE.test(c))) return false
  return first.some((c) => fieldFromHeader(c) !== null)
}

/** Fields that may appear in only one column. Notes may come from several. */
const UNIQUE = new Set<ColumnField>(IMPORT_FIELDS.filter((f) => f !== 'notes'))

/** Guess a field for every column, from the header when there is one, from the values otherwise. */
export function autoMap(rows: string[][]): Mapping {
  const hasHeader = detectHeader(rows)
  const width = rows[0]?.length ?? 0
  const body = rows.slice(hasHeader ? 1 : 0, (hasHeader ? 1 : 0) + 50)
  const columns: ColumnField[] = []
  const used = new Set<ColumnField>()
  const take = (f: ImportField | null): ColumnField => {
    if (!f) return 'ignore'
    if (UNIQUE.has(f) && used.has(f)) return 'ignore'
    used.add(f)
    return f
  }
  for (let i = 0; i < width; i++) {
    const values = body.map((r) => r[i] ?? '')
    const byHeader = hasHeader ? fieldFromHeader(rows[0]![i] ?? '') : null
    columns.push(take(byHeader ?? fieldFromValues(values)))
  }
  if (!hasHeader) {
    // Two name columns side by side, both mostly one word: first name, then family name.
    const nameCols = columns.map((f, i) => (f === 'full_name' ? i : -1)).filter((i) => i >= 0)
    const textCols = Array.from({ length: width }, (_, i) => i)
      .filter((i) => columns[i] === 'ignore' || columns[i] === 'full_name')
      .filter((i) => { const vs = body.map((r) => r[i] ?? '').filter(Boolean); return vs.length > 0 && vs.every(looksLikeName) })
    if (nameCols.length === 1) {
      const i = nameCols[0]!
      const next = textCols.find((j) => j === i + 1)
      const oneWord = (j: number) => body.map((r) => r[j] ?? '').filter(Boolean).every((v) => wordCount(v) === 1)
      if (next !== undefined && oneWord(i) && oneWord(next)) { columns[i] = 'first_name'; columns[next] = 'last_name' }
    }
  }
  return { hasHeader, columns: settleNames(columns) }
}

/**
 * Make the name columns coherent: "שם" + "שם משפחה" is a first name plus a family name, and a lone
 * "имя" (first name) with no family-name column is simply the name.
 */
export function settleNames(columns: ColumnField[]): ColumnField[] {
  const out = [...columns]
  const has = (f: ColumnField) => out.includes(f)
  if (has('last_name') && has('full_name') && !has('first_name')) out[out.indexOf('full_name')] = 'first_name'
  if (has('first_name') && !has('last_name') && !has('full_name')) out[out.indexOf('first_name')] = 'full_name'
  return out
}

/** Set one column's field; a unique field moves away from whichever column held it before. */
export function setColumnField(columns: ColumnField[], index: number, field: ColumnField): ColumnField[] {
  const out = columns.map((f, i) => (i !== index && UNIQUE.has(field) && f === field ? 'ignore' : f))
  out[index] = field
  return out
}

export const hasNameColumn = (columns: ColumnField[]) => columns.includes('full_name') || columns.includes('first_name') || columns.includes('last_name')

// ------------------------------------------------------------------ drafts and validation

export interface DraftRow {
  /** Stable key for the list. */
  key: number
  /** 1-based line in the pasted table, for "row 12" messages. */
  line: number
  full_name: string
  phone: string
  id_number: string
  birth_date: string
  licence_category: CategoryKey | ''
  /** The class text was a family without a grade (or not a class at all): the instructor must pick. */
  categoryFlag: boolean
  /** What the sheet said, shown next to the flag. */
  categoryRaw: string
  transmission: 'automatic' | 'manual' | ''
  address: string
  pickup_location: string
  email: string
  notes: string
}

/** Cells + mapping → editable drafts. */
export function buildDrafts(rows: string[][], mapping: Mapping): DraftRow[] {
  const body = rows.slice(mapping.hasHeader ? 1 : 0)
  const col = (f: ColumnField) => mapping.columns.indexOf(f)
  const notesCols = mapping.columns.map((f, i) => (f === 'notes' ? i : -1)).filter((i) => i >= 0)
  const cell = (r: string[], f: ColumnField) => { const i = col(f); return i >= 0 ? (r[i] ?? '').trim() : '' }
  return body.map((r, n) => {
    const full = cell(r, 'full_name') || [cell(r, 'first_name'), cell(r, 'last_name')].filter(Boolean).join(' ')
    const rawCat = cell(r, 'licence_category')
    const cat = parseCategory(rawCat)
    return {
      key: n,
      line: n + 1 + (mapping.hasHeader ? 1 : 0),
      full_name: full.replace(/\s+/g, ' '),
      phone: cell(r, 'phone'),
      id_number: cell(r, 'id_number'),
      birth_date: cell(r, 'birth_date'),
      // No class column or an empty cell: the form's default, B. A class that says something we
      // cannot pin to one grade stays unset and flagged.
      licence_category: rawCat ? (cat.category ?? '') : 'B',
      categoryFlag: !!rawCat && !cat.category,
      categoryRaw: rawCat,
      transmission: parseTransmission(cell(r, 'transmission')) ?? '',
      address: cell(r, 'address'),
      pickup_location: cell(r, 'pickup_location'),
      email: cell(r, 'email'),
      notes: notesCols.map((i) => (r[i] ?? '').trim()).filter(Boolean).join(' · '),
    }
  })
}

/** Why a row will not be imported; `class` is the one the instructor can fix in bulk. */
export type RowProblem = 'name' | 'phone' | 'id' | 'duplicate' | 'class'
/** Problems that do not block the row: the value is dropped. */
export type RowWarning = 'date' | 'email'

export interface CheckedRow {
  draft: DraftRow
  status: 'ok' | RowProblem
  warnings: RowWarning[]
  /** Normalised values, ready for the RPC. */
  phone: string | null
  idNumber: string | null
  birthDate: string | null
  email: string | null
  /** For `duplicate`: the line it repeats. */
  duplicateOf?: number
}

export function validateDrafts(drafts: DraftRow[], now = new Date()): CheckedRow[] {
  const seenPhone = new Map<string, number>()
  const seenId = new Map<string, number>()
  return drafts.map((d) => {
    const phone = d.phone.trim() ? normalizeIsraeliPhone(d.phone) : null
    const idDigits = d.id_number.replace(/\D/g, '')
    const idOk = !d.id_number.trim() || (idDigits.length <= 9 && isValidIsraeliId(d.id_number))
    const idNumber = d.id_number.trim() && idOk ? normalizeIsraeliId(d.id_number) : null
    const birthDate = d.birth_date.trim() ? normalizeDate(d.birth_date, now) : null
    const email = d.email.trim() && EMAIL_RE.test(d.email.trim()) ? d.email.trim() : null
    const warnings: RowWarning[] = []
    if (d.birth_date.trim() && !birthDate) warnings.push('date')
    if (d.email.trim() && !email) warnings.push('email')
    let status: CheckedRow['status'] = 'ok'
    let duplicateOf: number | undefined
    if (!d.full_name.trim()) status = 'name'
    else if (d.phone.trim() && !phone) status = 'phone'
    else if (!idOk) status = 'id'
    else {
      duplicateOf = (phone ? seenPhone.get(phone) : undefined) ?? (idNumber ? seenId.get(idNumber) : undefined)
      if (duplicateOf !== undefined) status = 'duplicate'
      else {
        if (phone) seenPhone.set(phone, d.line)
        if (idNumber) seenId.set(idNumber, d.line)
        if (!d.licence_category) status = 'class'
      }
    }
    return { draft: d, status, warnings, phone, idNumber, birthDate, email, duplicateOf }
  })
}

export interface ImportCounts { total: number; ok: number; skip: number; needClass: number }
export function countRows(rows: CheckedRow[]): ImportCounts {
  const ok = rows.filter((r) => r.status === 'ok').length
  const needClass = rows.filter((r) => r.status === 'class').length
  return { total: rows.length, ok, needClass, skip: rows.length - ok - needClass }
}

export interface RpcRow {
  full_name: string
  phone: string | null
  id_number: string | null
  birth_date: string | null
  licence_category: CategoryKey
  transmission: 'automatic' | 'manual' | null
  address: string | null
  pickup_location: string | null
  email: string | null
  notes: string | null
}

/** The `ok` rows as the RPC wants them, in order. */
export function toRpcRows(rows: CheckedRow[]): Array<{ line: number; key: number; row: RpcRow }> {
  return rows
    .filter((r) => r.status === 'ok')
    .map((r) => ({
      line: r.draft.line,
      key: r.draft.key,
      row: {
        full_name: r.draft.full_name.trim().slice(0, 120),
        phone: r.phone,
        id_number: r.idNumber,
        birth_date: r.birthDate,
        licence_category: r.draft.licence_category as CategoryKey,
        transmission: r.draft.transmission || null,
        address: r.draft.address.trim().slice(0, 160) || null,
        pickup_location: r.draft.pickup_location.trim().slice(0, 160) || null,
        email: r.email,
        notes: r.draft.notes.trim().slice(0, 4000) || null,
      },
    }))
}

/** What the RPC said about a row that was not created, as a translation key suffix. */
export function rpcReason(status: string, reason: string | null): 'duplicate' | 'name' | 'phone' | 'id' | 'email' | 'date' | 'class' | 'other' {
  if (status === 'duplicate') return 'duplicate'
  const r = (reason ?? '').toLowerCase()
  if (r === 'name' || r.includes('full_name')) return 'name'
  if (r.includes('phone')) return 'phone'
  if (r.includes('id_number')) return 'id'
  if (r.includes('email')) return 'email'
  if (r.includes('date') || r.includes('datetime')) return 'date'
  if (r.includes('licence_category') || r.includes('transmission')) return 'class'
  return 'other'
}

// ------------------------------------------------------------------ template

function csvCell(v: string): string {
  return /[",;\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

/** A CSV with a UTF-8 BOM (so Excel opens Hebrew, Arabic and Cyrillic correctly) and CRLF line ends. */
export function buildCsv(rows: string[][]): string {
  return `﻿${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`
}

/** The template's columns, in order. The component supplies the header text in the current language. */
export const TEMPLATE_FIELDS: readonly ImportField[] = ['full_name', 'phone', 'id_number', 'birth_date', 'licence_category', 'transmission', 'address', 'email', 'notes']
