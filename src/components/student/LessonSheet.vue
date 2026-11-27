<script setup lang="ts">
// Student taps a lesson. Ahead: calendar, move, cancel (within the instructor's notice).
// Behind: the instructor's summary, the result of a test, and a star rating.
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { CalendarPlus, CalendarClock, XCircle, Phone, MessageCircle, KeyRound, MapPin, Star } from '@lucide/vue'
import { t } from '@/i18n'
import { cancelLesson, rateLesson, type LessonWithStudent } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { buildIcs, downloadIcs } from '@/lib/ics'
import { LESSON_KINDS, STUDENT_KINDS, formatMoney, type LessonKind } from '@/lib/domain'
import { formatDayLong, formatTime, dateKey, timeRange } from '@/lib/time'
import { formatIsraeliPhone, telHref, whatsappHref } from '@/lib/phone'
import { haptics } from '@/composables/useHaptics'
import { useStudentContext } from '@/composables/useStudentContext'
import { useToast } from '@/composables/useToast'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import TranslateText from '@/components/messages/TranslateText.vue'

const props = defineProps<{ open: boolean; lesson: LessonWithStudent | null }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const router = useRouter()
const toast = useToast()
const { instructor, rules, canChange } = useStudentContext()
const confirmCancel = ref(false)
const busy = ref(false)
const rating = ref(0)
watch(() => props.lesson, (l) => { rating.value = l?.student_rating ?? 0 })

const kind = computed(() => (props.lesson?.kind ?? 'lesson') as LessonKind)
const isPast = computed(() => !!props.lesson && new Date(props.lesson.ends_at) < new Date())
// Tests and instructor-set lessons are changed by the instructor, not here.
const changeable = computed(() => !!props.lesson && props.lesson.status === 'scheduled' && !isPast.value && STUDENT_KINDS.includes(kind.value) && canChange(props.lesson.starts_at))
const heading = computed(() => {
  const l = props.lesson
  if (!l) return ''
  if (l.status === 'cancelled') return t('student.sheet.cancelledKind', { kind: LESSON_KINDS[kind.value] })
  if (l.status === 'no_show') return t('student.sheet.noShow')
  return LESSON_KINDS[kind.value]
})

function addToCalendar() {
  if (!props.lesson) return
  const ics = buildIcs({
    uid: props.lesson.id,
    startsAt: new Date(props.lesson.starts_at),
    endsAt: new Date(props.lesson.ends_at),
    title: instructor.value
      ? t(kind.value === 'test' ? 'student.ics.testWith' : 'student.ics.lessonWith', { name: instructor.value.full_name })
      : t(kind.value === 'test' ? 'student.ics.test' : 'student.ics.lesson'),
    description: [
      props.lesson.pickup_location ? t('student.ics.pickup', { place: props.lesson.pickup_location }) : null,
      instructor.value?.phone ? t('student.ics.instructorPhone', { phone: formatIsraeliPhone(instructor.value.phone) }) : null,
    ].filter(Boolean).join('\n') || undefined,
  })
  downloadIcs(`shiur-${dateKey(props.lesson.starts_at)}.ics`, ics)
}
async function rate(n: number) {
  if (!props.lesson) return
  rating.value = n
  haptics.tap()
  try { await rateLesson(props.lesson.id, n); toast.success(t('student.sheet.thanks')); emit('changed') } catch (e) { toast.error(humanError(e)) }
}
async function doCancel() {
  if (!props.lesson) return
  busy.value = true
  try {
    await cancelLesson(props.lesson.id)
    toast.success(t('student.sheet.cancelled'))
    confirmCancel.value = false
    emit('changed')
    emit('close')
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = false }
}
function reschedule() {
  if (!props.lesson) return
  emit('close')
  router.push({ name: 's-book', query: { reschedule: props.lesson.id } })
}
</script>

