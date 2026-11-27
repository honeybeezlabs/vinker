<script setup lang="ts">
// An empty list is a quiet road: a short stretch of asphalt with a parked learner vehicle,
// then a sentence and, when there is one, the action that fills it.
// The vehicle drives in the reading direction: drawn for right-to-left, mirrored by `dir-icon` in LTR.
defineProps<{ title: string; text?: string }>()
</script>

<template>
  <div class="fade-up flex flex-col items-center px-4 py-10 text-center">
    <svg width="168" height="64" viewBox="0 0 168 64" aria-hidden="true" class="dir-icon mb-4">
      <rect x="0" y="22" width="168" height="34" rx="17" fill="var(--color-paper-2)" />
      <path d="M14 39 H 154" stroke="var(--color-line-2)" stroke-width="2.5" stroke-dasharray="10 9" stroke-linecap="round" />
      <g class="car">
        <rect x="64" y="28" width="40" height="22" rx="7" fill="var(--color-ink)" />
        <rect x="68" y="31" width="7" height="16" rx="2" fill="#8fb6d8" />
        <rect x="93" y="31" width="6" height="16" rx="2" fill="#8fb6d8" />
        <rect x="79" y="33" width="10" height="12" rx="1.5" fill="#ffd43b" />
      </g>
    </svg>
    <p class="text-lg font-bold leading-snug">{{ title }}</p>
    <p v-if="text" class="mt-1 max-w-xs text-sm leading-relaxed text-muted">{{ text }}</p>
    <div v-if="$slots.default" class="mt-4"><slot /></div>
  </div>
</template>

<style scoped>
.car { animation: roll 900ms var(--ease-out-soft) both; }
@keyframes roll { from { transform: translateX(40px); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .car { animation: none; } }
</style>
