// A minimal QR Code encoder for one job: the join-page link on a car sticker.
// Byte mode, error correction level M (about 15% of the code may be dirty or torn), versions 1–6,
// so up to 106 bytes of UTF-8. No dependency. Follows ISO/IEC 18004; the layout steps are the
// classic ones (function patterns, zigzag placement, eight masks scored by the four penalty rules).

export interface QrCode {
  version: number
  size: number
  mask: number
  /** modules[y][x], true = dark. */
  modules: boolean[][]
}

// Level M, per version: error-correction codewords per block, blocks, data codewords per block.
// Every block in versions 1–6 at level M has the same length, so no short/long split is needed.
const SPEC: ReadonlyArray<{ ec: number; blocks: number; data: number }> = [
  { ec: 0, blocks: 0, data: 0 },
  { ec: 10, blocks: 1, data: 16 },
  { ec: 16, blocks: 1, data: 28 },
  { ec: 26, blocks: 1, data: 44 },
  { ec: 18, blocks: 2, data: 32 },
  { ec: 24, blocks: 2, data: 43 },
  { ec: 16, blocks: 4, data: 27 },
]
/** Centre of the single alignment pattern (versions 2–6). */
const ALIGN = [0, 0, 18, 22, 26, 30, 34]
export const QR_MAX_VERSION = 6

/** Bytes a version holds in byte mode at level M: data codewords less the 12-bit header. */
export const qrCapacity = (version: number) => {
  const s = SPEC[version]!
  return s.blocks * s.data - 2
}

// ------------------------------------------------------------ GF(256) and Reed–Solomon

function gfMul(x: number, y: number): number {
  let z = 0
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d)
    z ^= ((y >>> i) & 1) * x
  }
  return z & 0xff
}

/** Generator polynomial of the given degree (leading 1 dropped), highest power first. */
function rsDivisor(degree: number): number[] {
  const result = new Array<number>(degree).fill(0)
  result[degree - 1] = 1
  let root = 1
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j]!, root)
      if (j + 1 < degree) result[j]! ^= result[j + 1]!
    }
    root = gfMul(root, 0x02)
  }
  return result
}

/** The error-correction codewords for a block of data codewords. */
export function rsRemainder(data: readonly number[], degree: number): number[] {
  const divisor = rsDivisor(degree)
  const result = new Array<number>(degree).fill(0)
  for (const b of data) {
    const factor = b ^ result.shift()!
    result.push(0)
    for (let i = 0; i < degree; i++) result[i]! ^= gfMul(divisor[i]!, factor)
  }
  return result
}

// ------------------------------------------------------------------- data codewords

function dataCodewords(bytes: Uint8Array, version: number): number[] {
  const s = SPEC[version]!
  const capacityBits = s.blocks * s.data * 8
  const bits: number[] = []
  const push = (value: number, len: number) => { for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1) }
  push(0b0100, 4) // byte mode
  push(bytes.length, 8) // character count (8 bits in versions 1–9)
  for (const b of bytes) push(b, 8)
  push(0, Math.min(4, capacityBits - bits.length)) // terminator
  while (bits.length % 8) bits.push(0)
  const out: number[] = []
  for (let i = 0; i < bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0))
  for (let pad = 0xec; out.length < s.blocks * s.data; pad ^= 0xec ^ 0x11) out.push(pad)
  return out
}

/** Split into blocks, add each block's error correction, interleave. */
function finalCodewords(data: number[], version: number): number[] {
  const s = SPEC[version]!
  const blocks: number[][] = []
  const ecs: number[][] = []
  for (let b = 0; b < s.blocks; b++) {
    const block = data.slice(b * s.data, (b + 1) * s.data)
    blocks.push(block)
    ecs.push(rsRemainder(block, s.ec))
  }
  const out: number[] = []
  for (let i = 0; i < s.data; i++) for (const block of blocks) out.push(block[i]!)
  for (let i = 0; i < s.ec; i++) for (const ec of ecs) out.push(ec[i]!)
  return out
}

// ------------------------------------------------------------------------- matrix

type Grid = { size: number; modules: boolean[][]; fn: boolean[][] }

function makeGrid(version: number): Grid {
  const size = version * 4 + 17
  const g: Grid = {
    size,
    modules: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)),
    fn: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)),
  }
  const set = (x: number, y: number, dark: boolean) => { g.modules[y]![x] = dark; g.fn[y]![x] = true }

  // Timing patterns.
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) }
  // Finder patterns with their light separators.
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx
        const y = cy + dy
        if (x < 0 || x >= size || y < 0 || y >= size) continue
        const d = Math.max(Math.abs(dx), Math.abs(dy))
        set(x, y, d !== 2 && d !== 4)
      }
    }
  }
  // The one alignment pattern.
  if (version >= 2) {
    const c = ALIGN[version]!
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
  }
  // Reserve the format areas (written for real once the mask is chosen) and the dark module.
  drawFormat(g, 0)
  return g
}

/** Format information: level M (00) + mask, BCH(15,5), XOR 0x5412. Two copies. */
export function formatBits(mask: number): number {
  const data = (0b00 << 3) | mask
  let rem = data
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
  return ((data << 10) | rem) ^ 0x5412
}

