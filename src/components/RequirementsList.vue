<script setup lang="ts">
// The road to the test as checkpoints. The instructor ticks the dated ones;
// lessons, the internal test and the grade (seniority on a previous licence) tick themselves.
// The student sees the same list, read-only.
import { CheckCircle2, Circle } from '@lucide/vue'
import { REQUIREMENTS, type RequirementKey } from '@/lib/domain'
import { formatDate, todayKey } from '@/lib/time'
import { t } from '@/i18n'
import { haptics } from '@/composables/useHaptics'

const props = defineProps<{
  items: Array<{ key: RequirementKey; done: boolean; date: string | null }>
  lessonsDone: number
  target: number
  editable?: boolean
  busyKey?: string | null
}>()
const emit = defineEmits<{ toggle: [key: RequirementKey, date: string | null] }>()

function toggle(item: { key: RequirementKey; done: boolean }) {
  if (!props.editable || !REQUIREMENTS[item.key].column) return
  haptics.tap()
  emit('toggle', item.key, item.done ? null : todayKey())
}
const detail = (item: { key: RequirementKey; done: boolean; date: string | null }) => {
  if (item.key === 'lessons') return t('grades.req.lessonsOf', { done: props.lessonsDone, target: props.target })
  if (item.done && item.date) return formatDate(item.date)
  return REQUIREMENTS[item.key].hint
}
</script>

<template>
  <ul class="card overflow-hidden">
    <li v-for="item in items" :key="item.key">
      <component
        :is="editable && REQUIREMENTS[item.key].column ? 'button' : 'div'"
        :type="editable && REQUIREMENTS[item.key].column ? 'button' : undefined"
        class="row w-full text-start"
        :class="{ 'opacity-60': busyKey === item.key }"
        :aria-pressed="editable && REQUIREMENTS[item.key].column ? item.done : undefined"
        :data-testid="`req-${item.key}`"
        @click="toggle(item)"
      >
        <span class="check grid h-7 w-7 shrink-0 place-items-center rounded-full" :class="item.done ? 'bg-plate text-ink done' : 'text-line-2'">
          <CheckCircle2 v-if="item.done" :size="20" :stroke-width="2.6" />
          <Circle v-else :size="22" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block font-bold" :class="item.done ? '' : 'text-ink-2'">{{ REQUIREMENTS[item.key].title }}</span>
          <input
            v-if="editable && item.done && REQUIREMENTS[item.key].column" type="date" class="date-inline num text-sm text-muted" :value="item.date ?? ''" :aria-label="t('grades.req.dateOf', { title: REQUIREMENTS[item.key].title })"
            @click.stop @change="emit('toggle', item.key, ($event.target as HTMLInputElement).value || null)"
          />
          <span v-else class="clamp-2 text-sm text-muted">{{ detail(item) }}</span>
        </span>
        <span v-if="editable && !REQUIREMENTS[item.key].column" class="tag tag-muted">{{ item.key === 'grade' ? t('grades.req.fromLicences') : t('grades.req.auto') }}</span>
      </component>
    </li>
  </ul>
</template>

<style scoped>
.date-inline { display: block; border: 0; background: transparent; padding: 0; min-height: 0; text-align: start; cursor: pointer; }
.date-inline::-webkit-calendar-picker-indicator { display: none; }
.date-inline:focus { outline: 2px solid var(--color-ink); outline-offset: 2px; border-radius: 4px; }
.check { transition: background-color var(--dur), color var(--dur), transform 320ms var(--ease-spring); }
.check.done { transform: scale(1.08); }
@media (prefers-reduced-motion: reduce) { .check { transition: none; } }
</style>
