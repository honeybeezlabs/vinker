import { describe, expect, it } from 'vitest'
import { LOCALES } from '@/i18n'
import { READY_TEMPLATES, buildTemplate, textDir } from '@/lib/signTemplates'
import { shortHash } from '@/lib/docsView'

const params = { studentName: 'Noa Cohen', instructorName: 'Dana Levi', businessName: null, category: 'A2', lessonPrice: 180, lessonMinutes: 40, testPrice: 450, cancelHours: 24 }

describe('signature templates', () => {
  it('every ready template is written in every document language, with the student and the licence class', () => {
    for (const tpl of READY_TEMPLATES) for (const lang of LOCALES) {
      const { title, body } = buildTemplate(tpl, lang, params)
      expect(title.length, `${tpl}/${lang}`).toBeGreaterThan(0)
      expect(body.length, `${tpl}/${lang}`).toBeLessThan(20000)
      expect(body, `${tpl}/${lang}`).not.toMatch(/undefined|NaN|\{\w+\}/)
      if (tpl !== 'cancellation') expect(body, `${tpl}/${lang}`).toContain('A2')
      expect(body, `${tpl}/${lang}`).toMatch(tpl === 'cancellation' ? /Dana Levi/ : /Noa Cohen/)
    }
  })
  it('service agreement carries the prices and the notice', () => {
    const { body } = buildTemplate('service', 'he', params)
    expect(body).toMatch(/180/)
    expect(body).toMatch(/450/)
    expect(body).toMatch(/24 שעות/)
    expect(buildTemplate('service', 'ru', { ...params, cancelHours: 0 }).body).toMatch(/до его начала/)
  })
  it('writes C+E the way people write it, and a custom text starts empty', () => {
    expect(buildTemplate('health', 'ru', { ...params, category: 'CE' }).body).toContain('C+E (грузовик с прицепом)')
    expect(buildTemplate('custom', 'ar', params)).toEqual({ title: '', body: '' })
  })
  it('knows the direction of a text and shortens a hash', () => {
    expect(textDir('הצהרת בריאות')).toBe('rtl')
    expect(textDir('إقرار صحي')).toBe('rtl')
    expect(textDir('Декларация')).toBe('ltr')
    expect(shortHash('a'.repeat(64))).toBe(`${'a'.repeat(8)}…${'a'.repeat(8)}`)
  })
})
