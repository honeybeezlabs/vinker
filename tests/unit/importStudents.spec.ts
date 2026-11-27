import { describe, expect, it } from 'vitest'
import {
  autoMap, buildCsv, buildDrafts, countRows, decodeCsvBytes, detectDelimiter, fieldFromHeader, normalizeDate,
  parseCategory, parseDelimited, parseTable, parseTransmission, rpcReason, setColumnField, settleNames, toRpcRows, validateDrafts,
  TEMPLATE_FIELDS, type Mapping,
} from '@/lib/importStudents'
import he from '@/i18n/he/import.json'
import ar from '@/i18n/ar/import.json'
import ru from '@/i18n/ru/import.json'

const NOW = new Date('2026-11-27T10:00:00Z')

// Valid Israeli ID numbers (check digit OK).
const ID_A = '000000018'
const ID_B = '123456782'
const ID_C = '012345674'

/** Text → validated rows, the way the sheet does it. */
function run(text: string) {
  const table = parseTable(text)
  const mapping = autoMap(table)
  const drafts = buildDrafts(table, mapping)
  return { table, mapping, drafts, rows: validateDrafts(drafts, NOW) }
}

describe('parsing', () => {
  it('reads an Excel paste with a Hebrew header row (tabs)', () => {
    const text = [
      'שם מלא\tטלפון\tת"ז\tתאריך לידה\tדרגה\tהערות',
      `נועה כהן\t054-1234567\t${ID_A}\t03/04/2008\tB\tמעדיפה בבוקר`,
      `עומר לוי\t0527654321\t${ID_B}\t15.11.07\tפרטי\t`,
      '',
    ].join('\r\n')
    const { mapping, rows } = run(text)
    expect(mapping.hasHeader).toBe(true)
    expect(mapping.columns).toEqual(['full_name', 'phone', 'id_number', 'birth_date', 'licence_category', 'notes'])
    expect(rows.map((r) => r.status)).toEqual(['ok', 'ok'])
    expect(rows[0]).toMatchObject({ phone: '+972541234567', idNumber: ID_A, birthDate: '2008-04-03' })
    expect(rows[1]).toMatchObject({ phone: '+972527654321', birthDate: '2007-11-15' })
    expect(rows[1]!.draft.licence_category).toBe('B')
    expect(toRpcRows(rows)[0]!.row).toMatchObject({ full_name: 'נועה כהן', notes: 'מעדיפה בבוקר', licence_category: 'B' })
  })

  it('reads an Excel paste without a header, by content', () => {
    const text = [
      `דנה ישראלי\t050-1112233\t${ID_A}\t01/02/2006`,
      `יוסי מזרחי\t0523334455\t${ID_B}\t20/12/2005`,
      `רים חטיב\t+972 54 555 6677\t${ID_C}\t2007-06-30`,
    ].join('\n')
    const { mapping, rows } = run(text)
    expect(mapping.hasHeader).toBe(false)
    expect(mapping.columns).toEqual(['full_name', 'phone', 'id_number', 'birth_date'])
    expect(rows).toHaveLength(3)
    expect(rows.every((r) => r.status === 'ok')).toBe(true)
    expect(rows[2]).toMatchObject({ phone: '+972545556677', idNumber: ID_C, birthDate: '2007-06-30' })
  })

  it('reads a CSV file with a BOM, quotes, commas and a line break inside a field', () => {
    const csv = '﻿שם מלא,טלפון,כתובת,הערות\r\n"כהן, נועה",054-1234567,"הרצל 5, חיפה","שורה ראשונה\nשורה שנייה"\r\n"עומר ""הנמר"" לוי",0527654321,,\r\n'
    const bytes = new TextEncoder().encode(csv)
    const text = decodeCsvBytes(bytes)
    expect(text.startsWith('שם')).toBe(true)
    const { mapping, rows } = run(text)
    expect(mapping.columns).toEqual(['full_name', 'phone', 'address', 'notes'])
    expect(rows[0]!.draft).toMatchObject({ full_name: 'כהן, נועה', address: 'הרצל 5, חיפה', notes: 'שורה ראשונה\nשורה שנייה' })
    expect(rows[1]!.draft.full_name).toBe('עומר "הנמר" לוי')
  })

  it('reads a semicolon CSV (Excel in a European locale)', () => {
    const text = 'Name;Phone;Licence\nIvan Petrov;054-1234567;B\nAnna Smirnova;052-7654321;C1\n'
    expect(detectDelimiter(text)).toBe(';')
    const { mapping, rows } = run(text)
    expect(mapping.columns).toEqual(['full_name', 'phone', 'licence_category'])
    expect(rows.map((r) => r.draft.licence_category)).toEqual(['B', 'C1'])
  })

  it('falls back to Windows-1255 for an old Hebrew Excel CSV', () => {
    // "שם,טלפון\r\nנועה,0541234567" in Windows-1255.
    const enc: Record<string, number> = { 'ש': 0xf9, 'ם': 0xed, 'ט': 0xe8, 'ל': 0xec, 'פ': 0xf4, 'ו': 0xe5, 'נ': 0xf0, 'ע': 0xf2, 'ה': 0xe4, 'ן': 0xef }
    const src = 'שם,טלפון\r\nנועה,0541234567'
    const bytes = new Uint8Array([...src].map((c) => enc[c] ?? c.charCodeAt(0)))
    const text = decodeCsvBytes(bytes)
    expect(text).toBe(src)
    expect(run(text).rows[0]).toMatchObject({ status: 'ok', phone: '+972541234567' })
  })

  it('keeps a quote inside an unquoted cell and pads ragged rows', () => {
    expect(parseDelimited('ת"ז\tשם\n1\t2', '\t')).toEqual([['ת"ז', 'שם'], ['1', '2']])
    expect(parseTable('a,b,c\n1\n\n2,3')).toEqual([['a', 'b', 'c'], ['1', '', ''], ['2', '3', '']])
  })
})

