import { afterEach, describe, expect, it } from 'vitest'
import { flatKeys, labels, setLocale, t } from '@/i18n'
import { LICENCE_CATEGORIES, formatMoney, balanceLabel } from '@/lib/domain'
import { humanError } from '@/lib/errors'

afterEach(() => setLocale('he'))

describe('translations', () => {
  it('every Hebrew key exists in Arabic and Russian', () => {
    const he = flatKeys('he')
    for (const l of ['ar', 'ru'] as const) {
      const have = new Set(flatKeys(l))
      expect(he.filter((k) => !have.has(k)), `missing in ${l}`).toEqual([])
    }
  })
  it('no translation carries a placeholder the Hebrew does not have', () => {
    for (const l of ['ar', 'ru'] as const) {
      setLocale(l)
      for (const k of flatKeys('he')) {
        setLocale('he')
        const heVars = new Set([...t(k, { count: 5 }).matchAll(/\{(\w+)\}/g)].map((m) => m[1]))
        setLocale(l)
        const vars = [...t(k, { count: 5 }).matchAll(/\{(\w+)\}/g)].map((m) => m[1])
        expect(vars.filter((v) => !heVars.has(v)), `${l}:${k}`).toEqual([])
      }
    }
  })
  it('interpolates and pluralises per language', () => {
    expect(t('common.lessonsCount', { count: 1 })).toBe('שיעור אחד')
    expect(t('common.lessonsCount', { count: 3 })).toBe('3 שיעורים')
    setLocale('ru')
    expect(t('common.lessonsCount', { count: 5 })).toBe('5 уроков')
    expect(t('common.lessonsCount', { count: 2 })).toBe('2 урока')
    setLocale('ar')
    expect(t('common.lessonsCount', { count: 2 })).toBe('درسان')
  })
  it('falls back to Hebrew, then to the key', () => {
    setLocale('ru')
    expect(t('nope.missing')).toBe('nope.missing')
  })
  it('label tables follow the language and can be listed', () => {
    expect(LICENCE_CATEGORIES.A2).toContain('A2')
    setLocale('ru')
    expect(LICENCE_CATEGORIES.B).toBe('B · легковой автомобиль')
    expect(Object.keys(LICENCE_CATEGORIES)).toContain('A1')
    const table = labels('domain.transmissions', ['automatic', 'manual'] as const)
    expect(Object.entries(table)).toEqual([['automatic', 'Автомат'], ['manual', 'Механика']])
  })
  it('money and errors speak the chosen language', () => {
    setLocale('ru')
    expect(balanceLabel(-360).text).toMatch(/^Долг/)
    expect(formatMoney(1250)).toMatch(/1\s?250/)
    expect(humanError(new Error('hege:slot_taken'))).toMatch(/занято/)
    setLocale('ar')
    expect(humanError(new Error('hege:vehicle_busy'))).toMatch(/محجوزة/)
    expect(formatMoney(180)).toMatch(/180/)
  })
})
