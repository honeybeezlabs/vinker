// Rasterise the SVG mark into the PNG sizes the manifest and iOS need.
import sharp from 'sharp'
import { readFileSync, writeFileSync } from 'node:fs'

const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url))
const out = (name) => new URL(`../public/${name}`, import.meta.url).pathname
/** The tile colour: full-bleed icons fill their square with it, so the tile's corners vanish. */
const TILE = '#0F1218'

const render = (size) => sharp(svg, { density: 72 * Math.ceil(size / 64) }).resize(size, size).png().toBuffer()
const onTile = async (canvas, markSize) =>
  sharp({ create: { width: canvas, height: canvas, channels: 4, background: TILE } })
    .composite([{ input: await render(markSize), gravity: 'centre' }])
    .flatten({ background: TILE })
    .png()
    .toBuffer()

// "any" icons keep the rounded tile with transparent corners.
for (const [name, size] of [['pwa-192.png', 192], ['pwa-512.png', 512]]) {
  writeFileSync(out(name), await render(size))
}

// iOS rounds the icon itself and paints transparent corners black: give it a full square.
writeFileSync(out('apple-touch-icon.png'), await onTile(180, 180))

// Maskable: the indicators' farthest point (the arrow tips, 27 of 64 units from the centre) must
// stay inside the 80% safe circle. At 440px that is 186px, against a safe radius of 205px.
writeFileSync(out('pwa-512-maskable.png'), await onTile(512, 440))
console.log('icons written')