describe('headers', () => {
  it('recognises Hebrew, Arabic, Russian and English headers', () => {
    expect(fieldFromHeader('ת"ז')).toBe('id_number')
    expect(fieldFromHeader('ת.ז.')).toBe('id_number')
    expect(fieldFromHeader('תעודת זהות')).toBe('id_number')
    expect(fieldFromHeader('נייד')).toBe('phone')
    expect(fieldFromHeader('טלפון נייד של התלמיד')).toBe('phone')
    expect(fieldFromHeader('סוג רישיון')).toBe('licence_category')
    expect(fieldFromHeader('דוא"ל')).toBe('email')
    expect(fieldFromHeader('رقم الهوية')).toBe('id_number')
    expect(fieldFromHeader('الهاتف')).toBe('phone')
    expect(fieldFromHeader('تاريخ الميلاد')).toBe('birth_date')
    expect(fieldFromHeader('ФИО')).toBe('full_name')
    expect(fieldFromHeader('Телефон')).toBe('phone')
    expect(fieldFromHeader('Дата рождения')).toBe('birth_date')
    expect(fieldFromHeader('E-mail')).toBe('email')
    expect(fieldFromHeader('Mobile phone')).toBe('phone')
    expect(fieldFromHeader('צבע מועדף')).toBeNull()
  })

  it('merges first + last name columns into the full name', () => {
    const { mapping, rows } = run('שם פרטי\tשם משפחה\tטלפון\nנועה\tכהן\t0541234567\nעומר\tלוי\t0527654321')
    expect(mapping.columns).toEqual(['first_name', 'last_name', 'phone'])
    expect(rows.map((r) => r.draft.full_name)).toEqual(['נועה כהן', 'עומר לוי'])
  })

  it('reads "שם" + "שם משפחה" as first and family name, and a lone "Имя" as the name', () => {
    expect(run('שם\tשם משפחה\nנועה\tכהן').rows[0]!.draft.full_name).toBe('נועה כהן')
    expect(run('Имя\tФамилия\nИван\tПетров').rows[0]!.draft.full_name).toBe('Иван Петров')
    expect(run('Имя\tТелефон\nИван Петров\t0541234567').mapping.columns).toEqual(['full_name', 'phone'])
  })

  it('guesses first + last name without a header when two one-word name columns sit side by side', () => {
    const { mapping, rows } = run('נועה\tכהן\t0541234567\nעומר\tלוי\t0527654321')
    expect(mapping.columns).toEqual(['first_name', 'last_name', 'phone'])
    expect(rows[1]!.draft.full_name).toBe('עומר לוי')
  })

  it('recognises its own template in every language', () => {
    for (const ns of [he, ar, ru]) {
      const headers = TEMPLATE_FIELDS.map((f) => (ns.template.headers as Record<string, string>)[f]!)
      const csv = buildCsv([headers])
      const table = parseTable(decodeCsvBytes(new TextEncoder().encode(csv)))
      expect(autoMap([...table, ['x', '0541234567', '', '', '', '', '', '', '']]).columns).toEqual([...TEMPLATE_FIELDS])
    }
  })

  it('moves a unique field away from the column that had it', () => {
    expect(setColumnField(['full_name', 'phone', 'ignore'], 2, 'phone')).toEqual(['full_name', 'ignore', 'phone'])
    expect(setColumnField(['notes', 'ignore'], 1, 'notes')).toEqual(['notes', 'notes'])
    expect(settleNames(['first_name', 'phone'])).toEqual(['full_name', 'phone'])
  })
})

