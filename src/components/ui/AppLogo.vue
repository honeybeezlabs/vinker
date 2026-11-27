<script setup lang="ts">
// The mark: a dashboard's pair of turn indicators with the start-side one lit. Every vehicle has
// a blinker, whatever its licence class. With `draw`, the indicator signals three times in a real
// blinker rhythm (about 0.35s on, 0.35s off) and then rests lit. A parent may shift the start
// through the `--blink-delay` custom property. Reduced motion: lit, still.
import { useId } from 'vue'
import { t } from '@/i18n'

withDefaults(defineProps<{ size?: number; draw?: boolean; wordmark?: boolean; tone?: 'ink' | 'light' }>(), {
  size: 40,
  draw: false,
  wordmark: false,
  tone: 'ink',
})

const glowId = `winker-glow-${useId()}`
const START = 'M6 32 24 14V25H30V39H24V50Z'
const END = 'M58 32 40 14V25H34V39H40V50Z'
</script>

<template>
  <span class="inline-flex items-center gap-2.5">
    <svg
      :width="size" :height="size" viewBox="0 0 64 64" class="shrink-0"
      :role="wordmark ? undefined : 'img'"
      :aria-label="wordmark ? undefined : t('common.appName')"
      :aria-hidden="wordmark ? 'true' : undefined"
    >
      <defs>
        <radialGradient :id="glowId" cx="17" cy="32" r="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#FFD43B" stop-opacity="0.3" />
          <stop offset="1" stop-color="#FFD43B" stop-opacity="0" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="#0F1218" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="14.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.08" />
      <path :d="START" fill="#3A3F48" stroke="#3A3F48" stroke-width="2" stroke-linejoin="round" />
      <path :d="END" fill="#3A3F48" stroke="#3A3F48" stroke-width="2" stroke-linejoin="round" />
      <g :class="{ blink: draw }">
        <rect width="64" height="64" rx="15" :fill="`url(#${glowId})`" />
        <path :d="START" fill="#FFD43B" stroke="#FFD43B" stroke-width="2" stroke-linejoin="round" />
      </g>
    </svg>
    <span v-if="wordmark" class="text-[1.625rem] font-bold leading-none tracking-tight" :class="tone === 'light' ? 'text-white' : 'text-ink'">{{ t('common.appName') }}</span>
  </span>
</template>

<style scoped>
/* Off → on → off, 0.7s a cycle, with the short ramp of a warm lamp. Ends lit (the base state). */
.blink { animation: blink 700ms linear var(--blink-delay, 350ms) 3 backwards; }
@keyframes blink {
  0% { opacity: 0; }
  7% { opacity: 1; }
  50% { opacity: 1; }
  57% { opacity: 0; }
  100% { opacity: 0; }
}
@media (prefers-reduced-motion: reduce) { .blink { animation: none; } }
</style>
