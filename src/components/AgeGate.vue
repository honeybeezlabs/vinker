<script setup lang="ts">
// The legal age for the test, from the ministry's rules, and when this student reaches it.
import { computed } from 'vue'
import { CalendarClock, CheckCircle2 } from '@lucide/vue'
import { t } from '@/i18n'
import { formatDateKey, ministryAge } from '@/lib/grades'
import { todayKey } from '@/lib/time'

const props = defineProps<{ minAge: number | null; reachedOn: string | null }>()
const reached = computed(() => !!props.reachedOn && props.reachedOn <= todayKey())
</script>

<template>
  <div v-if="minAge" class="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3" data-testid="age-gate">
    <component :is="reached ? CheckCircle2 : CalendarClock" :size="20" class="shrink-0" :class="reached ? 'text-brand' : 'text-amber'" />
    <p class="min-w-0 flex-1 text-sm leading-snug">
      <span class="font-bold">{{ t('grades.age.title', { age: ministryAge(minAge) }) }}</span>
      <span class="block text-muted">
        <template v-if="!reachedOn">{{ t('grades.age.noBirth') }}</template>
        <template v-else-if="reached">{{ t('grades.age.reached', { date: formatDateKey(reachedOn) }) }}</template>
        <template v-else>{{ t('grades.age.reachOn', { date: formatDateKey(reachedOn) }) }}</template>
      </span>
    </p>
  </div>
</template>
