<script setup lang="ts">
// A signature pad. Pointer events cover finger, stylus and mouse; strokes are smoothed with
// quadratic curves through the midpoints, kept as points so a resize or rotation redraws them
// sharply at any device pixel ratio. `toPng()` returns a PNG trimmed to the ink.
import { onMounted, onUnmounted, ref, useId } from 'vue'
import { Eraser } from '@lucide/vue'
import { t } from '@/i18n'

const props = withDefaults(defineProps<{ label?: string; height?: number }>(), { label: '', height: 200 })
const emit = defineEmits<{ change: [empty: boolean] }>()

type Pt = { x: number; y: number }
const INK = '#0b0d12'
const WIDTH = 2.6
const MAX_EXPORT = 900 // px on the long side: sharp enough to print, small enough to store

const wrap = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const empty = ref(true)
const hintId = useId()
const strokes: Pt[][] = []
let current: Pt[] | null = null
let ctx: CanvasRenderingContext2D | null = null
let dpr = 1
let ro: ResizeObserver | null = null

function setup() {
  const c = canvas.value
  const w = wrap.value
  if (!c || !w) return
  dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1))
  const width = w.clientWidth
  c.width = Math.round(width * dpr)
  c.height = Math.round(props.height * dpr)
  c.style.width = `${width}px`
  c.style.height = `${props.height}px`
  ctx = c.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = INK
  ctx.fillStyle = INK
  ctx.lineWidth = WIDTH
  redraw()
}

function drawStroke(pts: Pt[]) {
  if (!ctx || !pts.length) return
  const first = pts[0]!
  if (pts.length === 1) {
    ctx.beginPath()
    ctx.arc(first.x, first.y, WIDTH / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  ctx.beginPath()
  ctx.moveTo(first.x, first.y)
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]!
    const n = pts[i + 1]!
    ctx.quadraticCurveTo(p.x, p.y, (p.x + n.x) / 2, (p.y + n.y) / 2)
  }
  const last = pts[pts.length - 1]!
  ctx.lineTo(last.x, last.y)
  ctx.stroke()
}

function redraw() {
  const c = canvas.value
  if (!ctx || !c) return
  ctx.clearRect(0, 0, c.width / dpr, c.height / dpr)
  for (const s of strokes) drawStroke(s)
  if (current) drawStroke(current)
}

function point(e: PointerEvent): Pt {
  const r = canvas.value!.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}

function onDown(e: PointerEvent) {
  if (e.button !== 0 && e.pointerType === 'mouse') return
  e.preventDefault()
  canvas.value?.setPointerCapture(e.pointerId)
  current = [point(e)]
  redraw()
}
function onMove(e: PointerEvent) {
  if (!current) return
  e.preventDefault()
  const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : []
  for (const ev of events.length ? events : [e]) {
    const p = point(ev)
    const last = current[current.length - 1]!
    if (Math.hypot(p.x - last.x, p.y - last.y) >= 1.2) current.push(p)
  }
  redraw()
}
function onUp() {
  if (!current) return
  strokes.push(current)
  current = null
  redraw()
  if (empty.value) { empty.value = false; emit('change', false) }
}

function clear() {
  strokes.length = 0
  current = null
  redraw()
  if (!empty.value) { empty.value = true; emit('change', true) }
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Delete' || e.key === 'Backspace' || e.key === 'Escape') {
    if (!empty.value) { e.preventDefault(); clear() }
  }
}

/** PNG of the ink only, with a small margin; null when nothing was drawn. */
function toPng(): string | null {
  const c = canvas.value
  if (!c || !strokes.length) return null
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const s of strokes) for (const p of s) {
    minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y)
  }
  const pad = WIDTH * 2 + 6
  const cssW = c.width / dpr
  const cssH = c.height / dpr
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad)
  maxX = Math.min(cssW, maxX + pad); maxY = Math.min(cssH, maxY + pad)
  const sx = Math.floor(minX * dpr)
  const sy = Math.floor(minY * dpr)
  const sw = Math.max(1, Math.ceil((maxX - minX) * dpr))
  const sh = Math.max(1, Math.ceil((maxY - minY) * dpr))
  const scale = Math.min(1, MAX_EXPORT / Math.max(sw, sh))
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(sw * scale))
  out.height = Math.max(1, Math.round(sh * scale))
  const o = out.getContext('2d')
  if (!o) return null
  o.imageSmoothingQuality = 'high'
  o.drawImage(c, sx, sy, sw, sh, 0, 0, out.width, out.height)
  return out.toDataURL('image/png')
}

defineExpose({ clear, toPng, isEmpty: () => empty.value })

onMounted(() => {
  setup()
  let lastWidth = wrap.value?.clientWidth ?? 0
  ro = new ResizeObserver(() => {
    const w = wrap.value?.clientWidth ?? 0
    if (w && w !== lastWidth) { lastWidth = w; setup() }
  })
  if (wrap.value) ro.observe(wrap.value)
})
onUnmounted(() => ro?.disconnect())
</script>

<template>
  <div class="grid gap-2">
    <div ref="wrap" class="pad relative overflow-hidden rounded-[1.25rem] bg-surface" :style="{ height: `${height}px` }">
      <p v-if="empty" class="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-muted" aria-hidden="true">{{ t('docs.pad.placeholder') }}</p>
      <div class="pointer-events-none absolute inset-x-6 bottom-12 flex items-end gap-2" aria-hidden="true">
        <span class="text-lg font-bold leading-none text-line-2">×</span>
        <span class="lane-paper flex-1" />
      </div>
      <canvas
        ref="canvas"
        class="relative block touch-none select-none"
        tabindex="0"
        role="img"
        :aria-label="label || t('docs.pad.label')"
        :aria-describedby="hintId"
        data-testid="signature-pad"
        @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @lostpointercapture="onUp"
        @keydown="onKey"
      />
    </div>
    <div class="flex items-center gap-2">
      <p :id="hintId" class="min-w-0 flex-1 text-xs text-muted">{{ t('docs.pad.keys') }}</p>
      <button type="button" class="btn btn-ghost btn-sm shrink-0" :disabled="empty" data-testid="signature-clear" @click="clear">
        <Eraser :size="16" />{{ t('docs.pad.clear') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.pad { box-shadow: 0 0 0 1.5px var(--color-line-2); transition: box-shadow var(--dur-fast); }
.pad:focus-within { box-shadow: 0 0 0 1.5px var(--color-ink), 0 0 0 5px rgb(11 13 18 / 0.08); }
canvas { outline: none; cursor: crosshair; }
@media (prefers-reduced-motion: reduce) { .pad { transition: none; } }
</style>
