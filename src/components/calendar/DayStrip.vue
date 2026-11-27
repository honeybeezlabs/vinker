<script setup lang="ts">
// Horizontal days. The chosen one is an asphalt pill; days with lessons carry a plate dot.
import { nextTick, ref, watch } from 'vue'
import { WEEKDAYS_SHORT, dayOfMonth, israelDateTime, todayKey, weekdayOf } from '@/lib/time'
import { haptics } from '@/composables/useHaptics'
import { t } from '@/i18n'

const props = defineProps<{ days: string[]; disabled?: (key: string) => boolean; dots?: Record<string, number> }>()
const model = defineModel<string>({ required: true })
const scroller = ref<HTMLElement | null>(null)

function select(key: string) {
  if (props.disabled?.(key) || key === model.value) return
  haptics.tap()
  model.value = key
}

watch(model, async (key) => {
  await nextTick()
  scroller.value?.querySelector<HTMLElement>(`[data-key="${key}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
}, { immediate: true })

const today = todayKey()
</script>

<template>
  <div ref="scroller" class="-mx-5 flex snap-x gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none] [contain:inline-size]" role="listbox" :aria-label="t('calendar.pickDay')">
    <button
      v-for="key in days" :key="key" type="button" :data-key="key" role="option"
      :aria-selected="key === model" :disabled="disabled?.(key)"
      class="day flex w-[3.5rem] shrink-0 snap-center flex-col items-center gap-0.5 rounded-[1.1rem] border-[1.5px] py-2.5"
      :class="[
        key === model ? 'border-asphalt bg-asphalt text-white shadow-ink' : 'border-line bg-surface text-ink',
        disabled?.(key) ? 'opacity-35' : '',
      ]"
      @click="select(key)"
    >
      <span class="text-[0.6875rem] font-bold" :class="key === model ? 'text-white/70' : 'text-muted'">{{ WEEKDAYS_SHORT[weekdayOf(israelDateTime(key, '12:00'))] }}</span>
      <span class="num text-lg font-bold leading-none">{{ dayOfMonth(israelDateTime(key, '12:00')) }}</span>
      <span v-if="key === today" class="text-[0.5625rem] font-bold" :class="key === model ? 'text-plate' : 'text-brand'">{{ t('common.today') }}</span>
      <span v-else-if="dots && dots[key]" class="mt-0.5 h-1.5 w-1.5 rounded-full" :class="key === model ? 'bg-plate' : 'bg-brand'" />
      <span v-else class="mt-0.5 h-1.5 w-1.5" />
    </button>
  </div>
</template>

<style scoped>
.day { transition: transform var(--dur-fast) var(--ease-spring), background-color var(--dur), color var(--dur), border-color var(--dur), box-shadow var(--dur); }
.day:not(:disabled):hover { transform: translateY(-1px); }
.day:not(:disabled):active { transform: scale(0.94); }
.day[aria-selected='true'] { transform: scale(1.06); }
@media (prefers-reduced-motion: reduce) { .day { transition: none; } }
</style>
