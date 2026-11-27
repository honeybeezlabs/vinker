<script setup lang="ts">
// Instructor schedules or moves a lesson: who → what kind → which vehicle → day → time.
// The vehicle has to be of the student's class; shared school vehicles count too.
// A weekly series books the same hour for several weeks and reports any clash.
import { computed, ref, watch } from 'vue'
import { Clock, Repeat, TriangleAlert } from '@lucide/vue'
import { t } from '@/i18n'
import { availableSlots, bookLesson, bookSeries, listStudents, rescheduleLesson } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { LESSON_KINDS, type LessonKind } from '@/lib/domain'
import { classCode, usableVehicles } from '@/lib/fleet'
import { addDaysKey, dateKey as toDateKey, formatDayShort, israelDateTime, formatTime, minutesBetween, todayKey } from '@/lib/time'
import { useAuthStore } from '@/stores/auth'
import { haptics } from '@/composables/useHaptics'
import { useToast } from '@/composables/useToast'
import type { Lesson, Student, Vehicle } from '@/lib/supabase'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import DayStrip from '@/components/calendar/DayStrip.vue'
import SlotGrid from '@/components/calendar/SlotGrid.vue'
import Spinner from '@/components/ui/Spinner.vue'

const props = defineProps<{
  open: boolean
  /** Existing lesson → reschedule mode. */
  lesson?: Lesson | null
  /** Preselect a student (student profile page). */
  studentId?: string | null
  /** Preselect a day (calendar). */
  dateKey?: string | null
  /** Preselect a kind (tests screen). */
  kind?: LessonKind | null
}>()
const emit = defineEmits<{ close: []; saved: [lesson: Lesson | null] }>()

const auth = useAuthStore()
const toast = useToast()

const students = ref<Student[]>([])
const vehicles = ref<Vehicle[]>([])
const selectedStudent = ref<string | null>(null)
const lessonKind = ref<LessonKind>('lesson')
const vehicleId = ref<string | null>(null)
const testMinutes = ref(60)
const weeks = ref(1)
const day = ref(todayKey())
const days = computed(() => Array.from({ length: 90 }, (_, i) => addDaysKey(todayKey(), i)))
const slots = ref<Array<{ starts_at: string; ends_at: string }>>([])
const loadingSlots = ref(false)
const selectedSlot = ref<string | null>(null)
const customTime = ref('')
const useCustom = ref(false)
const note = ref('')
const busy = ref(false)
const error = ref<string | null>(null)
const seriesResult = ref<Array<{ starts_at: string; booked: boolean; problem: string | null }> | null>(null)

const isReschedule = computed(() => !!props.lesson)
const lessonMinutes = computed(() => auth.currentInstructor?.lesson_minutes ?? 40)
const minutes = computed(() => {
  if (props.lesson) return minutesBetween(props.lesson.starts_at, props.lesson.ends_at)
  return lessonKind.value === 'double' ? lessonMinutes.value * 2 : lessonKind.value === 'test' ? testMinutes.value : lessonMinutes.value
})
const student = computed(() => students.value.find((x) => x.id === selectedStudent.value) ?? null)
/** Only vehicles of the student's class: mine and the school's shared ones. */
const matchingVehicles = computed(() => (student.value ? vehicles.value.filter((v) => v.active && v.licence_category === student.value!.licence_category) : []))
const isShared = (v: Vehicle) => v.instructor_id !== auth.instructorId
const vehicleLabel = (v: Vehicle) => (isShared(v) ? t('lessonForm.vehicle.shared', { name: v.name }) : v.name)
/** The student's own vehicle when it suits their class, else the one vehicle of that class, else none. */
function defaultVehicleFor(s: Student | null): string | null {
  if (!s) return null
  const fits = vehicles.value.filter((v) => v.active && v.licence_category === s.licence_category)
  if (s.default_vehicle_id && fits.some((v) => v.id === s.default_vehicle_id)) return s.default_vehicle_id
  return fits.length === 1 ? fits[0]!.id : null
}
/** "Automatic only" on the file and a manual vehicle chosen: a warning, not a block. */
const chosenVehicle = computed(() => matchingVehicles.value.find((v) => v.id === vehicleId.value) ?? (matchingVehicles.value.length === 1 ? matchingVehicles.value[0]! : null))
const automaticWarning = computed(() => !!student.value?.restrictions?.includes('automatic_only') && chosenVehicle.value?.transmission === 'manual')
const canRepeat = computed(() => !isReschedule.value && (lessonKind.value === 'lesson' || lessonKind.value === 'double'))
const startsAt = computed<Date | null>(() => {
  if (useCustom.value) return customTime.value ? israelDateTime(day.value, customTime.value) : null
  return selectedSlot.value ? new Date(selectedSlot.value) : null
})
const canSave = computed(() => !!startsAt.value && (isReschedule.value || !!selectedStudent.value))
const saveLabel = computed(() => {
  if (isReschedule.value) return t('lessonForm.save.move')
  if (weeks.value > 1 && canRepeat.value) return t('lessonForm.save.series', { count: weeks.value })
  return t('lessonForm.save.kind', { kind: LESSON_KINDS[lessonKind.value] })
})