function drawFormat(g: Grid, mask: number) {
  const bits = formatBits(mask)
  const bit = (i: number) => ((bits >>> i) & 1) !== 0
  const set = (x: number, y: number, dark: boolean) => { g.modules[y]![x] = dark; g.fn[y]![x] = true }
  const n = g.size
  for (let i = 0; i <= 5; i++) set(8, i, bit(i))
  set(8, 7, bit(6))
  set(8, 8, bit(7))
  set(7, 8, bit(8))
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i))
  for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i))
  for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i))
  set(8, n - 8, true)
}

/** Data bits in the two-column zigzag, from the bottom-right corner, skipping function modules. */
function placeCodewords(g: Grid, codewords: number[]) {
  const n = g.size
  let i = 0
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < n; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j
        const upward = ((right + 1) & 2) === 0
        const y = upward ? n - 1 - vert : vert
        if (g.fn[y]![x] || i >= codewords.length * 8) continue
        g.modules[y]![x] = ((codewords[i >>> 3]! >>> (7 - (i & 7))) & 1) !== 0
        i++
      }
    }
  }
}

export const MASKS: ReadonlyArray<(x: number, y: number) => boolean> = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
]

function applyMask(g: Grid, mask: number) {
  const m = MASKS[mask]!
  for (let y = 0; y < g.size; y++) for (let x = 0; x < g.size; x++) if (!g.fn[y]![x] && m(x, y)) g.modules[y]![x] = !g.modules[y]![x]
}

/** The four penalty rules of the standard; the lowest score is the easiest to scan. */
function penalty(modules: boolean[][]): number {
  const n = modules.length
  let score = 0
  const at = (x: number, y: number, horizontal: boolean) => (horizontal ? modules[y]![x]! : modules[x]![y]!)
  const finderLike = [true, false, true, true, true, false, true]
  for (const horizontal of [true, false]) {
    for (let y = 0; y < n; y++) {
      // Rule 1: five or more of a colour in a row.
      let run = 1
      for (let x = 1; x <= n; x++) {
        if (x < n && at(x, y, horizontal) === at(x - 1, y, horizontal)) { run++; continue }
        if (run >= 5) score += 3 + (run - 5)
        run = 1
      }
      // Rule 3: a finder-like 1:1:3:1:1 with four light modules on one side.
      for (let x = 0; x + 7 <= n; x++) {
        if (!finderLike.every((d, k) => at(x + k, y, horizontal) === d)) continue
        const lightBefore = x >= 4 && [1, 2, 3, 4].every((k) => !at(x - k, y, horizontal))
        const lightAfter = x + 11 <= n && [7, 8, 9, 10].every((k) => !at(x + k, y, horizontal))
        if (lightBefore || lightAfter) score += 40
      }
    }
  }
  // Rule 2: 2×2 blocks of one colour.
  for (let y = 0; y < n - 1; y++) {
    for (let x = 0; x < n - 1; x++) {
      const c = modules[y]![x]
      if (c === modules[y]![x + 1] && c === modules[y + 1]![x] && c === modules[y + 1]![x + 1]) score += 3
    }
  }
  // Rule 4: balance of dark and light.
  let dark = 0
  for (const row of modules) for (const c of row) if (c) dark++
  score += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10
  return score
}

/** Encode text (UTF-8) as a QR code. Throws `hege:qr_too_long` past version 6. */
export function encodeQr(text: string, opts: { mask?: number; minVersion?: number } = {}): QrCode {
  const bytes = new TextEncoder().encode(text)
  let version = Math.max(1, opts.minVersion ?? 1)
  while (version <= QR_MAX_VERSION && bytes.length > qrCapacity(version)) version++
  if (version > QR_MAX_VERSION) throw new Error('hege:qr_too_long')

  const codewords = finalCodewords(dataCodewords(bytes, version), version)
  const base = makeGrid(version)
  placeCodewords(base, codewords)

  let best: { mask: number; modules: boolean[][]; score: number } | null = null
  const candidates = opts.mask === undefined ? [0, 1, 2, 3, 4, 5, 6, 7] : [opts.mask]
  for (const mask of candidates) {
    const g: Grid = { size: base.size, modules: base.modules.map((r) => [...r]), fn: base.fn }
    applyMask(g, mask)
    drawFormat(g, mask)
    const score = penalty(g.modules)
    if (!best || score < best.score) best = { mask, modules: g.modules, score }
  }
  return { version, size: base.size, mask: best!.mask, modules: best!.modules }
}

// ------------------------------------------------------------------------ drawing

/** One SVG path for the dark modules, merged into horizontal runs, offset by the quiet zone. */
export function qrPath(qr: QrCode, margin = 4): string {
  const parts: string[] = []
  for (let y = 0; y < qr.size; y++) {
    let x = 0
    while (x < qr.size) {
      if (!qr.modules[y]![x]) { x++; continue }
      const start = x
      while (x < qr.size && qr.modules[y]![x]) x++
      parts.push(`M${start + margin} ${y + margin}h${x - start}v1h-${x - start}z`)
    }
  }
  return parts.join('')
}

/** A standalone SVG document (quiet zone of four modules included). */
export function qrSvg(qr: QrCode, opts: { margin?: number; dark?: string; light?: string; title?: string } = {}): string {
  const margin = opts.margin ?? 4
  const dim = qr.size + margin * 2
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges">`,
    opts.title ? `<title>${esc(opts.title)}</title>` : '',
    `<rect width="${dim}" height="${dim}" fill="${opts.light ?? '#ffffff'}"/>`,
    `<path d="${qrPath(qr, margin)}" fill="${opts.dark ?? '#000000'}"/>`,
    '</svg>',
  ].join('')
}
