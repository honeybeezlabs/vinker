<script setup lang="ts">
// Progress toward the test as an instrument gauge: a 180° dial with ticks, a yellow arc,
// and a needle that sweeps up from zero on first paint. The number counts up with it.
// `dark` draws it for an instrument panel; otherwise it sits on a light card.
// The dial is an instrument, so like a real speedometer it sweeps left to right in every language;
// the SVG has no text and nothing in it reads the page direction.
import { computed, onMounted, ref } from 'vue'
import { useCountUp } from '@/composables/useCountUp'
import { t } from '@/i18n'

const props = withDefaults(defineProps<{ value: number; target: number; size?: number; stroke?: number; label?: string; dark?: boolean }>(), {
  size: 112, stroke: 10, label: undefined, dark: false,
})

// Half a dial: the needle never drops below its hub, so the readout underneath stays clear.
const SWEEP = 180
const START = -90 // degrees from straight up
const pct = computed(() => Math.min(1, props.target > 0 ? props.value / props.target : 0))
const r = computed(() => props.size / 2 - props.stroke / 2 - 2)
const c = computed(() => props.size / 2)
const len = computed(() => (2 * Math.PI * r.value * SWEEP) / 360)

const point = (deg: number, radius: number) => {
  const a = ((deg - 90) * Math.PI) / 180
  return [c.value + radius * Math.cos(a), c.value + radius * Math.sin(a)] as const
}
const arc = computed(() => {
  const [x1, y1] = point(START, r.value)
  const [x2, y2] = point(START + SWEEP, r.value)
  return `M ${x1} ${y1} A ${r.value} ${r.value} 0 0 1 ${x2} ${y2}`
})
// Ticks every tenth of the way; the long ones at quarter marks.
const ticks = computed(() => Array.from({ length: 11 }, (_, i) => {
  const deg = START + (SWEEP * i) / 10
  const long = i % 5 === 0
  const [x1, y1] = point(deg, r.value - props.stroke / 2 - 3)
  const [x2, y2] = point(deg, r.value - props.stroke / 2 - (long ? 9 : 6))
  return { x1, y1, x2, y2, long }
}))

const drawn = ref(false)
onMounted(() => requestAnimationFrame(() => (drawn.value = true)))
const angle = computed(() => START + SWEEP * (drawn.value ? pct.value : 0))
const shown = useCountUp(() => props.value, 1200)
const done = computed(() => props.value >= props.target && props.target > 0)
</script>

<template>
  <div class="relative grid place-items-center" :style="{ width: `${size}px`, height: `${size * 0.8}px` }" role="img" :aria-label="t('ui.gaugeAria', { value, target })">
    <svg :width="size" :height="size" :viewBox="`0 0 ${size} ${size}`" class="absolute inset-x-0 top-0 overflow-visible">
      <path :d="arc" fill="none" :stroke="dark ? 'rgb(255 255 255 / 0.12)' : 'var(--color-paper-2)'" :stroke-width="stroke" stroke-linecap="round" />
      <path
        :d="arc" fill="none" :stroke="done ? 'var(--color-brand)' : '#ffd43b'" :stroke-width="stroke" stroke-linecap="round"
        :stroke-dasharray="len" :stroke-dashoffset="drawn ? len * (1 - pct) : len" class="fill-arc"
      />
      <line v-for="(tk, i) in ticks" :key="i" :x1="tk.x1" :y1="tk.y1" :x2="tk.x2" :y2="tk.y2" :stroke="dark ? 'rgb(255 255 255 / 0.35)' : 'var(--color-line-2)'" :stroke-width="tk.long ? 2 : 1.25" stroke-linecap="round" />
      <g class="needle" :style="{ transform: `rotate(${angle}deg)`, transformOrigin: `${c}px ${c}px` }">
        <line :x1="c" :y1="c" :x2="c" :y2="c - r + stroke + 4" :stroke="dark ? '#fff' : 'var(--color-ink)'" stroke-width="2.5" stroke-linecap="round" />
      </g>
      <circle :cx="c" :cy="c" :r="size * 0.045 + 2" :fill="dark ? '#fff' : 'var(--color-ink)'" />
    </svg>
    <!-- the readout sits in the dial's open bottom, clear of the needle hub -->
    <div class="absolute inset-x-0 text-center" :style="{ top: `${c + size * 0.06 + 3}px` }">
      <div v-if="target > 0" class="num font-bold leading-none" dir="ltr" :style="{ fontSize: `${Math.max(15, size * 0.17)}px` }">{{ shown }}<span class="font-medium opacity-45">/{{ target }}</span></div>
      <div v-else class="num font-bold leading-none opacity-60" :style="{ fontSize: `${Math.max(15, size * 0.17)}px` }">—</div>
      <div v-if="label" class="mt-0.5 text-[0.6875rem] font-semibold opacity-60">{{ label }}</div>
    </div>
  </div>
</template>

<style scoped>
.fill-arc { transition: stroke-dashoffset 1.2s var(--ease-out-soft) 150ms, stroke 300ms; }
.needle { transition: transform 1.2s var(--ease-spring) 150ms; }
@media (prefers-reduced-motion: reduce) { .fill-arc, .needle { transition: none; } }
</style>