describe('values', () => {
  it('normalises mixed phone formats', () => {
    const { rows } = run(['שם\tטלפון', 'א\t054-1234567', 'ב\t0541234568', 'ג\t+972 54-123-4569', 'ד\t972541234570', 'ה\t541234571', 'ו\t12345'].join('\n'))
    expect(rows.map((r) => r.phone)).toEqual(['+972541234567', '+972541234568', '+972541234569', '+972541234570', '+972541234571', null])
    expect(rows.map((r) => r.status)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok', 'phone'])
  })

  it('reads dates as dd/mm/yyyy, dd.mm.yy and ISO, and refuses nonsense', () => {
    expect(normalizeDate('03/04/2008', NOW)).toBe('2008-04-03')
    expect(normalizeDate('3.4.08', NOW)).toBe('2008-04-03')
    expect(normalizeDate('15.11.97', NOW)).toBe('1997-11-15')
    expect(normalizeDate('2008-04-03', NOW)).toBe('2008-04-03')
    expect(normalizeDate('2008-04-03T00:00:00', NOW)).toBe('2008-04-03')
    expect(normalizeDate('04/23/2008', NOW)).toBe('2008-04-23')
    expect(normalizeDate('31/02/2008', NOW)).toBeNull()
    expect(normalizeDate('01/01/2030', NOW)).toBeNull()
    expect(normalizeDate('אתמול', NOW)).toBeNull()
  })

  it('reads classes, and never guesses a motorcycle or truck grade', () => {
    expect(parseCategory('B')).toEqual({ category: 'B', ambiguous: false })
    expect(parseCategory('פרטי')).toEqual({ category: 'B', ambiguous: false })
    expect(parseCategory('B · רכב פרטי')).toEqual({ category: 'B', ambiguous: false })
    expect(parseCategory('אופנוע A2')).toEqual({ category: 'A2', ambiguous: false })
    expect(parseCategory('a1')).toEqual({ category: 'A1', ambiguous: false })
    expect(parseCategory('C+E')).toEqual({ category: 'CE', ambiguous: false })
    expect(parseCategory('אופנוע קל')).toEqual({ category: 'A2', ambiguous: false })
    expect(parseCategory('אוטובוס')).toEqual({ category: 'D', ambiguous: false })
    expect(parseCategory('טרקטור')).toEqual({ category: '1', ambiguous: false })
    expect(parseCategory('легковой')).toEqual({ category: 'B', ambiguous: false })
    expect(parseCategory('אופנוע')).toEqual({ category: null, ambiguous: true })
    expect(parseCategory('мотоцикл')).toEqual({ category: null, ambiguous: true })
    expect(parseCategory('دراجة نارية')).toEqual({ category: null, ambiguous: true })
    expect(parseCategory('משאית')).toEqual({ category: null, ambiguous: true })
    expect(parseCategory('???')).toEqual({ category: null, ambiguous: false })
    expect(parseTransmission('ידני')).toBe('manual')
    expect(parseTransmission('Автомат')).toBe('automatic')
  })

  it('flags "אופנוע" for the instructor instead of importing it as a car', () => {
    const { rows } = run('שם\tטלפון\tסוג רישיון\nרוכב\t0541234567\tאופנוע\nנהגת\t0527654321\tB')
    expect(rows[0]).toMatchObject({ status: 'class' })
    expect(rows[0]!.draft).toMatchObject({ licence_category: '', categoryFlag: true, categoryRaw: 'אופנוע' })
    expect(countRows(rows)).toEqual({ total: 2, ok: 1, needClass: 1, skip: 0 })
    expect(toRpcRows(rows).map((r) => r.row.full_name)).toEqual(['נהגת'])
  })
})

describe('validation', () => {
  it('marks a bad ID number, a missing name and an invalid phone', () => {
    const { rows } = run(`שם\tטלפון\tת"ז\nנועה\t0541234567\t123456789\n\t0527654321\t\nעומר\t05\t`)
    expect(rows.map((r) => r.status)).toEqual(['id', 'name', 'phone'])
    expect(toRpcRows(rows)).toEqual([])
  })

  it('pads an ID number Excel stripped of its leading zero', () => {
    const { rows } = run(`שם\tת"ז\nרים\t12345674`)
    expect(rows[0]).toMatchObject({ status: 'ok', idNumber: ID_C })
  })

  it('skips duplicates inside the file by phone or by ID number, keeping the first', () => {
    const text = [
      'שם\tטלפון\tת"ז',
      `נועה\t054-1234567\t${ID_A}`,
      'נועה שוב\t+972541234567\t',
      `אחרת\t0529999999\t${ID_A}`,
      `שונה\t0528888888\t${ID_B}`,
    ].join('\n')
    const { rows } = run(text)
    expect(rows.map((r) => r.status)).toEqual(['ok', 'duplicate', 'duplicate', 'ok'])
    expect(rows[1]!.duplicateOf).toBe(2)
    expect(countRows(rows)).toEqual({ total: 4, ok: 2, needClass: 0, skip: 2 })
  })

  it('drops an unreadable date or email with a warning instead of refusing the row', () => {
    const { rows } = run('שם\tתאריך לידה\tאימייל\nנועה\t32/13/2008\tnoa-at-mail')
    expect(rows[0]).toMatchObject({ status: 'ok', birthDate: null, email: null, warnings: ['date', 'email'] })
  })

  it('names the reason the database gave', () => {
    expect(rpcReason('duplicate', null)).toBe('duplicate')
    expect(rpcReason('invalid', 'name')).toBe('name')
    expect(rpcReason('invalid', 'new row for relation "students" violates check constraint "students_email_check"')).toBe('email')
    expect(rpcReason('invalid', 'something else')).toBe('other')
  })
})

describe('template', () => {
  it('starts with a BOM, quotes what needs quoting and ends lines with CRLF', () => {
    const csv = buildCsv([['שם מלא', 'הערות'], ['כהן, נועה', 'אמרה "שלום"']])
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toBe('﻿שם מלא,הערות\r\n"כהן, נועה","אמרה ""שלום"""\r\n')
  })

  it('maps hand-built mappings too', () => {
    const m: Mapping = { hasHeader: false, columns: ['ignore', 'full_name'] }
    expect(buildDrafts([['x', 'נועה']], m)[0]).toMatchObject({ full_name: 'נועה', line: 1, licence_category: 'B' })
  })
})

describe('delimiters', () => {
  it('is not thrown off by ת"ז in an unquoted header', () => {
    expect(detectDelimiter('שם,ת"ז,טלפון,כתובת\nנועה,000000018,0541234567,"חיפה; הדר"')).toBe(',')
    expect(detectDelimiter('שם;ת"ז;טלפון\nנועה;000000018;0541234567')).toBe(';')
    expect(detectDelimiter('שם\tת"ז\tטלפון, נייד\nנועה\t000000018\t0541234567')).toBe('\t')
  })
})
