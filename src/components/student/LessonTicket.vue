<script setup lang="ts">
// The next lesson as a ticket on asphalt: big time, lane-line perforation, instructor row.
import { Phone, MessageCircle } from '@lucide/vue'
import { t } from '@/i18n'
import { formatDayLong, formatTime, relativeDayLabel } from '@/lib/time'
import { formatIsraeliPhone, telHref, whatsappHref } from '@/lib/phone'
import { useCountdown } from '@/composables/useCountdown'
import type { LessonWithStudent } from '@/lib/api'
import { LESSON_KINDS, type LessonKind } from '@/lib/domain'

const props = defineProps<{ lesson: LessonWithStudent; instructor: { full_name: string; phone: string | null } | null }>()
const emit = defineEmits<{ open: [] }>()
const { label } = useCountdown(() => props.lesson.starts_at)
</script>

<template>
  <section class="ticket relative overflow-hidden rounded-[1.5rem] bg-asphalt text-white" data-testid="next-lesson" style="box-shadow: var(--shadow-ink)">
    <button type="button" class="relative block w-full p-5 text-start" @click="emit('open')">
      <div class="flex items-center justify-between">
        <p class="text-xs font-bold text-white/60">{{ lesson.kind === 'lesson' ? t('student.home.nextLesson') : LESSON_KINDS[lesson.kind as LessonKind] }} · {{ relativeDayLabel(lesson.starts_at) }}</p>
        <p class="countdown num rounded-full bg-plate px-2.5 py-1 text-[0.6875rem] font-bold text-ink" :key="label">{{ label }}</p>
      </div>
      <p class="num mt-3 text-[3.75rem] font-bold leading-none tracking-tight">{{ formatTime(lesson.starts_at) }}</p>
      <p class="mt-2 text-lg font-bold">{{ formatDayLong(lesson.starts_at) }}</p>
      <p class="mt-0.5 text-sm text-white/60">{{ t('student.ticket.until', { time: formatTime(lesson.ends_at) }) }}<template v-if="lesson.vehicle"> · {{ lesson.vehicle.name }}</template><template v-if="lesson.pickup_location"> · {{ t('student.ics.pickup', { place: lesson.pickup_location }) }}</template><template v-if="lesson.note"> · {{ lesson.note }}</template></p>
    </button>
    <div class="lane mx-5" aria-hidden="true" />
    <div v-if="instructor" class="relative flex items-center gap-3 px-5 py-3.5">
      <div class="min-w-0 flex-1">
        <p class="text-[0.6875rem] font-bold text-white/50">{{ t('student.ticket.instructor') }}</p>
        <p class="clamp-2 font-bold">{{ instructor.full_name }}</p>
      </div>
      <template v-if="instructor.phone">
        <a :href="telHref(instructor.phone)" class="grid h-10 w-10 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20" :aria-label="t('student.ticket.callTo', { phone: formatIsraeliPhone(instructor.phone) })"><Phone :size="18" /></a>
        <a :href="whatsappHref(instructor.phone)" target="_blank" rel="noopener" class="grid h-10 w-10 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20" :aria-label="t('student.account.whatsappInstructor')"><MessageCircle :size="18" /></a>
      </template>
    </div>
  </section>
</template>

<style scoped>
.ticket { animation: ticket-in var(--dur-slow) var(--ease-out-soft) both; }
.countdown { animation: pop 360ms var(--ease-spring) both; }
@keyframes ticket-in { from { opacity: 0; transform: translateY(16px) scale(0.98); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .ticket, .countdown { animation: none; } }
</style>
