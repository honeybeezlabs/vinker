// The QR encoder, checked by an independent reader written here: it finds the format bits,
// unmasks, reads the zigzag, de-interleaves the blocks, checks every Reed–Solomon syndrome is
// zero and parses the byte-mode payload back to the original text.
import { describe, expect, it } from 'vitest'
import { encodeQr, formatBits, qrCapacity, qrPath, qrSvg, rsRemainder, type QrCode } from '@/lib/qr'

// ---- a small, separate GF(256) for the reader
const EXP: number[] = []
const LOG: number[] = new Array(256).fill(0)
{
  let x = 1
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0)
/** Evaluate a codeword block (highest power first) at x. */
const evalAt = (poly: number[], x: number) => poly.reduce((acc, c) => mul(acc, x) ^ c, 0)

const LEVEL_M = { 1: [1, 16, 10], 2: [1, 28, 16], 3: [1, 44, 26], 4: [2, 32, 18], 5: [2, 43, 24], 6: [4, 27, 16] } as Record<number, [number, number, number]>
const ALIGN: Record<number, number> = { 2: 18, 3: 22, 4: 26, 5: 30, 6: 34 }
const MASK = [
  (x: number, y: number) => (x + y) % 2 === 0,
  (_x: number, y: number) => y % 2 === 0,
  (x: number) => x % 3 === 0,
  (x: number, y: number) => (x + y) % 3 === 0,
  (x: number, y: number) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x: number, y: number) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x: number, y: number) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x: number, y: number) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
]

function reserved(version: number): boolean[][] {
  const n = version * 4 + 17
  const r = Array.from({ length: n }, () => new Array<boolean>(n).fill(false))
  const box = (x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < n && y < n) r[y]![x] = true
  }
  box(0, 0, 9, 9) // finder + separator + format
  box(n - 8, 0, 8, 9)
  box(0, n - 8, 9, 8)
  box(6, 0, 1, n) // timing
  box(0, 6, n, 1)
  if (ALIGN[version]) box(ALIGN[version]! - 2, ALIGN[version]! - 2, 5, 5)
  return r
}

function readFormat(m: boolean[][]): { level: number; mask: number; copiesAgree: boolean } {
  const n = m.length
  const b = (x: number, y: number) => (m[y]![x] ? 1 : 0)
  let a = 0
  const first = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]]
  first.forEach(([x, y], i) => { a |= b(x!, y!) << i })
  let c = 0
  for (let i = 0; i < 8; i++) c |= b(n - 1 - i, 8) << i
  for (let i = 8; i < 15; i++) c |= b(8, n - 15 + i) << i
  const raw = (a ^ 0x5412) >>> 10
  return { level: raw >>> 3, mask: raw & 7, copiesAgree: a === c }
}

function decode(qr: QrCode): string {
  const n = qr.size
  const version = (n - 17) / 4
  const m = qr.modules
  expect(m[n - 8]![8], 'dark module').toBe(true)
  const fmt = readFormat(m)
  expect(fmt.copiesAgree, 'both format copies agree').toBe(true)
  expect(fmt.level, 'level M').toBe(0)
  const res = reserved(version)
  const bits: number[] = []
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    const upward = ((right + 1) & 2) === 0
    for (let v = 0; v < n; v++) {
      const y = upward ? n - 1 - v : v
      for (const x of [right, right - 1]) {
        if (res[y]![x]) continue
        bits.push((m[y]![x] !== MASK[fmt.mask]!(x, y)) ? 1 : 0)
      }
    }
  }
  const [blocks, dataPer, ecPer] = LEVEL_M[version]!
  const total = blocks * (dataPer + ecPer)
  const words: number[] = []
  for (let i = 0; i < total; i++) words.push(bits.slice(i * 8, i * 8 + 8).reduce((acc, bit) => (acc << 1) | bit, 0))
  // De-interleave and check each block's syndromes.
  const data: number[] = []
  for (let k = 0; k < blocks; k++) {
    const block: number[] = []
    for (let i = 0; i < dataPer; i++) block.push(words[i * blocks + k]!)
    for (let i = 0; i < ecPer; i++) block.push(words[blocks * dataPer + i * blocks + k]!)
    for (let i = 0; i < ecPer; i++) expect(evalAt(block, EXP[i]!), `block ${k} syndrome ${i}`).toBe(0)
    data.push(...block.slice(0, dataPer))
  }
  const stream = data // block 0's data, then block 1's…: the original order
  const bitAt = (i: number) => (stream[i >>> 3]! >>> (7 - (i & 7))) & 1
  const read = (from: number, len: number) => { let v = 0; for (let i = 0; i < len; i++) v = (v << 1) | bitAt(from + i); return v }
  expect(read(0, 4), 'byte mode').toBe(0b0100)
  const len = read(4, 8)
  const out = new Uint8Array(len)
  for (let i = 0; i < len; i++) out[i] = read(12 + i * 8, 8)
  return new TextDecoder().decode(out)
}