async function loadSlots() {
  loadingSlots.value = true
  selectedSlot.value = null
  try {
    slots.value = await availableSlots(day.value, auth.instructorId!, minutes.value)
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    loadingSlots.value = false
  }
}

watch(() => props.open, async (open) => {
  if (!open) return
  error.value = null
  seriesResult.value = null
  note.value = props.lesson?.note ?? ''
  useCustom.value = false
  customTime.value = ''
  weeks.value = 1
  lessonKind.value = (props.lesson?.kind as LessonKind) ?? props.kind ?? 'lesson'
  selectedStudent.value = props.lesson?.student_id ?? props.studentId ?? null
  day.value = props.dateKey ?? (props.lesson ? toDateKey(props.lesson.starts_at) : todayKey())
  if (!isReschedule.value) {
    const [s, v] = await Promise.all([students.value.length ? students.value : listStudents().catch(() => []), usableVehicles().catch(() => [])])
    students.value = s.filter((x) => x.status === 'active' || x.id === selectedStudent.value)
    vehicles.value = v
    vehicleId.value = defaultVehicleFor(student.value)
  }
  await loadSlots()
}, { immediate: true })

watch([day, minutes], () => { if (props.open) void loadSlots() })
// The vehicle follows the choice of student: their own if it suits their class, else the default rule.
watch(selectedStudent, () => { if (!isReschedule.value) vehicleId.value = defaultVehicleFor(student.value) })

