import { describe, expect, it } from 'vitest'
import { cleanSlugInput, isValidSlug, nextSlug, suggestSlug, transliterate } from '@/lib/slug'

describe('join page slug', () => {
  it('transliterates Russian and Latin names exactly', () => {
    expect(suggestSlug('Дана Леви')).toBe('dana-levi')
    expect(suggestSlug('Юлия Щербакова')).toBe('yuliya-shcherbakova')
    expect(suggestSlug('  Avi  Cohen ')).toBe('avi-cohen')
    expect(suggestSlug('José Núñez')).toBe('jose-nunez')
  })
  it('reads Hebrew vowel letters and fills the unwritten vowels', () => {
    expect(transliterate('דנה')).toBe('dana')
    expect(transliterate('אבי')).toBe('avi')
    expect(transliterate('נועה')).toBe('noa')
    expect(transliterate('עומר')).toBe('omar')
    expect(transliterate('שירה')).toBe('shira')
    expect(transliterate('מיכל')).toBe('michal')
    expect(transliterate('ג׳וני')).toBe('joni')
    expect(suggestSlug('דנה לוי')).toBe('dana-loi')
  })
  it('handles Arabic names', () => {
    expect(transliterate('سامي')).toBe('sami')
    expect(suggestSlug('رامي خوري')).toMatch(/^rami-khuri$/)
  })
  it('always returns a valid slug or nothing', () => {
    for (const name of ['דנה לוי', 'Дана Леви', 'محمد', 'x', 'Li', '!!!', '', 'א'.repeat(80), 'בית ספר לנהיגה "הדרך" בע״מ']) {
      const s = suggestSlug(name)
      expect(s === '' || isValidSlug(s), `${name} → ${s}`).toBe(true)
    }
    expect(suggestSlug('!!!')).toBe('')
    expect(suggestSlug('Li')).toMatch(/^li-\d{2}$/)
    expect(suggestSlug('', { fallback: 'Dana' })).toBe('dana')
    expect(suggestSlug('א'.repeat(80)).length).toBeLessThanOrEqual(40)
  })
  it('validates like the database', () => {
    expect(isValidSlug('dana-levi')).toBe(true)
    expect(isValidSlug('ab')).toBe(false)
    expect(isValidSlug('-dana')).toBe(false)
    expect(isValidSlug('Dana')).toBe(false)
    expect(isValidSlug('a'.repeat(40))).toBe(true)
    expect(isValidSlug('a'.repeat(41))).toBe(false)
  })
  it('cleans typing and steps past a taken slug', () => {
    expect(cleanSlugInput('Dana Levi!!')).toBe('dana-levi')
    expect(cleanSlugInput('--dana__levi')).toBe('dana-levi')
    expect(nextSlug('dana-levi')).toBe('dana-levi-2')
    expect(nextSlug('dana-levi-2')).toBe('dana-levi-3')
    expect(nextSlug('a'.repeat(40)).length).toBe(40)
    expect(isValidSlug(nextSlug('a'.repeat(40)))).toBe(true)
  })
})