describe('QR encoder', () => {
  it('Reed–Solomon matches the textbook 1-M "HELLO WORLD" vector', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17]
    expect(rsRemainder(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23])
  })

  it('format bits for level M match the published table', () => {
    const table = ['101010000010010', '101000100100101', '101111001111100', '101101101001011',
      '100010111111001', '100000011001110', '100111110010111', '100101010100000']
    table.forEach((bits, mask) => expect(formatBits(mask).toString(2).padStart(15, '0')).toBe(bits))
  })

  it('byte capacities at level M', () => {
    expect([1, 2, 3, 4, 5, 6].map(qrCapacity)).toEqual([14, 26, 42, 62, 84, 106])
  })

  const vectors = [
    'hi',
    'https://a.co/t/abc',
    'https://winker.app/t/dana-levi',
    'https://hege.example.co.il/t/dana-levi-raanana-kfar-saba-ab',
    `https://${'x'.repeat(70)}.il/t/ab`,
    'https://וינקר.co.il/t/דנה',
  ]
  it.each(vectors)('round-trips %s', (text) => {
    const qr = encodeQr(text)
    expect(qr.size).toBe(qr.version * 4 + 17)
    expect(decode(qr)).toBe(text)
  })

  it('picks the smallest version that fits', () => {
    expect(encodeQr('x'.repeat(14)).version).toBe(1)
    expect(encodeQr('x'.repeat(15)).version).toBe(2)
    expect(encodeQr('https://winker.app/t/dana-levi').version).toBe(3)
    expect(encodeQr('x'.repeat(63)).version).toBe(5)
    expect(encodeQr('x'.repeat(106)).version).toBe(6)
    expect(() => encodeQr('x'.repeat(107))).toThrow('hege:qr_too_long')
  })

  it('every mask decodes', () => {
    for (let mask = 0; mask < 8; mask++) {
      const qr = encodeQr('https://winker.app/t/avi-moto', { mask })
      expect(qr.mask).toBe(mask)
      expect(decode(qr)).toBe('https://winker.app/t/avi-moto')
    }
  })

  it('draws finder patterns and timing', () => {
    const qr = encodeQr('https://winker.app/t/dana-levi')
    const row0 = qr.modules[0]!.slice(0, 8).map((d) => (d ? 1 : 0)).join('')
    expect(row0).toBe('11111110')
    const timing = qr.modules[6]!.slice(8, qr.size - 8).map((d) => (d ? 1 : 0))
    timing.forEach((d, i) => expect(d).toBe(i % 2 === 0 ? 1 : 0))
  })

  it('renders an SVG with a quiet zone', () => {
    const qr = encodeQr('hi')
    const svg = qrSvg(qr, { title: 'a < b' })
    expect(svg).toContain('viewBox="0 0 29 29"')
    expect(svg).toContain('<title>a &lt; b</title>')
    expect(qrPath(qr)).toMatch(/^M4 4h7v1h-7z/)
  })
})