async function save() {
  if (!startsAt.value) return
  busy.value = true
  error.value = null
  try {
    if (props.lesson) {
      const saved = await rescheduleLesson(props.lesson.id, startsAt.value)
      toast.success(t('lessonForm.toast.moved'))
      emit('saved', saved)
      emit('close')
    } else if (weeks.value > 1 && canRepeat.value) {
      const rows = await bookSeries(startsAt.value, selectedStudent.value!, weeks.value, { note: note.value.trim() || undefined, kind: lessonKind.value, vehicleId: vehicleId.value })
      const booked = rows.filter((r) => r.booked).length
      haptics.confirm()
      emit('saved', null)
      if (booked === rows.length) { toast.success(t('lessonForm.toast.series', { count: booked })); emit('close') } else seriesResult.value = rows
    } else {
      const saved = await bookLesson(startsAt.value, { studentId: selectedStudent.value!, note: note.value.trim() || undefined, kind: lessonKind.value, vehicleId: vehicleId.value, minutes: lessonKind.value === 'test' ? testMinutes.value : undefined })
      haptics.confirm()
      toast.success(t('lessonForm.toast.booked', { kind: LESSON_KINDS[lessonKind.value] }))
      emit('saved', saved)
      emit('close')
    }
  } catch (e) {
    haptics.error()
    error.value = humanError(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <BottomSheet :open="open" :title="isReschedule ? t('lessonForm.titleMove') : t('lessonForm.titleNew')" @close="emit('close')">
    <!-- A series that could not book every week reports each one. -->
    <div v-if="seriesResult" class="grid gap-3">
      <p class="font-bold">{{ t('lessonForm.series.result', { booked: seriesResult.filter((r) => r.booked).length, total: seriesResult.length }) }}</p>
      <ul class="card divide-y divide-line overflow-hidden">
        <li v-for="r in seriesResult" :key="r.starts_at" class="row min-h-12 py-2">
          <span class="h-2.5 w-2.5 rounded-full" :class="r.booked ? 'bg-brand' : 'bg-danger'" />
          <span class="num flex-1 font-bold">{{ formatDayShort(r.starts_at) }} · {{ formatTime(r.starts_at) }}</span>
          <span class="text-sm" :class="r.booked ? 'text-muted' : 'font-bold text-danger'">{{ r.booked ? t('lessonForm.series.booked') : humanError(new Error(`hege:${r.problem}`)) }}</span>
        </li>
      </ul>
      <button type="button" class="btn btn-primary btn-block" @click="emit('close')">{{ t('common.actions.close') }}</button>
    </div>

    <template v-else>
      <div class="grid min-w-0 max-h-[68dvh] grid-cols-1 gap-5 overflow-y-auto overscroll-contain pb-2">
        <template v-if="!isReschedule">
          <div class="field">
            <label class="field-label" for="lesson-student">{{ t('lessonForm.student') }}</label>
            <select id="lesson-student" v-model="selectedStudent" class="input">
              <option :value="null" disabled>{{ t('lessonForm.studentPlaceholder') }}</option>
              <option v-for="s in students" :key="s.id" :value="s.id">{{ s.full_name }}</option>
            </select>
          </div>

          <div>
            <p class="field-label mb-2">{{ t('lessonForm.kind') }}</p>
            <div class="flex gap-2 flex-wrap">
              <button v-for="(label, k) in LESSON_KINDS" :key="k" type="button" class="chip px-4" :aria-pressed="lessonKind === k" @click="lessonKind = k">{{ label }}</button>
            </div>
            <div v-if="lessonKind === 'test'" class="mt-3 flex items-center gap-3">
              <label class="text-sm font-bold text-ink-2" for="test-minutes">{{ t('lessonForm.testMinutes') }}</label>
              <select id="test-minutes" v-model.number="testMinutes" class="input h-10 w-auto min-w-28 max-w-full shrink-0"><option v-for="m in [40, 60, 90, 120]" :key="m" :value="m">{{ t('common.minutesShort', { n: m }) }}</option></select>
            </div>
          </div>

          <template v-if="student">
            <div v-if="matchingVehicles.length > 1" class="field">
              <label class="field-label" for="lesson-vehicle">{{ t('lessonForm.vehicle.label', { code: classCode(student.licence_category) }) }}</label>
              <select id="lesson-vehicle" v-model="vehicleId" class="input">
                <option :value="null">{{ t('lessonForm.vehicle.default') }}</option>
                <option v-for="v in matchingVehicles" :key="v.id" :value="v.id">{{ vehicleLabel(v) }}</option>
              </select>
            </div>
            <p v-else-if="matchingVehicles.length === 1" class="rounded-xl bg-paper-2 px-4 py-3 text-sm text-ink-2">{{ t('lessonForm.vehicle.only', { name: vehicleLabel(matchingVehicles[0]!) }) }}</p>
            <p v-else class="rounded-xl bg-amber-100 px-4 py-3 text-sm text-ink-2">{{ t('lessonForm.vehicle.none', { code: classCode(student.licence_category) }) }}</p>
            <p v-if="automaticWarning" class="-mt-2 flex items-start gap-2 rounded-xl bg-amber-100 px-4 py-3 text-sm font-bold text-[#93520a]" role="status" data-testid="automatic-warning">
              <TriangleAlert :size="16" class="mt-0.5 shrink-0" aria-hidden="true" />{{ t('profile.lessonWarn.automaticOnly') }}
            </p>
          </template>
        </template>

        <div>
          <p class="field-label mb-2">{{ t('lessonForm.day') }}</p>
          <DayStrip v-model="day" :days="days" />
        </div>

        <div>
          <div class="mb-2 flex items-center justify-between">
            <p class="field-label">{{ t('lessonForm.time') }} <span class="font-normal text-muted">· {{ t('common.minutesShort', { n: minutes }) }}</span></p>
            <button type="button" class="btn btn-ghost btn-sm" @click="useCustom = !useCustom">
              <Clock :size="16" />{{ useCustom ? t('lessonForm.freeTimes') : t('lessonForm.otherTime') }}
            </button>
          </div>
          <div v-if="useCustom" class="flex items-center gap-2">
            <input v-model="customTime" type="time" step="300" class="input w-36 text-center" dir="ltr" :aria-label="t('lessonForm.startTime')" />
            <span v-if="customTime && startsAt" class="text-sm text-muted">{{ t('lessonForm.startsAt', { time: formatTime(startsAt) }) }}</span>
          </div>
          <template v-else>
            <SlotGrid v-model="selectedSlot" :slots="slots" :loading="loadingSlots" />
            <p v-if="!loadingSlots && !slots.length" class="rounded-xl bg-paper-2 px-4 py-3 text-sm text-muted">{{ t('lessonForm.noSlots') }}</p>
          </template>
        </div>

        <div v-if="canRepeat" class="flex items-center gap-3 rounded-xl bg-paper-2 px-4 py-3">
          <Repeat :size="18" class="shrink-0 text-ink-2" />
          <label class="flex-1 text-sm font-bold" for="lesson-weeks">{{ t('lessonForm.repeat') }}</label>
          <select id="lesson-weeks" v-model.number="weeks" class="input h-10 w-auto min-w-28 max-w-full shrink-0"><option :value="1">{{ t('lessonForm.once') }}</option><option v-for="n in [2, 4, 6, 8, 10, 12]" :key="n" :value="n">{{ t('lessonForm.weeks', { count: n }) }}</option></select>
        </div>

        <div v-if="!isReschedule" class="field">
          <label class="field-label" for="lesson-note">{{ t('lessonForm.note') }}</label>
          <input id="lesson-note" v-model="note" class="input" :placeholder="t('lessonForm.notePlaceholder')" maxlength="500" />
        </div>

        <p v-if="error" class="rounded-xl bg-danger-100 px-4 py-3 text-sm font-bold text-danger" role="alert">{{ error }}</p>
      </div>
      <button type="button" class="btn btn-primary btn-lg btn-block mt-3" :disabled="!canSave || busy" @click="save">
        <Spinner v-if="busy" />
        <template v-else>{{ saveLabel }}</template>
      </button>
    </template>
  </BottomSheet>
</template>
