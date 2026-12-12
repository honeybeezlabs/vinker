<script setup lang="ts">
// The instructor's business card: a real card's proportions in the page's look. The front carries
// the portrait, the name, the licence classes and how to reach them; tap it and it flips to a QR code
// of the page. The same card is the builder's live preview, filling in as the instructor answers.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Phone } from '@lucide/vue'
import { t } from '@/i18n'
import { encodeQr, qrPath } from '@/lib/qr'
import { formatIsraeliPhone } from '@/lib/phone'
import { CATEGORY_KEYS } from '@/lib/domain'
import type { PageTemplate } from '@/lib/publicPage'

const props = withDefaults(defineProps<{
  name: string
  businessName?: string | null
  tagline?: string | null
  photoUrl?: string | null
  categories?: string[]
  phone?: string | null
  url: string
  template: PageTemplate
  flippable?: boolean
  compact?: boolean
}>(), { businessName: null, tagline: null, photoUrl: null, categories: () => [], phone: null, flippable: true, compact: false })

const flipped = ref(false)
const ORDER = CATEGORY_KEYS as readonly string[]
const classes = computed(() => [...props.categories].filter((c) => ORDER.includes(c)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).slice(0, 5))
const code = (c: string) => (c === 'CE' ? 'C+E' : c)
const initials = computed(() => props.name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0] ?? '').join('') || '·')
const display = computed(() => props.url.replace(/^https?:\/\//, ''))
const qr = computed(() => {
  try { const q = encodeQr(props.url); return { d: qrPath(q, 0), size: q.size } } catch { return null }
})
function flip() { if (props.flippable) flipped.value = !flipped.value }

// The card tilts toward the finger (or the mouse), and with the phone itself where the browser
// reports its angle without asking. A glare follows. Off with reduced motion.
const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const tilt = ref({ rx: 0, ry: 0, gx: 50, gy: 30, on: false })
function onMove(e: PointerEvent) {
  if (reduced) return
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width
  const y = (e.clientY - r.top) / r.height
  tilt.value = { rx: (0.5 - y) * 14, ry: (x - 0.5) * 18, gx: x * 100, gy: y * 100, on: true }
}
function onLeave() { tilt.value = { rx: 0, ry: 0, gx: 50, gy: 30, on: false } }
function onOrient(e: DeviceOrientationEvent) {
  if (tilt.value.on || e.beta == null || e.gamma == null) return
  const ry = Math.max(-1, Math.min(1, e.gamma / 30))
  const rx = Math.max(-1, Math.min(1, (e.beta - 45) / 30))
  tilt.value = { rx: -rx * 8, ry: ry * 10, gx: 50 + ry * 40, gy: 40 + rx * 30, on: false }
}
const needsPermission = typeof DeviceOrientationEvent !== 'undefined' && 'requestPermission' in DeviceOrientationEvent
onMounted(() => { if (!reduced && !props.compact && !needsPermission) window.addEventListener('deviceorientation', onOrient) })
onUnmounted(() => window.removeEventListener('deviceorientation', onOrient))
const tiltStyle = computed(() => ({ '--rx': `${tilt.value.rx}deg`, '--ry': `${tilt.value.ry}deg`, '--gx': `${tilt.value.gx}%`, '--gy': `${tilt.value.gy}%` }))
</script>

<template>
  <div class="biz-card-wrap" :class="[`tpl-${template}`, { compact }]">
    <div class="tilt" :class="{ live: tilt.on }" :style="tiltStyle" @pointermove="onMove" @pointerleave="onLeave">
    <button
      type="button" class="biz-card" :class="{ flipped }" :disabled="!flippable" :aria-pressed="flippable ? flipped : undefined"
      :aria-label="flippable ? t('biz.cardHint') : t('biz.card')" data-testid="biz-card" @click="flip"
    >
      <span class="face front">
        <span class="lane" aria-hidden="true" />
        <span class="top">
          <span class="portrait" aria-hidden="true">
            <img v-if="photoUrl" :src="photoUrl" alt="" />
            <span v-else>{{ initials }}</span>
          </span>
          <span class="who">
            <span v-if="businessName" class="biz truncate">{{ businessName }}</span>
            <span class="name clamp-2" data-testid="biz-card-name">{{ name || '…' }}</span>
          </span>
        </span>
        <span v-if="tagline" class="tagline clamp-2">{{ tagline }}</span>
        <span class="bottom">
          <span v-if="classes.length" class="codes" dir="ltr">
            <span v-for="c in classes" :key="c" class="code num">{{ code(c) }}</span>
          </span>
          <span class="reach" dir="ltr">
            <span v-if="phone" class="num inline-flex items-center gap-1"><Phone :size="11" aria-hidden="true" />{{ formatIsraeliPhone(phone) }}</span>
            <span class="url">{{ display }}</span>
          </span>
        </span>
      </span>
      <span class="face back" aria-hidden="true">
        <svg v-if="qr" class="qr" :viewBox="`0 0 ${qr.size} ${qr.size}`" shape-rendering="crispEdges"><path :d="qr.d" fill="currentColor" /></svg>
        <span class="scan">{{ t('biz.cardBack') }}</span>
        <span class="url" dir="ltr">{{ display }}</span>
      </span>
    </button>
    <span class="glare" aria-hidden="true" />
    </div>
  </div>
</template>

<style scoped>
.biz-card-wrap { perspective: 1100px; }
.tilt { position: relative; transform-style: preserve-3d; transform: rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg)); transition: transform 600ms var(--ease-out-soft); border-radius: 1.125rem; }
.tilt.live { transition: transform 80ms linear; }
.glare { position: absolute; inset: 0; border-radius: inherit; pointer-events: none; mix-blend-mode: soft-light; background: radial-gradient(circle at var(--gx, 50%) var(--gy, 30%), rgb(255 255 255 / 0.55), transparent 55%); transform: translateZ(1px); }
.biz-card {
  position: relative; display: block; width: 100%; aspect-ratio: 1.6; border-radius: 1.125rem; text-align: start;
  transform-style: preserve-3d; transition: transform 700ms var(--ease-out-soft);
  cursor: pointer;
}
.biz-card:disabled { cursor: default; }
.biz-card:not(:disabled):hover { transform: translateY(-3px); }
.biz-card.flipped, .biz-card.flipped:hover { transform: rotateY(180deg); }
[dir='rtl'] .biz-card.flipped, [dir='rtl'] .biz-card.flipped:hover { transform: rotateY(-180deg); }
.biz-card:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }

.face {
  position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden;
  padding: 1.1rem 1.15rem; border-radius: inherit; backface-visibility: hidden; -webkit-backface-visibility: hidden;
  background: var(--h-bg); color: var(--h-ink);
  box-shadow: 0 24px 48px -24px rgb(11 13 18 / 0.55), inset 0 0 0 1px var(--h-line);
}
.face::after { /* a soft sheen that slides on hover */
  content: ''; position: absolute; inset: -40%; pointer-events: none;
  background: linear-gradient(115deg, transparent 40%, rgb(255 255 255 / 0.16) 50%, transparent 60%);
  transform: translateX(-60%); transition: transform 900ms var(--ease-out-soft);
}
.biz-card:not(:disabled):hover .face::after { transform: translateX(60%); }
.back { transform: rotateY(180deg); align-items: center; justify-content: center; gap: 0.45rem; text-align: center; }
.lane { position: absolute; inset-inline: 1.15rem; top: 0; height: 3px; background: repeating-linear-gradient(90deg, var(--accent) 0 14px, transparent 14px 24px); opacity: 0.9; }

.top { display: flex; align-items: center; gap: 0.8rem; min-width: 0; }
.portrait {
  display: grid; place-items: center; flex-shrink: 0; width: 3.4rem; aspect-ratio: 1; overflow: hidden; border-radius: 26%;
  background: var(--accent); color: var(--accent-ink); font-size: 1.3rem; font-weight: 800; letter-spacing: -0.03em;
  box-shadow: 0 0 0 2px var(--h-line), 0 10px 20px -10px var(--accent-glow);
}
.portrait img { width: 100%; height: 100%; object-fit: cover; }
.who { display: grid; min-width: 0; }
.biz { font-size: 0.72rem; font-weight: 700; color: var(--accent); }
.tpl-paper .biz { color: var(--color-brand); }
.name { font-size: 1.3rem; font-weight: 800; line-height: 1.1; letter-spacing: -0.02em; }

.tagline { font-size: 0.8rem; line-height: 1.3; color: var(--h-muted); }
.bottom { display: flex; align-items: flex-end; justify-content: space-between; gap: 0.6rem; }
.codes { display: flex; flex-wrap: wrap; gap: 0.25rem; }
.code { min-width: 1.7rem; padding: 0.15rem 0.35rem; border-radius: 0.4rem; text-align: center; font-size: 0.72rem; font-weight: 800; background: var(--h-chip); box-shadow: inset 0 0 0 1px var(--h-line); }
.reach { display: grid; justify-items: end; gap: 0.1rem; font-size: 0.7rem; font-weight: 600; color: var(--h-muted); }
.url { font-weight: 700; color: var(--h-ink); overflow-wrap: anywhere; }

.qr { width: 42%; aspect-ratio: 1; padding: 0.45rem; border-radius: 0.6rem; background: #fff; color: #0b0d12; }
.scan { font-size: 0.78rem; font-weight: 700; }
.back .url { font-size: 0.72rem; color: var(--h-muted); }

.compact .face { padding: 0.85rem 0.95rem; }
.compact .portrait { width: 2.8rem; font-size: 1.05rem; }
.compact .name { font-size: 1.1rem; }

@media (prefers-reduced-motion: reduce) {
  .biz-card, .face::after, .tilt { transition: none; }
  .tilt { transform: none; }
  .glare { display: none; }
  .biz-card:not(:disabled):hover { transform: none; }
}
</style>
