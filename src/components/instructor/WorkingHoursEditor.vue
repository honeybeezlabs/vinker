<script setup lang="ts">
// Seven rows; a day is either off, or on with a start and end time.
import { t } from '@/i18n'
import { WEEKDAYS_LONG } from '@/lib/time'

export interface DayHours { weekday: number; on: boolean; start: string; end: string }
const model = defineModel<DayHours[]>({ required: true })

function toggle(d: DayHours) { d.on = !d.on }
</script>

<template>
  <div class="card divide-y divide-line">
    <div v-for="d in model" :key="d.weekday" class="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
      <button type="button" role="switch" :aria-checked="d.on" class="relative h-7 w-12 shrink-0 rounded-full transition-colors" :class="d.on ? 'bg-brand' : 'bg-line-2'" :aria-label="t('settings.hours.dayToggle', { day: WEEKDAYS_LONG[d.weekday] })" @click="toggle(d)">
        <span class="absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all" :class="d.on ? 'end-1' : 'end-6'" />
      </button>
      <span class="min-w-14 font-semibold capitalize" :class="d.on ? '' : 'text-muted'">{{ WEEKDAYS_LONG[d.weekday] }}</span>
      <div v-if="d.on" class="ms-auto flex items-center gap-2" dir="ltr">
        <input v-model="d.start" type="time" step="900" class="input h-10 w-[4.75rem] px-2 text-center" :aria-label="t('settings.hours.start')" />
        <span class="text-muted">–</span>
        <input v-model="d.end" type="time" step="900" class="input h-10 w-[4.75rem] px-2 text-center" :aria-label="t('settings.hours.end')" />
      </div>
      <span v-else class="ms-auto text-sm text-muted">{{ t('settings.hours.dayOff') }}</span>
    </div>
  </div>
</template>
