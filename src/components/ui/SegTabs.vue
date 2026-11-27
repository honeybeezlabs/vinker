<script setup lang="ts" generic="T extends string">
// Segmented tabs with a pill that slides to the chosen one. Scrolls sideways when there are many.
import { computed } from 'vue'
import { haptics } from '@/composables/useHaptics'
import { isRtl } from '@/i18n'

const props = defineProps<{ tabs: Array<{ key: T; label: string; badge?: number | string }>; scroll?: boolean }>()
const model = defineModel<T>({ required: true })
const index = computed(() => Math.max(0, props.tabs.findIndex((t) => t.key === model.value)))
// One tab wide, parked at the inline start inside the 0.25rem padding, and moved by whole tab widths.
// translateX is physical, so the step is negated right-to-left.
const pill = computed(() => ({
  width: `calc((100% - 0.5rem) / ${props.tabs.length})`,
  transform: `translateX(${(isRtl.value ? -100 : 100) * index.value}%)`,
}))

function pick(key: T) {
  if (key !== model.value) { haptics.tap(); model.value = key }
}
</script>

<template>
  <div v-if="scroll" class="grid grid-cols-3 gap-1.5 rounded-[1.25rem] bg-paper-2 p-1.5" role="tablist">
    <button
      v-for="t in tabs" :key="t.key" type="button" role="tab" :aria-selected="model === t.key"
      class="chipTab flex min-h-10 items-center justify-center gap-1.5 rounded-[0.9rem] px-2 text-[0.8125rem] font-semibold leading-tight"
      :class="model === t.key ? 'bg-asphalt text-white shadow-ink' : 'text-ink-2 hover:bg-surface/70'"
      @click="pick(t.key)"
    >
      {{ t.label }}
      <span v-if="t.badge !== undefined && t.badge !== 0" class="num rounded-full px-1.5 text-[0.6875rem]" :class="model === t.key ? 'bg-plate text-ink' : 'bg-surface text-ink-2'">{{ t.badge }}</span>
    </button>
  </div>
  <div v-else class="relative flex rounded-full bg-paper-2 p-1" role="tablist">
    <span class="pill absolute start-1 bottom-1 top-1 rounded-full bg-surface shadow-[0_1px_2px_rgb(11_13_18/0.08),0_4px_10px_-4px_rgb(11_13_18/0.15)]" :style="pill" aria-hidden="true" />
    <button
      v-for="t in tabs" :key="t.key" type="button" role="tab" :aria-selected="model === t.key"
      class="relative z-10 flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-semibold transition-colors"
      :class="model === t.key ? 'text-ink' : 'text-muted'"
      @click="pick(t.key)"
    >
      {{ t.label }}
      <span v-if="t.badge !== undefined && t.badge !== 0" class="num rounded-full bg-plate px-1.5 text-[0.6875rem] text-ink">{{ t.badge }}</span>
    </button>
  </div>
</template>

<style scoped>
.pill { transition: transform 300ms var(--ease-spring), width 300ms var(--ease-spring); }
.chipTab { transition: background-color var(--dur), color var(--dur), transform var(--dur-fast) var(--ease-spring); }
.chipTab:active { transform: scale(0.95); }
@media (prefers-reduced-motion: reduce) { .pill, .chipTab { transition: none; } }
</style>