<template>
  <BottomSheet :open="open && !!lesson" @close="emit('close')">
    <template v-if="lesson">
      <p class="eyebrow mb-1">{{ heading }}</p>
      <p class="text-2xl font-bold">{{ formatDayLong(lesson.starts_at) }}</p>
      <p class="num mb-3 text-lg text-ink-2">{{ timeRange(formatTime(lesson.starts_at), formatTime(lesson.ends_at)) }}</p>

      <div class="mb-4 flex flex-wrap gap-2">
        <span v-if="lesson.result" class="tag" :class="lesson.result === 'pass' ? 'tag-plate' : 'tag-danger'">{{ lesson.result === 'pass' ? t('student.result.pass') : t('student.result.fail') }}</span>
        <span v-if="lesson.vehicle" class="tag tag-muted"><KeyRound :size="12" />{{ lesson.vehicle.name }}</span>
        <span v-if="lesson.pickup_location" class="tag tag-muted"><MapPin :size="12" />{{ lesson.pickup_location }}</span>
        <span v-if="Number(lesson.price) > 0" class="tag tag-muted num">{{ formatMoney(lesson.price) }}</span>
      </div>
      <p v-if="lesson.note" class="mb-4 rounded-xl bg-paper-2 px-4 py-2.5 text-sm text-ink-2">{{ lesson.note }}</p>

      <div v-if="instructor" class="mb-5 flex items-center gap-2">
        <span class="text-sm text-muted">{{ t('student.sheet.with', { name: instructor.full_name }) }}</span>
        <a v-if="instructor.phone" :href="telHref(instructor.phone)" class="btn btn-ghost btn-sm" :aria-label="t('student.account.callInstructor')"><Phone :size="16" /></a>
        <a v-if="instructor.phone" :href="whatsappHref(instructor.phone)" target="_blank" rel="noopener" class="btn btn-ghost btn-sm" :aria-label="t('student.account.whatsappInstructor')"><MessageCircle :size="16" /></a>
      </div>

      <!-- a lesson that took place -->
      <template v-if="isPast && lesson.status === 'scheduled'">
        <div v-if="lesson.summary" class="mb-4 rounded-2xl border-s-4 border-plate bg-paper px-4 py-3">
          <p class="text-xs font-bold text-muted">{{ t('student.sheet.summary') }}</p>
          <TranslateText :text="lesson.summary" class="mt-1" />
        </div>
        <div class="rounded-2xl bg-paper-2 px-4 py-3 text-center">
          <p class="text-sm font-bold">{{ t('student.sheet.howWasIt') }}</p>
          <div class="mt-2 flex justify-center gap-1" dir="ltr" role="radiogroup" :aria-label="t('student.sheet.rating')">
            <button v-for="n in 5" :key="n" type="button" class="star grid h-11 w-11 place-items-center" role="radio" :aria-checked="rating === n" :aria-label="t('student.sheet.stars', { count: n })" @click="rate(n)">
              <Star :size="28" :fill="n <= rating ? '#f5c518' : 'none'" :class="n <= rating ? 'text-plate-2' : 'text-line-2'" />
            </button>
          </div>
        </div>
      </template>

      <div v-if="lesson.status === 'scheduled' && !isPast" class="grid gap-2">
        <button type="button" class="btn btn-secondary btn-block" @click="addToCalendar"><CalendarPlus :size="18" />{{ t('student.book.addToCalendar') }}</button>
        <template v-if="changeable">
          <button type="button" class="btn btn-ghost btn-block" @click="reschedule"><CalendarClock :size="18" />{{ t('student.sheet.move') }}</button>
          <button type="button" class="btn btn-ghost btn-block text-danger" @click="confirmCancel = true"><XCircle :size="18" />{{ t('student.sheet.cancel') }}</button>
        </template>
        <p v-else-if="!STUDENT_KINDS.includes(kind)" class="rounded-xl bg-paper-2 px-4 py-3 text-center text-sm text-muted">{{ t('student.sheet.setByInstructor') }}</p>
        <p v-else class="rounded-xl bg-paper-2 px-4 py-3 text-center text-sm text-muted">
          {{ t('student.sheet.noticeRule', { hours: t('student.sheet.hours', { count: rules?.cancel_notice_hours ?? 24 }) }) }}
        </p>
      </div>
    </template>
  </BottomSheet>
  <ConfirmSheet :open="confirmCancel" :title="t('student.sheet.confirmTitle')" :text="lesson ? t('student.sheet.confirmText', { day: formatDayLong(lesson.starts_at), time: formatTime(lesson.starts_at) }) : ''" :confirm-label="t('student.sheet.confirmYes')" danger :busy="busy" @close="confirmCancel = false" @confirm="doCancel" />
</template>

<style scoped>
.star { transition: transform var(--dur-fast) var(--ease-spring); }
.star:active { transform: scale(1.25); }
@media (prefers-reduced-motion: reduce) { .star { transition: none; } }
</style>
